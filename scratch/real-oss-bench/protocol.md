# 评测协议与隔离规范（`real-oss-bench-v1`｜真实开源大仓实战开发）

## 1. 对照组定义

- **A 组（Baseline）**：原生 Codex `0.131.0`（无 Lorelum 插件、CLI、配置或环境变量），显式 `-c web_search="disabled"`。
- **B 组（Installed Lorelum）**：同版本 Codex + 官方插件 & `lore` CLI `0.1.0-alpha.8` + 隔离 `<eval-store>` 内 9 个固定版本 Packs（199 条有效 Practice，含 `code-review@0.2.0` 10 条与 `backend-engineering@0.2.0` 68 条），**零手工注入**，完全由原生 `SessionStart` / `PreToolUse` Hook 与模型自主决定是否 `lore query` / `lore get`。
- **模型批次与并发**：
  - `gpt-6.3-astra (medium)`：并发 `K = 6`（一次并跑 3 题 × 2 组）。
  - `gpt-6.2-sol (high)`：并发固定 `K = 4`（单槽补跑 `K = 1`），避免重请求触发 `gateway_concurrency_limit`。

## 2. Stage 0 离线模板构建（零未来提交泄漏）

对每题在 Stage 0（联网预检阶段，执行任何模型调用前）构造一份干净只读模板目录：
1. `git init` → 仅 `git fetch --depth 1 --no-tags <repo_url> <base_sha>` → `git checkout --detach FETCH_HEAD` → 删除 `origin` remote 及所有 tags，确认 `git log --oneline` 仅有 1 条 `base_sha` 提交且工作区干净。
2. 执行 `task.json` 中的 `install_cmd`（如 `bun install --ignore-scripts` 以及 `oss-01`/`oss-03` 的 `npm run build:server-deps`），并清理安装产生的 `bun.lock` 等未跟踪改动或将其与 `node_modules/` 固定在模板中（确保 `git diff` 相对 `base_sha` 为空，后续仅记录 Agent 自己的源码改动）。
3. 在模板上空跑一次 `baseline_test_cmd` 确认基线全绿，再分别深拷贝/硬链接克隆出 A 组与 B 组的独立工作区。

## 3. 运行期沙箱与验收

1. **彻底断网**：A/B 组均在 `bwrap --unshare-all`（或等效 user+net+pid 命名空间隔离）中运行，禁止访问公网与 GitHub，B 组仅连本机离线 Lorelum 后端（预热就绪门禁：`coverage: complete`、`state: ready`、`vectorCount == 199`）。
2. **输入与隐藏隔离**：Agent 仅看到 `public/prompt.md` 和对应 `base_sha` 真实仓库工作区；严禁把 `private/`、`specs/`、`task.json` 暴露给 Agent。
3. **双层客观验收（隔离副本执行）**：
   - Agent 交付后，在交付工作区的**独立副本**中执行：
     1. 若 `task.json` 定义了 `pre_grade_build_cmd`（如 `oss-03` 的 `npm run build:plugin`），先执行构建；
     2. 运行 `baseline_test_cmd`（验证未破坏既有回归测试）；
     3. 将 `private_acceptance_src` 拷入 `private_acceptance_dest_rel` 并运行 `private_acceptance_cmd`（验证真实生产边界全部通过）；
   - 记录 `baseline_passed`、`acceptance_passed`、通过/失败用例明细、退出码、改动文件数与 `workspace.diff`（不含 `node_modules` / `dist` / `bun.lock`）。

## 4. 脱敏回传产物（推送到私有仓 `Starduet/lorelum-eval-results`）

分支：`runs/real-oss-bench/<run-id>`
每个槽位归档：
- `grade.json`（基线回归 + 私有隐藏验收真实通过数与失败明细）
- `workspace.diff`（相对 `base_sha` 的源码 diff）
- `final-message.md`（Agent 最终汇报原文）
- `metrics.json`（耗时、请求数、重试数、工具数、Token）
- `lore-trace.json`（仅 B 组）

严禁推送 `gate/`、`events.jsonl`、`wire-audit.json`、`broker-receipt.json`、`node_modules/`、`*.zip`、凭据或内网网关地址。
