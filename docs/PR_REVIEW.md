# PR Review 规范

本文件是根 [`AGENTS.md`](../AGENTS.md) 链接的审查指南，适用于触及 **benchmark contract**（正式 `suites/` 任务、共享 `schemas/`、评测语义 `evaluator` / `outcome`、公开/私有隔离边界、核心 `runner` 契约、`treatment`、`environment`、实验协议或正式 `results/records/`）的 PR。纯文档、社区设施、开发工具链、非契约修复及不改变共享契约的非冻结探索 / `incubator/` 候选可豁免此门禁，但在 PR 正文中需说明范围。

## 独立只读审查原则

- **上下文隔离**：独立审查要求 reviewer 未参与该 PR 的实现过程（新 agent 或新 session，不继承实现线程的对话、试错日志或作者自评），仅依据固定 commit SHA 对应的 diff、Issue、OpenSpec、仓库规范与可复现验证结果形成判断。
- **绑定固定 SHA**：审查结论只覆盖被审的 commit SHA。修复发现的问题产生新提交后，须在新 SHA 上复核确认。
- **只读不顺带改代码**：审查过程只产出 findings 与证据，不直接在审查会话中修改被审代码。作者在同一上下文做的自查应明确标为 `self-check`，不替代独立审查。

## 一次完整审查的核查重点

契约类 PR 合并前须完成 **1 轮覆盖以下两方面重点的独立只读审查**（高风险契约或大型重构可按需追加复审，不再机械强制两轮）：

1. **评测有效性与安全红线**
   - `public/` 与 `private/` 隔离是否严密，是否存在 evaluator、oracle、calibration、rubric 或凭据泄露风险；
   - 冻结版本、共享 evaluator helper、snapshot 与正式 record 生命周期是否未被破坏；
   - 失败态、超时态与 `indeterminate` 是否如实保留，未伪装成通过或语义失败；
   - 声明的验证命令与结果是否覆盖真实风险，未用“本地已测”代替证据。
2. **代码结构与长期可维护性**
   - 是否存在明显逻辑缺陷、竞态、路径穿越/清理遗漏或未收敛的边界条件；
   - 是否有不必要的过度抽象、重复 helper、死逻辑或可简化的冗余分支；
   - 单文件体量与模块职责是否合理，是否复用了仓库已有 canonical 能力。

## 审查记录建议

在 PR 评论或验证记录中简明留存：审查对象 commit SHA、独立 reviewer 标识、实际检查/验证范围、blocking（must-fix）与非阻断建议（should-fix）的处置结果，以及未覆盖范围。
