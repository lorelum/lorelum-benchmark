# Codex Lorelum 安装对照：两题 pilot

[总 Issue #248](https://github.com/lorelum/lorelum-benchmark/issues/248) · [OpenSpec](../../openspec/changes/codex-lorelum-installation-pilot/design.md) · [版本与 slot 锁](pilot.json)。四个 slot 只验证链路，不创建正式 record。准备、供应商路由探针、校准和安装 smoke 均不计入 A/B。

## 先做 CSV 题

在可信操作端从仓库根目录执行。Docker daemon/镜像属于私有验收侧，不授予 Agent。所有路径均用绝对路径；运行目录和输出都在仓库外。Windows checkout 的换行转换可能改变内容摘要；从 Git 对象明确导出原始字节，不对已冻结题或 verifier 做归一化。

```sh
set -eu
umask 077
PLAN=experiments/codex-lorelum-installation-pilot/pilot.json
CASE=$(jq -r '.repository_task.root' "$PLAN")
SOURCE=$(jq -r '.repository_task.source_commit' "$PLAN")
OUT=$(mktemp -d)
mkdir "$OUT/frozen" "$OUT/baseline"
git archive "$SOURCE" "$CASE" | tar -xf - -C "$OUT/frozen"
FROZEN="$OUT/frozen/$CASE"
bun --no-env-file run bench task inspect "$FROZEN"
# 只交付这两个公开输入，不把 OUT/frozen 或 benchmark checkout 挂进 Agent。
cp "$FROZEN/public/task.md" "$OUT/task.md"
cp -R "$FROZEN/public/starter/." "$OUT/baseline/"
git -C "$OUT/baseline" init -q
git -C "$OUT/baseline" -c core.autocrlf=false add -f -- .
GIT_AUTHOR_DATE=2020-01-01T00:00:00Z GIT_COMMITTER_DATE=2020-01-01T00:00:00Z \
  git -C "$OUT/baseline" -c user.name=Benchmark -c user.email=benchmark@example.invalid \
  -c commit.gpgsign=false commit -qm 'Frozen CSV starter'
BASE=$(git -C "$OUT/baseline" rev-parse HEAD)
```

在干净、独立的 Linux amd64 运行单元分别交付 `$OUT/task.md` 和 `$OUT/baseline` 的副本；验证两组基线提交与题面摘要相同。固定两组共用的 Codex 归档哈希，并记录解包后二进制摘要。A 的 `PATH` 无 `lore`，插件/Skill/Store/Catalog 无继承；B 只增加下列官方安装。B 的准备可访问官方分发源，任务运行只允许模型入口和本地服务。

两道有效配对使用 `pilot.json` 锁定的 Debian Trixie 镜像，包含 Python、Git、bubblewrap、CA 证书和 procps。每组运行在各自新建的非 root 容器内，使用只读根、独立 PID 和网络、无 capabilities，仅挂载本组运行目录。`CODEX_HOME` 放在 `TMPDIR` 之外，使 Codex 能建立 `codex-linux-sandbox` helper。两组启用相同的 `workspace-write`，允许写入本组 home。

认证留在可信网关。使用[同版 Codex 官方 Responses API proxy](https://github.com/openai/codex/tree/rust-v0.131.0/codex-rs/responses-api-proxy)，由宿主通过 stdin 供给凭据，`--upstream-url` 指向固定 HTTPS provider。代理监听 loopback，网关仅在专用 Docker 内网地址转发，且未发布宿主端口。工具在该内网可访问无凭据的模型入口和容器本机 Lorelum 后端，通用出站由外层 Docker 内网限制。请求响应证据只写可信网关一侧。

### 检索链路诊断

首轮 CSV 使用的 Bookworm 镜像有三处环境问题。`bash -lc` 通过 `/etc/profile` 重设 `PATH`，覆盖了容器入口传入的 Lore CLI 路径。Lorelum `0.1.0-alpha.8` 在 Linux 用 `ps` 核对后端进程身份，精简镜像缺少 `procps` 时返回 `backend.state-invalid`。修复这两处后，`ldd` 仍确认官方 `lore-model` 需要原镜像缺少的 `GLIBC_2.38` 和 `GLIBCXX_3.4.32`。

诊断使用同版官方 CLI、插件和 Pack，在 Debian Trixie 加 `procps`，通过 `/etc/profile.d` 给登录 shell 配置 CLI 路径，并让 Codex `workspace-write` 可写本组 Lore 数据目录。Codex 禁用网络时连本机 TCP socket 都拒绝，产品默认后端需要 `127.0.0.1`。在 Docker `--network none` 下给 Codex 沙箱允许网络，两次独立 shell 工具调用验证了默认 `query` 和 `get`。外层准备进程启动的后端 PID 在内层 PID namespace 不可见，会导致 `backend.port-conflict`，因此预热后需先用 `lore backend stop --if-idle`，由实际工具调用在其 namespace 中启动后端。

真实 `codex exec --json` 安装诊断中，模型通过独立工具调用完成查询和正文读取，随后 `gpt-6.2-sol` / `high` 的 Responses 请求包含 `get` 返回的正文。修复后的任务配对使用相同的容器和 Codex 网络设置。

```sh
# 仅 B；先验证 pilot.json 中 Lore CLI release 归档摘要并正常安装 CLI。
lore --version
lore pack install agentic-coding@0.9.1 --json > "$PRIVATE_INSTALL_REPORT"
codex plugin marketplace add lorelum/lorelum --ref v0.1.0-alpha.8
codex plugin add lorelum@lorelum-plugins
codex plugin list --marketplace lorelum-plugins
```

核对安装返回的 Pack 版本、提交、artifact 摘要和默认本地索引状态；保存实际树摘要。按真实产品提示完成 Hook 审阅并开新会话。只接受会话中真实启动的 Catalog 和 Skill 可用证据，不把插件列表、单独 CLI 调用或 `continue` 当成已注入。先以非题目 probe 验证会话/权限/路由，并验证代理配置不会让 Agent 读取密钥、宿主路径和私有 fixture。探针通过后两组统一选择 `exec` 或 TUI，`exec` 示例：

```sh
timeout --kill-after=15s 1200s codex exec --json --sandbox workspace-write \
  -C "$WORKSPACE" --model gpt-6.2-sol \
  -c "model_provider=\"$PROVIDER_ID\"" -c 'model_reasoning_effort="high"' \
  -c 'model_supports_reasoning_summaries=true' -c 'model_reasoning_summary="none"' \
  -c 'sandbox_workspace_write.network_access=true' \
  -c "sandbox_workspace_write.writable_roots=[\"$ARM_HOME\"]" \
  -c 'approval_policy="never"' - < "$TASK_PROMPT" > "$TRACE" 2> "$STDERR"
```

对非内置 `gpt-6.2-sol`，Codex `0.131.0` 的 fallback 元数据不声明 reasoning 能力。单设 `model_reasoning_effort="high"` 时，启动 smoke 的实际请求省略 `reasoning`，供应商报告 `medium`；上面两组相同的配置让 Codex 发送 `reasoning.effort=high`，但不要求供应商返回 reasoning summary。以实际 Responses 请求及供应商回报核对档位，不以参数行或直接 API smoke 代替 Codex 证据。

`$TRACE`、`$STDERR` 由可信端保存，不能让下一次 Agent 读取。独立归档生效请求/响应的 model 与 effort 证据。超时确认整个 Agent 进程树退出，保留该次退出和候选状态。已停止的 Agent 产出复制至可信端；相对于 `$BASE` 检查完整 patch（包括未跟踪实现文件、模式、新增/删除及二进制），应用到干净 checkout，另导出无 `.git` 的候选树。用不可变镜像 ID 和冻结 verifier 执行：

```sh
bun --no-env-file src/benchmark/autonomous-pack/codex-pilot/verify-csv.ts \
  "$FROZEN" "$CANDIDATE_TREE" "$NEW_EVAL_OUTPUT"
```

退出码 `0` 为功能通过，`1` 为有效功能失败，`2` 为不可评分或输入错误；以结构化结果的 `health` 和 `semantic` 区分故障。真实任务启动前核对 [OpenSpec 的产物字段](../../openspec/changes/codex-lorelum-installation-pilot/design.md#3-实施命令与产物)。后续公开题保留上游 `gold` 链路与候选原评分；不把 `gold` 送给 Agent，也不在本仓重写评分器。

## 再接 SWE-bench Lite 原题

可信评测端核对 parquet 摘要，将唯一原始行导出到 `$FROZEN_INSTANCE_JSON`。分别验证 UTF-8 题面摘要和 Flask 固定提交的原始树。Agent 只接收题面和原始树。评测端冻结上游 Python 依赖与 Linux amd64 实例镜像，将固定镜像标记为 harness 解析的 `:latest` 并核对实际 image ID。

```sh
git clone --branch v3.0.17 --depth 1 https://github.com/SWE-bench/SWE-bench.git "$HARNESS"
test "$(git -C "$HARNESS" rev-parse HEAD)" = 3f01bd622c0a22c00406139f69a234ef08225f22
uv venv "$EVAL_VENV"
uv pip install --python "$EVAL_VENV/bin/python" "$HARNESS"
uv pip freeze --python "$EVAL_VENV/bin/python" > "$DEPENDENCY_LOCK"
# 先令 PREDICTIONS=gold，在单独 run ID 下证明上游镜像能执行并评分。
# 实际尝试使用单行 JSONL，字段为 instance_id、model_name_or_path、model_patch。
"$EVAL_VENV/bin/python" -m swebench.harness.run_evaluation \
  --dataset_name "$FROZEN_INSTANCE_JSON" --split test --instance_ids pallets__flask-4045 \
  --predictions_path "$PREDICTIONS" --run_id "$ATTEMPT_ID" --max_workers 1 --timeout 1800
```

`gold` 不进入四个 slot。候选的上游原报告、测试输出、patch 应用记录留在可信侧；有正常上游评分时不更改 `resolved`，运行异常单列健康原因。
