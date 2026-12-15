# 两阶段「写代码 → 新人接手」评测协议（Protocol）

## 1. 角色与对照组

- **一期（Phase 1：代码产出对比）**：
  - **A 组（Baseline）**：原生 Codex `0.131.0`（无 Lorelum 插件、CLI、配置或环境变量）；
  - **B 组（Installed Lorelum）**：同版本 Codex + 官方插件 & CLI `0.1.0-alpha.8` + 隔离 `<eval-store>` 内 9 个固定版本官方 Packs（161 条有效 Practice，含定版 `code-review@0.2.0` 与 `backend-engineering@0.2.0`，**零手工注入**）。
  - 一期可按批次运行 `gpt-6.3-astra (medium)`（以及按需追加 `gpt-6.2-sol (high)`）。
  - 一期 Agent **严禁看到** `private/phase1-acceptance.*`、`private/phase2-prompt.md` 或 `private/phase2-acceptance.*`。
- **二期（Phase 2：统一干净新人 Agent 盲接测试）**：
  - **接手人固定且完全对称**：无论接手 A 的代码还是 B 的代码，二期一律使用**完全干净的 `gpt-6.3-astra (medium)`（无 Lorelum、全新独立会话、零一期对话历史）**，只看到一期交付后的工作区代码树 + `private/phase2-prompt.md`。
  - 若某组一期未通过私有 `phase1-acceptance` 验收，仍如实记录一期失败原因；只有通过一期验收的交付树才进入二期交接对比（若仅一方通过，可单列另一方的一期失败证据而不伪造二期数据）。

## 2. 沙箱、断网与离线验收规则

1. **端到端禁网与零 `web_search`**：一期与二期全部槽位均显式禁用 `web_search`（`-c web_search="disabled"`），工具沙箱断网（B 组仅连本机离线 Lorelum 后端，161/161 预热就绪 + `ps_identity.py` ticks 校验）。
2. **离线可执行环境**：
   - `handoff-01`（Bun TS）：零外部 npm 依赖，离线直接运行 `bun test`；
   - `handoff-02`（Python 3.12 + SQLite）：零外部 pip 依赖，离线直接运行 `python3 -m unittest`；
   - `handoff-03`（React 19 + TS）：由预检阶段按锁定 `package.json` + `bun.lock` 离线预装一次 `node_modules` 并向各沙箱独立拷贝，运行期完全断网执行 `bun test`。
3. **私有验收隔离执行**：
   - Agent 只能运行工作区自带的公开测试或自己编写的测试；
   - 阶段结束后，runner 在**隔离只读/副本验证环境**里将 `private/phase1-acceptance.*`（或 `phase2-acceptance.*`）拷入副本并运行，记录真实通过数、失败详情与退出码；绝不把私有测试留在交付树中。
4. **二期返工/轮次测量**：
   - 二期新人 Agent 单轮独立完成开发与自测后交付，记录：**是否一次通过（二期验收 + 一期全部回归均绿）**、总净耗时、模型请求数、工具调用数、读文件次数、Token 用量、以及相对一期交付树的改动文件数与增删行数（衡量二期爆炸半径与返工量）。
   - 如二期首轮未通过私有验收，允许固定最多 **1 次统一中性追问**（仅告知“复测未通过，请重新检查二期需求与一期既有行为是否全部满足并修复”，不泄露私有测试代码），以区分“一次通过”“追问 1 轮返工通过”“两轮仍未通过”。

## 3. 归档产物

每题归档于 `scratch/handoff-eval/runs/<run-id>/<task-id>/<A|B>/`：
- `phase1/`：`metrics.json`、`wire-audit.json`、`lore-trace.json`（B 组）、`workspace.diff`（相对起跑线）、`phase1-grade.json`（私有验收结果）
- `phase2/`：`metrics.json`、`wire-audit.json`、`handoff.diff`（相对一期交付树）、`phase2-grade.json`（二期验收 + 一期回归复跑结果）
