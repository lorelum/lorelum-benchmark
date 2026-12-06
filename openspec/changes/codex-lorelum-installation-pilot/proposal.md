# Proposal

## Why

缺少「未装 Lorelum」与「按官方方式安装 Lorelum」在同一 Codex 和模型上完成同一工程任务的端到端对照。Pi 的人为 Practice 注入和主仓 1,000 题检索记录分别回答注入效果和候选排名问题，均不是此次任务通过率证据。

关联 [#248](https://github.com/lorelum/lorelum-benchmark/issues/248)：跟踪 Codex 实际安装的收益、负效应与开销，包括两题 pilot 和其后的正式确认轮。本变更只做首个可复核交付，不以两题结案。已完成的 [#242](https://github.com/lorelum/lorelum-benchmark/issues/242) 是复用来源：它对比 Pi 空 Store vs 安装 Pack，两组均有 Lore 工具；[#240](https://github.com/lorelum/lorelum-benchmark/issues/240) 是不同模型和处理条件的独立后端实验。初始 PR 只纳入设计；经 Plan 确认后在同一 PR 实施。

## What Changes

- 先以现有 CSV 导入候选做一次真实 Codex 配对，复用 Autonomous Pack 私有 verifier；再接入一条 SWE-bench Lite 原题及上游原评分。四个预定 slot，保留每次原始 attempt，先证明安装、独立评分和审计链路，不先泛化 runner。
- 两组 Codex、GPT-6.2 Sol high、公开输入及权限/预算一致；A 不安装，B 仅通过官方路径安装冻结的插件、CLI、Pack。B 由 Agent 自己决定是否 query/get，不提示或预选 Practice。
- 分开保留功能、运行健康、代码质量（本 pilot 不打分）、检索、墙钟及可得实际成本。没有运行就不产出实跑记录；pilot 不进入正式确认集，不用来估计收益。
- 为后续正式两轨冻结给出规则；Fast、Pi、omp 案例各自后置，不进入此次主对照。

## Capabilities

### New Capabilities

- `product-installation-pair-evidence`：真实安装 vs 未安装对照的运行边界和可核验证据。规则适用于不同宿主、课程题与上游题；具体版本、slot、数据集和预算仅留在本次 design/tasks。

### Modified Capabilities

无。不重定义空 Store 对照、历史注入、检索诊断或正式 record 契约。

## Impact

初始 PR 只含 OpenSpec，不跑模型、不公开结果。获确认后的 pilot 实施仅在本仓：计划与复现说明位于 `experiments/`，必要的最薄桥接位于 `src/benchmark/autonomous-pack/`，原始产物进入受控存储；不改既有题/verifier、Pi runner、正式记录或其他仓库产品合同。不写博客正文。
