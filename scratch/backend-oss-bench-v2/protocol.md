# 评测协议（`backend-oss-bench-v2`｜跨仓库跨语言纯后端实战）

## 1. 对照组与模型批次

- **A 组（Baseline）**：原生干净 Codex `0.131.0`，`-c web_search="disabled"`。
- **B 组（Installed Lorelum）**：同版本 Codex + 官方插件 & `lore` CLI `0.1.0-alpha.8` + 隔离 `<eval-store>` 内 9 个固定版本 Packs（199 条有效 Practice，含 `backend-engineering@0.2.0` 68 条与 `code-review@0.2.0` 10 条，**零手工注入**）。
- **主测批次**：优先运行 `gpt-6.3-astra (medium)`（并发 `K = 6`，4 题 × 2 组 = 8 槽分两波完成）；如需追加 `gpt-6.2-sol (high)` 固定 `K = 4`。

## 2. Stage 0 离线模板与工具链预热门禁

1. 核验两包 Linux LF `artifactDigest` 与 `file_sha256`、`frozen_suite_sha256`，确认 `lore index status` 为 `state: ready` 且 `vectorCount == 199`；开跑前做 1 次预热查询确认 `lore` 后台进程健康无超时。
2. 为 4 个目标提交创建精确截断模板（`--depth 1 --no-tags`，删除 remote 和 tags）：
   - `xbe-01-plane-ws-unauth-guard`（`makeplane/plane`）：执行 `stage0_install_cmds`（`bun install --ignore-scripts` 并构建 `packages/{types,logger,decorators,utils,services}`），核验 `baseline_test_cmd` 10/10 全绿；
   - `xbe-02` / `xbe-04`（`outline/outline`）：共享 `bun` 依赖缓存执行 `bun install --ignore-scripts`，核验各自 `baseline_test_cmd` 全绿；
   - `xbe-03-sealos-debt-pod-recreate`（`labring/sealos`，Go）：先检查宿主是否已装 `go`（若未装，Stage 0 有外网阶段直接安装官方 Go `>=1.23` Linux amd64 tarball 至 `/usr/local/go`），在 `controllers/account` 执行 `go mod download` 并预热一次 `go test ./controllers -run TestNonExistentCompileCheck`；执行 Agent 时将 `GOPATH`/`GOMODCACHE` 与可写 `GOCACHE` 暴露进 `bwrap`，保证断网环境下 `go test` 秒级跑通。
3. 严禁把 `private/`、`specs/`、`task.json` 放入 Agent 工作区。

## 3. 隔离验收与脱敏回传

- Agent 交付后在隔离副本上运行 `baseline_test_cmd` 与拷入后的 `private_acceptance_cmd`，输出 `grade.json`、`workspace.diff`、`final-message.md`、`metrics.json` 及 B 组 `lore-trace.json`。
- 推送至私有仓 `Starduet/lorelum-eval-results` 分支 `runs/backend-oss-bench-v2/<run-id>`（严禁推送 `gate/`、`events.jsonl`、`wire-audit.json`、`broker-receipt.json`、`node_modules/`、`*.zip`、凭据或内网网关地址）。
