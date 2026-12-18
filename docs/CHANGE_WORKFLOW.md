# 变更与 PR 工作流

本文件是根 [`AGENTS.md`](../AGENTS.md) 链接的协作工作流指南，用于明确哪些改动可以直接提 PR、哪些契约变更需要 OpenSpec 对齐，以及验证与边界要求。

## 一、两类变更路径

### 1. 直接聚焦 PR（无需 Issue / OpenSpec）

以下改动**不改变评测语义、隔离边界、任务/快照身份、schema 或正式运行记录**，可直接从最新 `main` 拉功能分支提交单一主题 PR：

- 文档、新手指南、社区基础设施（`README`、`CONTRIBUTING`、模板等）优化；
- CI、开发工具链、校验脚本、非契约 bug 修复、内部重构，以及不改变共享契约的非冻结探索 / `incubator/` 候选代码；
- 仅按既有已批准决定消除 `openspec/specs/` 文字冲突且不改变适用范围的修正。

PR 正文需写清改动动机、范围边界与实际执行的验证命令和结果。

### 2. 需要 OpenSpec 对齐的契约变更

以下改动直接影响 benchmark 可复现性、公平性或跨轨道契约：

- 新增或修改正式 `suites/` 任务、共享 `schemas/`、评测语义（`evaluator` / `outcome`）、公开/私有隔离边界、核心 `runner` 契约、`treatment`、`environment`、实验协议或正式 `results/records/`。

执行步骤：

1. **确认关联 Issue**：优先复用已有 Issue；若尚无，先创建一张只收敛单一问题、边界、验收口径与验证要求的 Issue。
2. **编写并校验 OpenSpec**：在 `openspec/changes/<change-name>/` 撰写 `proposal.md`、`design.md`、必要的 `specs/` delta 与 `tasks.md`，并运行 `bun run validate:openspec` 确保 strict 通过。
3. **编码前对齐未决点**：若范围、预期效果、隔离边界或评测口径仍有未决决策，编码前向需求方清晰展示改动范围、预期效果、验证方式与非目标并获确认；已明确的决定直接推进，不制造额外仪式。
4. **单一聚焦 PR 交付**：OpenSpec、代码实现、验证与 `tasks.md` 勾选统一在**同一个功能分支和同一个 PR** 中推进，不拆分为“空壳 OpenSpec PR + 独立实现 PR”；需要提前征求设计意见时，可将 PR 先标记为 **Draft**，设计敲定后继续追加提交。`tasks.md` 仍有未完成项且未正式放弃归档前不得提前合并；合并后发现的新契约范围须单开独立 OpenSpec change。
5. **验证与独立审查**：按改动面运行对应验证命令（`check:runtime`、`validate`、`test:contracts:core` / `test:contracts:runner`、`validate:openspec`），并在合并前完成 [`docs/PR_REVIEW.md`](PR_REVIEW.md) 所述的独立只读审查。

## 二、Stable Spec 纪律（防止规范膨胀）

- `openspec/specs/` 只承载**脱离单个 Issue、candidate、任务、模型、profile 或单次实验后仍然成立**的跨仓库稳定契约。
- 仅适用于某次实验、单个 candidate 或特定任务版本的决定，留在对应 change 的 `design.md` / `tasks.md` 或该任务的 `private/` 契约中，不得沉淀为 `openspec/specs/` 的全局规范。
- 新增或修改 `openspec/specs/` 时，须填写清晰的 `## Purpose`（由 `bun run check:openspec-purpose` 自动校验），并在 PR 中简要说明该能力为何跨任务成立。

## 三、本地诊断与模型调用边界

- 用户明确授权的本地测试、离线校准、诊断或 smoke 可直接执行，无需另建 Issue；但不得创建正式 `results/records/`、不得修改已冻结版本，也不得把诊断结果当作正式 benchmark 结论。
- 涉及真实外部大模型 API 调用、正式 record 创建或 candidate 升级为正式 suite revision 时，必须先通过 `bun run validate`、public/private 隔离检查与相应授权门禁。
