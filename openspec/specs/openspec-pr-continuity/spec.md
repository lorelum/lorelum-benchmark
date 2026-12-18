# openspec-pr-continuity Specification

## Purpose

定义 benchmark 契约类变更的轻量可追溯流程：区分直接聚焦 PR 与需要 OpenSpec 对齐的契约变更，保持单一 PR 证据链，并防止单次实验决定污染跨仓库稳定规范。

## Requirements

### Requirement: 契约变更先关联单一范围 Issue 并保持单一聚焦 PR

MUST：凡新增或实质修改正式 `suites/` 任务、共享 `schemas/`、评测语义（`evaluator` / `outcome`）、公开/私有隔离边界、核心 `runner` 契约、`treatment`、`environment`、实验协议或正式 `results/records/` 的变更，MUST 关联一张单一范围的 GitHub Issue，并在 `openspec/changes/<change-name>/` 通过 `openspec validate --strict` 校验。

OpenSpec artifacts、代码实现、验证记录与 `tasks.md` 勾选 MUST 在同一个功能分支与同一个聚焦 PR 内交付，不得拆分为互相割裂的设计 PR 与实现 PR。不强制先提交空壳初始 PR；需要提前对齐设计时可将同一 PR 先标为 Draft。PR 在 `tasks.md` 仍有未完成项且未正式放弃归档前 MUST NOT 提前合并；合并后发现的新契约范围 MUST 使用独立 OpenSpec change。

纯文档、社区设施、开发工具链、CI 维护、不改变既有契约的 bug 修复与内部重构，以及不改变共享契约的非冻结探索 / `incubator/` 候选代码，允许直接提交聚焦 PR，无需创建 Issue 或 OpenSpec change。

#### Scenario: 发起 benchmark 契约变更
- **WHEN** 维护者需要修改共享 schema、评测语义、核心 runner 契约或正式任务版本
- **THEN** 关联单一范围 Issue，创建并通过 strict 校验的 `openspec/changes/<change-name>/`，在同一分支与同一 PR 中推进设计与实现

#### Scenario: 发起非契约文档或工具链修复
- **WHEN** 维护者修复文档、社区模板、CI 脚本或不改变评测语义的工具缺陷
- **THEN** 可直接基于最新 `main` 提交聚焦 PR 并提供验证证据，无需额外创建 Issue 或 OpenSpec change

### Requirement: 关键未决边界在编码前与需求方对齐

MUST：对于影响题面、oracle、隔离边界、对照条件、评测语义、treatment、environment 或结论解释的未决决策，维护者在进入代码实现前 MUST 向需求方明确说明改动范围、预期效果、验证方式与非目标，并在获得确认后再实施；已由用户请求或关联 Issue 明确收敛的事项无需重复设卡。

未由当前 change 声明的领域方法条件不是实施门禁，也不得要求填写不适用说明。

#### Scenario: 存在会改变评测边界的未决决策
- **WHEN** 当前契约变更在隔离边界、评分语义或环境兼容性上存在实质未决选项
- **THEN** 维护者先向需求方呈现方案取舍与非目标，获确认并同步到 Issue/OpenSpec 后再编写实现代码

### Requirement: Stable spec 只承载脱离单次实验后仍成立的跨任务契约

MUST：新增或修改 `openspec/specs/` 中的 stable capability 时，必须填写非占位的 `## Purpose`，且每条 requirement MUST 在脱离当前 Issue、candidate、具体任务版本、模型、profile 与单次实验结论后依然成立。仅适用于单次实验或单个 candidate 的决定 MUST 留在对应 change 的 `design.md` / `tasks.md` 或任务自身契约中，不得写入 `openspec/specs/`。

#### Scenario: 单次 candidate 实验决定
- **WHEN** 某项约束只服务于单个 candidate（如特定试点题目或单次诊断配置）
- **THEN** 该约束留在当前 change 或 candidate 目录内，不提升为 `openspec/specs/` 稳定规范

#### Scenario: 跨任务通用的仓库级契约
- **WHEN** 某项约束在更换具体任务、模型和实验轨道后仍需全仓库遵守
- **THEN** 维护者可在填写明确 `## Purpose` 后将其沉淀至 `openspec/specs/`
