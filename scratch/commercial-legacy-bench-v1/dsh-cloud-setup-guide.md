# 云端 `dsh`（DeepSeek Harness）隔离安装与 5 组评测配置手册（`deepseek-v4.1-flash` 自定义端点）

本手册用于在现有云端持久化目录 `/root/.local/share/lorelum-eval-stage/` 内**零侵入**安装 `@deepseek-ai/dsh@0.3.0-rc.3`，以 `deepseek-v4.1-flash`（自定义 `DEEPSEEK_API_KEY` + `DEEPSEEK_BASE_URL`）运行 `commercial-legacy-bench-v1` 5 组对照，不影响现有 `codex 0.131.0`、`lore 0.1.0-alpha.8` 及 9 个固定 Pack（199 条有效 Practice）。

---

## 1. 环境前置与隔离安装

### 1.1 检查 Node.js 版本
`dsh` 要求 `Node.js ^22.19.0` 或 `>=24.0.0`：
```bash
node -v
```
若云端当前低于 `22.19.0`，在 `/root/.local/share/lorelum-eval-stage/node22/` 解压官方 `node-v22.x-linux-x64.tar.xz` 并将 `bin/` 置于 `PATH` 最前。

### 1.2 安装固定版本 `dsh` + 官方 Codex Hook 桥接 + 自定义 OpenAI 兼容路由适配器
```bash
STAGE=/root/.local/share/lorelum-eval-stage
mkdir -p "$STAGE/dsh-prefix" "$STAGE/dsh-configs" "$STAGE/dsh-homes"

npm install --prefix "$STAGE/dsh-prefix" \
  @deepseek-ai/dsh@0.3.0-rc.3 \
  @deepseek-ai/dsh-hooks-codex \
  @deepseek-ai/dsh-llm-pi-ai

DSH_BIN="$STAGE/dsh-prefix/node_modules/.bin/dsh"
"$DSH_BIN" --version
"$DSH_BIN" --profile headless --help
```

> 说明：
> - `@deepseek-ai/dsh-hooks-codex` 直接复用现有官方 Lorelum Codex 插件的 `hooks.json`（`SessionStart` Pack Catalog 注入 + `PreToolUse`），零代码改写；
> - `@deepseek-ai/dsh-llm-pi-ai` 支持将自定义 OpenAI-compatible 端点（`/v1/chat/completions` + `thinkingFormat: deepseek`）接入 `dsh`。

---

## 2. 自定义 API Key / URL 接入与公共 Headless Overlay（5 组完全一致）

**安全红线**：`DEEPSEEK_API_KEY` 与 `DEEPSEEK_BASE_URL` **严禁写入任何提交到 Git 或结果仓的文件**，只通过运行时环境变量传入（并在上传结果前脱敏检查）。

Stage 0 装完 `dsh` 后，先对 `$DEEPSEEK_BASE_URL` 做 1 次极轻量协议探测（判断端点走 OpenAI `/chat/completions` 还是 DeepSeek 原生 `/v1/messages`），自动二选一生成 `$STAGE/dsh-configs/headless-eval-base.patch.yml`：

### 方案 1（绝大多数自定义代理 / 中转站）：OpenAI-compatible `/v1/chat/completions`
```yaml
# 强制关闭联网检索与网页抓取（零 web_search 红线）
- id: tool-web
  disabled: true
- id: web-search-deepseek
  disabled: true
- id: web-fetch-http
  disabled: true

# 通过 @deepseek-ai/dsh-llm-pi-ai 路由到自定义 URL + Key
- insert:
    - id: llm-custom-deepseek
      name: '@deepseek-ai/dsh-llm-pi-ai'
      config:
        providers:
          deepseek-custom:
            displayName: Custom DeepSeek
            apiKeyEnv: DEEPSEEK_API_KEY
            api: openai-completions
            baseURL: !!js process.env.DEEPSEEK_BASE_URL
            compat:
              thinkingFormat: deepseek
            models:
              - id: deepseek-v4.1-flash
                name: DeepSeek-V4.1-Flash
                contextWindow: 1048576

- id: agent-default-model
  config:
    provider: deepseek-custom
    model: deepseek-v4.1-flash
```

### 方案 2（推荐，已验证端点原生支持 DeepSeek `/v1/messages` 协议）：原生 `llm-deepseek`
```yaml
- id: tool-web
  disabled: true
- id: web-search-deepseek
  disabled: true
- id: web-fetch-http
  disabled: true

- id: llm-deepseek
  config:
    baseURL: !!js process.env.DEEPSEEK_BASE_URL
    reasoningEffort: low
    maxTokens: 65536
    streamIdleTimeoutMs: 300000
    models:
      - id: deepseek-v4.1-flash
        name: DeepSeek-V4.1-Flash
        contextWindow: 1048576
        inputModalities: [text, image]
        systemPromptUpdate: in-history
        toolUpdate: addition-only

- id: agent-default-model
  config:
    provider: deepseek-official
    model: deepseek-v4.1-flash
```

