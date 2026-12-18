# Benchmark Workspace Rules

规则最近核对：2026-12-18（仅表示根规则已在该日期完成实际范围复核；不是普通编辑日期，也不会自动使规则失效。）

## 仓库边界与不变量

- 共享机器契约放在 `schemas/`，冻结/正式任务集放在 `suites/`，尚未冻结的候选任务（含 `autonomous-pack/` 与 `practice-injection/`）放在 `incubator/`，校验器、evaluator、JudgeAgent、outcome 契约与执行器代码放在 `src/benchmark/`。完整目录归属见 [`docs/WORKSPACE_LAYOUT.md`](docs/WORKSPACE_LAYOUT.md)。
- 正式 suite 任务版本位于 `suites/<suite>/tasks/<task-slug>/v<version>/`。一旦某个版本已有运行记录，严禁原地修改；必须创建下一个版本 `v<version + 1>`。
- 保留每个正式版本的源码与快照在仓库原路径。退休历史版本时，仅将其从 `suite.yaml` 的默认活动集合移除，不得创建第二份可变归档副本。
- `src/benchmark/` 下的共享 evaluator helper 按版本目录维护；严禁改写已被冻结任务引用的历史 helper 版本。
- Agent 可见任务输入放在 `public/`；evaluator、oracle、校准缺陷与评分配置放在 `private/`，绝不得复制到 Agent 工作区或模型输入。声明为实验条件的 `treatment` 只能按版本化、condition-scoped 契约交付，细节以 [`treatments/README.md`](treatments/README.md) 为准。
- 自主 Pack 对照（`bun run bench`、`incubator/autonomous-pack/`）不预选 query、不预注入 Practice；真实模型执行须获明确授权，pilot 产物与受控交接包不得作为正式记录提交，细则见 [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](docs/AUTONOMOUS_PACK_BENCHMARK.md)。
- 绝不提交 `node_modules/`、`.env`、`.run-workspaces/`、日志、生成 diff、私有 Pack 快照或含敏感信息的运行产物；只提交重建 starter 所需的依赖 manifest 与 lockfile。
- 修改 suite、任务、schema 或 benchmark 代码后，默认运行 `bun run check:runtime`（本机 Node 非固定版本且仅做离线契约校验时使用 `bun run check:runtime -- --manifest-only`）、`bun run validate` 与 `bun run test:contracts:core`；修改 `scripts/` 或 `src/benchmark/autonomous-pack/` 时还须运行 `bun run typecheck`、`bun run lint` 与 `bun run fmt:check`（首次需执行 `bun run tooling:install`）；涉及 runner、evaluator、schema、environment、policy 或 treatment 时补充运行 `bun run test:contracts:runner`；触及 `openspec/` 时运行 `bun run validate:openspec`。
- 维护者指南与规范适用范围以 [`docs/README.md`](docs/README.md) 为阅读导航（导航页本身不是第二套规范）；人类贡献者入口见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

## OpenSpec 与 PR 流程

- 修改 suite、任务、schema、evaluator、runner、treatment、environment、实验协议或 record 前，必须先确认关联 Issue 和经 strict validation 的 OpenSpec；不改变评测语义与契约的非契约类流程/文档/社区设施修复，以及仅按既有已批准决定消除 stable spec 文字冲突且不改变适用范围/允许行为的修正，可走直接 PR 例外（详细边界见 [`docs/CHANGE_WORKFLOW.md`](docs/CHANGE_WORKFLOW.md)）。
- 对上述契约变更、OpenSpec change 或用户授权的本地诊断，开始前必须读取并遵守 [`docs/CHANGE_WORKFLOW.md`](docs/CHANGE_WORKFLOW.md) 中对应步骤；信息不足或范围与用户目标冲突时先澄清，不自行扩大。
- 对 benchmark contract change，OpenSpec strict validation 和初始 PR 完成后、任何实现代码前，必须进入 Plan mode（客户端不支持时用等效规划阶段）并获用户确认；完整规划要求见工作流指南。
- 用户明确纠正后，立即修正当前理解、计划和交付；不再沿用已否定假设或重复询问已澄清点。**单次纠正不自动新增全局规则，也不建立逐条纠错日志**。
- 只有同一错误模式在至少两个有可核验证据的独立任务复现、一次高风险事件暴露规范缺口/冲突，或用户明确要求固化时，才触发“是否沉淀”的评估；触发评估不等于必然新增规则。
- 评估、范围判定与防止规则堆叠的步骤见 [`docs/AGENT_GUIDANCE_MAINTENANCE.md`](docs/AGENT_GUIDANCE_MAINTENANCE.md)。只在触发时读取，不作为每个任务的额外清单。

## PR Review 与协作规范

- 触及 benchmark contract 的 PR 必须执行 [`docs/PR_REVIEW.md`](docs/PR_REVIEW.md) 所述的两轮独立只读审查；小型流程、文档或社区设施修正可豁免，但 PR 正文必须说明范围。
- 面向仓库协作者的 Issue、PR 标题、正文、review 和重要状态评论默认使用中文；用户明确要求其他语言时除外。文件路径、命令、代码标识符和不可翻译的专有名词可保留原文。
- Issue 或 PR 的正文必须使用清晰的 Markdown 标题、段落和列表。创建或编辑后，提交者必须回读 GitHub 实际保存的标题、正文和重要评论，确认换行、列表和段落没有被压平或损坏；未通过回读验证前不得请求 review 或合并。
