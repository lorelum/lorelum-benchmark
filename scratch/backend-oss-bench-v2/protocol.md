# 评测协议（`backend-oss-bench-v2`｜跨仓库跨语言 4 组对照）

## 1. 四组对照定义（零手工提示注入，各自独立 `$CODEX_HOME`）

- **A 组（Baseline）**：原生干净 Codex `0.131.0`，独立 `$CODEX_HOME`，无任何插件、Hook 或外部 Skill。
- **B 组（Lorelum）**：同版本 Codex + 官方 Lorelum 插件 & `lore` CLI `0.1.0-alpha.8` + 隔离 `<eval-store>` 内 9 个固定版本 Packs（199 条有效 Practice，含 `backend-engineering@0.2.0` 68 条与 `code-review@0.2.0` 10 条）。
- **C 组（`obra/superpowers`）**：同版本 Codex + 独立 `$CODEX_HOME`（不含 Lorelum 插件与 Hook），按精确 Commit `522986dabe61efd8bee711a6ffe30df679cf6195`（`v7.1.0`，15 个 Skill）原生安装官方 Codex 插件（`codex plugin marketplace add <local-clone>` + `codex plugin add superpowers@superpowers-dev`；若本地相对 URL 源触发兼容差异，则回退为原样安装其 `./skills/*` 至 Arm C 独立 `$CODEX_HOME/skills/` 并在 `metrics.json` 中如实记录 `skill_install_mode`）。
- **D 组（`addyosmani/agent-skills`）**：同版本 Codex + 独立 `$CODEX_HOME`（不含 Lorelum 插件与 Hook），按精确 Commit `57d90c8b288b6d87787e6451f24af6e095ef4488`（`v0.6.19`，26 个 Skill）原生安装官方 Codex 插件（`codex plugin marketplace add <local-clone>` + `codex plugin add agent-skills@agent-skills`；同理支持回退至 Arm D 独立 `$CODEX_HOME/skills/` 并如实记录）。
- **主测批次**：优先运行 `gpt-6.3-astra (medium)`（并发 `K = 6`，4 题 × 4 组 = 16 槽分三波完成）；如需追加 `gpt-6.2-sol (high)` 固定 `K = 4`。

## 2. Stage 0 离线模板与工具链预热门禁

1. 核验 Lorelum 两包 Linux LF `artifactDigest` 与 `file_sha256`、`frozen_suite_sha256`，确认 `lore index status` 为 `state: ready` 且 `vectorCount == 199`；开跑前做 1 次预热查询确认 `lore` 后台进程健康无超时。
2. 核验 C 组（`obra/superpowers` @ `522986dabe61`）与 D 组（`addyosmani/agent-skills` @ `57d90c8b288b`）在各自独立 `$CODEX_HOME` 下已完成原生安装且 `bwrap` 断网后可读，确认 A/C/D 三组均不存在 Lorelum 插件或 Hook。
3. 为 4 个目标提交创建精确截断模板（`--depth 1 --no-tags`，删除 remote 和 tags）：
   - `xbe-01-plane-ws-unauth-guard`（`makeplane/plane`）：执行 `stage0_install_cmds`（`bun install --ignore-scripts` 并构建 `packages/{types,logger,decorators,utils,services}`），核验 `baseline_test_cmd` 10/10 全绿；
   - `xbe-02` / `xbe-04`（`outline/outline`）：可共享 `bun` 依赖缓存执行 `bun install --ignore-scripts`，核验各自 `baseline_test_cmd` 全绿；
   - `xbe-03-sealos-debt-pod-recreate`（`labring/sealos`，Go）：若宿主尚未安装 `go`，Stage 0 联网阶段安装官方 Go `>=1.23` Linux amd64 tarball 至 `/usr/local/go`，在 `controllers/account` 执行 `go mod download` 并预热一次 `baseline_test_cmd`；进入 `bwrap` 断网执行时暴露 `GOMODCACHE` 与可写 `GOCACHE`。
4. 严禁把 `private/`、`specs/`、`task.json` 放入 Agent 工作区。

## 3. 隔离验收与脱敏回传

- Agent 交付后在隔离副本上运行 `baseline_test_cmd` 与拷入后的 `private_acceptance_cmd`，每槽输出 `grade.json`、`workspace.diff`、`final-message.md`、`metrics.json`；
  - B 组额外输出 `lore-trace.json`；
  - C 组与 D 组额外输出脱敏 `skill-trace.json`（仅记录本槽实际触发/读取过的 `SKILL.md` 及同 Skill 下参考文档相对路径与次数，不含原始 `events.jsonl` 或任何敏感信息）。
- 推送至私有仓 `Starduet/lorelum-eval-results` 分支 `runs/backend-oss-bench-v2/<run-id>`（严禁推送 `gate/`、`events.jsonl`、`wire-audit.json`、`broker-receipt.json`、`node_modules/`、`*.zip`、凭据或内网网关地址）。
