# Benchmark Workspace Rules

规则最近核对：2026-12-18（面向 AI 编程助手的仓库基线规则；人类贡献者入口见 [`CONTRIBUTING.md`](CONTRIBUTING.md)，文档阅读地图见 [`docs/README.md`](docs/README.md)。）

## 四条不可妥协的评测红线

1. **公开与私有严格隔离**：Agent 可见任务输入放在 `public/`；evaluator、oracle、校准缺陷、rubric 与评分配置放在 `private/`，绝不得复制到 Agent 工作区、模型输入、公开 trace 或日志。声明为实验条件的 `treatment` 只能按版本化、condition-scoped 契约交付（详见 [`treatments/README.md`](treatments/README.md)）。
2. **已出结果的冻结版本不可原地改写**：`suites/<suite>/tasks/<task-slug>/v<version>/` 一旦已有正式运行记录，必须创建 `v<version + 1>`；有正式记录的历史版本退休时仍保留在原路径（仅从 `suite.yaml` 默认活动集合移除），不得创建第二份可变归档副本（完整生命周期见 [`docs/TASK_LIFECYCLE.md`](docs/TASK_LIFECYCLE.md)）。`src/benchmark/` 下已被冻结任务引用的共享 evaluator helper 版本不得原地重写。
3. **禁止未授权模型调用与敏感产物入库**：不得仅凭文档或命令示例调用外部大模型 API；自主 Pack 对照（`bun run bench`）不预选 query、不预注入 Practice。绝不提交 `node_modules/`、`.env`、`.run-workspaces/`、日志、生成 diff、私有 Pack 快照或含凭据的运行产物。
4. **诚实表达实验边界**：pilot 运行仅作诊断证据，不得作为正式 benchmark 结论或写入 `results/records/`；运行健康度、功能语义硬门槛与代码质量软信号独立报告，禁止隐藏加权总分。

## 目录归属与验证命令

- 共享机器契约在 `schemas/`，正式/pilot 任务集在 `suites/`，孵化候选任务（含 `autonomous-pack/` 与 `practice-injection/`）在 `incubator/`，核心校验器、evaluator、JudgeAgent、outcome 契约与执行器代码在 `src/benchmark/`。完整布局见 [`docs/WORKSPACE_LAYOUT.md`](docs/WORKSPACE_LAYOUT.md)。
- 常用离线验证命令：
  - 修改 suite、任务、schema 或 benchmark 代码后，默认运行 `bun run check:runtime`（本地默认兼容其他 Node 版本，CI 使用 `-- --strict-host`）、`bun run validate` 与 `bun run test:contracts:core`；修改 `scripts/` 或 `src/benchmark/autonomous-pack/` 时还须运行 `bun run typecheck`、`bun run lint` 与 `bun run fmt:check`。
  - 涉及 runner、evaluator、schema、environment、policy 或 treatment 时补充运行 `bun run test:contracts:runner`。
  - 触及 `openspec/` 时运行 `bun run validate:openspec`。

## 变更分级与协作流程（对齐主仓库）

- **直接聚焦 PR（无需 OpenSpec）**：文档、社区设施、CI/开发工具链、不改变共享契约的 bug 修复、内部重构与非冻结探索 / `incubator/` 候选代码，直接从最新 `main` 拉分支提交单一主题 PR 并附真实验证结果即可。
- **需要 OpenSpec 对齐的契约变更**：凡新增或实质修改**正式 `suites/` 任务、共享 `schemas/`、评测语义（`evaluator` / `outcome`）、公开/私有隔离边界、核心 `runner` 契约、`treatment`、`environment`、实验协议或正式 `results/records/`**，先关联或创建单一范围 Issue，并在 `openspec/changes/<change-name>/` 通过 `bun run validate:openspec`；设计、实现与验证放在**同一个聚焦 PR** 内交付（需提前审阅设计时可先设为 Draft，不强制先开空壳初始 PR）。需求或边界不清时，编码前先与需求方确认范围、预期效果与非目标。详细步骤见 [`docs/CHANGE_WORKFLOW.md`](docs/CHANGE_WORKFLOW.md)。
- **独立审查**：触及 benchmark contract 的 PR 合并前须完成一次独立只读审查（见 [`docs/PR_REVIEW.md`](docs/PR_REVIEW.md)）；纯文档、社区设施与非契约修复豁免。
- **规则沉淀克制**：用户明确纠正后立即修正当前工作，**单次纠正不自动新增全局规则或纠错日志**；仅在满足复发、高风险缺口或用户明确要求时，按 [`docs/AGENT_GUIDANCE_MAINTENANCE.md`](docs/AGENT_GUIDANCE_MAINTENANCE.md) 评估。
- **协作语言与回读**：面向仓库协作者的 Issue、PR 标题、正文与重要评论默认使用中文（路径、命令与标识符保留原文）。创建或编辑 GitHub Issue/PR 后，须回读实际保存的 Markdown 确认标题、列表与段落未被压平或损坏。