---

## 3. 五组隔离 `DSH_HOME` 与 Arm B 官方 Lorelum 接入

为 5 组分别准备独立目录 `$STAGE/dsh-homes/arm-{a,b,c,d,e}/`（`skills/` 严格隔离、零交叉污染）：

| 组别 | 标签 | `$DSH_HOME/skills/` 内容 | 额外 `--patch` |
| :-- | :-- | :-- | :-- |
| **A** | Native Clean `dsh` | 空目录（0 Skill） | 无 |
| **B** | Official Lorelum | 仅官方 `lorelum/`（`SKILL.md` + `references/semantic-query-recovery.md`） | `arm-b-lorelum.patch.yml` |
| **C** | `obra/superpowers` | 固定 commit `522986da...` 下 15 个 Skill | 无 |
| **D** | `addyosmani/agent-skills` | 固定 commit `57d90c8b...` 下 26 个 Skill | 无 |
| **E** | `mattpocock/skills`（精选 6 个） | 固定 commit `0cf239c8...` 下 `skills/engineering/{diagnosing-bugs,tdd,codebase-design,domain-modeling,code-review,implement}` | 无 |

### Arm B 专用 Overlay（`$STAGE/dsh-configs/arm-b-lorelum.patch.yml`）
```yaml
- insert:
    - id: hooks-codex-lorelum
      name: '@deepseek-ai/dsh-hooks-codex'
      config:
        configPath: /root/.local/share/lorelum-eval-stage/lorelum-plugin/hooks.json
        model: deepseek-v4.1-flash
```
运行 Arm B 时注入：
- `PATH="$STAGE/lore-bin:$STAGE/dsh-prefix/node_modules/.bin:$PATH"`
- `LORELUM_STORE_ROOT="$STAGE/eval-store"`（9 个固定 Pack / 199 条有效 Practice）

---

## 4. 非交互断网执行命令模板（外层 `bwrap --unshare-all`）

外层 `bwrap --unshare-all` + 本地 broker 仅放行目标 `$DEEPSEEK_BASE_URL` 对应的 LLM API 流量，子进程禁止任何外部联网：

```bash
DSH_HOME="$STAGE/dsh-homes/arm-$ARM" \
DSH_PERMISSION_MODE=danger-full-access \
"$STAGE/dsh-prefix/node_modules/.bin/dsh" \
  --profile headless \
  --patch "$STAGE/dsh-configs/headless-eval-base.patch.yml" \
  ${ARM_EXTRA_PATCH:+--patch "$ARM_EXTRA_PATCH"} \
  --json \
  --permission-mode danger-full-access \
  --approval-policy never \
  - < "$PROMPT_FILE" > "$RUN_DIR/dsh-events.ndjson" 2> "$RUN_DIR/dsh-stderr.log"
```

---

## 5. NDJSON 指标与轨迹提取映射

- **`metrics.json`**：汇总所有 `type == "status" && phase == "step_end"` 中的 `usage.{inputTokens, outputTokens, totalTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens}`；`requests` 为 `step_end` 次数；同时记录 `protocol_adapter`（`dsh-llm-pi-ai` 或 `llm-deepseek`）和 `web_search_calls: 0`（严禁记录自定义 URL 原文或 API Key）。
- **`final-message.md`**：读取 `type == "final"` 的 `text`。
- **`lore-trace.json`（Arm B）**：筛选 `type == "tool_call"` 中调用 `lore` 的 shell/bash 工具及其 `tool_result`。
- **`skill-trace.json`（Arm C/D/E）**：筛选 `type == "tool_call" && tool == "skill"` 及其 `tool_result`。

---

## 6. Stage 0 零成本 + 1 句 Smoke 自检（开跑 20 槽前必过）

1. 5 组分别跑 `DSH_HOME=... dsh --profile headless --patch ... --dump-config` 确认 `tool-web` 为 disabled、插件树零报错；
2. 校验 5 组 `skills/` 数量严格为 `A=0 / B=1 / C=15 / D=26 / E=6`；
3. 对 Arm B 跑 1 次极简 smoke（`"Reply OK only"`），核验：自定义端点连通、`deepseek-v4.1-flash` 正常返回、`SessionStart` Pack Catalog hook 成功执行、`step_end.usage` 有真实 Token、`web_search` 计数为 0；
4. 校验 `lore index status` 为 `ready`、`vectorCount == 199` 且查询返回 `coverage: complete`。
