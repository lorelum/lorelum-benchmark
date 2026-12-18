# Tasks: Decoupled Development Tooling (#253)

## 1. OpenSpec & Plan Gate

- [x] 1.1 创建并回读单一范围 GitHub Issue #253。[Write scope: GitHub Issue]
- [x] 1.2 在 `codex/decoupled-dev-tooling` 分支创建并严格校验 OpenSpec artifacts（`proposal.md`、`design.md`、`specs/dev-tooling-isolation/spec.md`、`tasks.md`）。[Write scope: `openspec/changes/decoupled-dev-tooling/`]
- [x] 1.3 推送仅含 OpenSpec artifacts 的初始 PR（#254）并完成回读验证。[Write scope: GitHub PR]
- [x] 1.4 进入 Plan 阶段并获需求方明确确认范围、预期效果、验证方式与非目标；首批强门禁确认锁定 `scripts/` + `src/benchmark/autonomous-pack/`。[Write scope: `openspec/changes/decoupled-dev-tooling/`]

## 2. Isolated Dev Tooling & Configuration

- [x] 2.1 创建 `tooling/package.json` 并生成冻结的 `tooling/bun.lock`（固定 `@types/bun`、`oxlint`、`oxfmt` 版本），确认根目录 `bun.lock` 字节未变化。[Write scope: `tooling/`]
- [x] 2.2 新增根目录 `tsconfig.json`、`.oxlintrc.json`、`.oxfmtrc.json`，明确覆盖 `scripts/` 与 `src/benchmark/autonomous-pack/`，并排除 `suites/`、`incubator/`、`cases/`、`treatments/` 及冻结 evaluator 目录。[Write scope: `tsconfig.json`, `.oxlintrc.json`, `.oxfmtrc.json`]
- [x] 2.3 实现 `scripts/run-dev-tooling.ts` 及单元测试 `scripts/run-dev-tooling.test.ts`（覆盖缺失 `tooling/node_modules` 时的 fail-closed 行为与命令参数构建）。[Write scope: `scripts/run-dev-tooling.ts`, `scripts/run-dev-tooling.test.ts`]
- [x] 2.4 更新根目录 `package.json`：补充 `"license": "Apache-2.0"` 及 `tooling:install`、`typecheck`、`lint`、`fmt`、`fmt:check` 脚本（不修改 `dependencies` 与 `devDependencies`），并将 `scripts/run-dev-tooling.test.ts` 纳入 `test:contracts:core`。[Write scope: `package.json`]

## 3. Active Scope Cleanup & CI Integration

- [x] 3.1 修复首批强制范围（`scripts/` 与 `src/benchmark/autonomous-pack/`）内暴露的真实严格类型或 `oxlint` 错误，并按 `.oxfmtrc.json` 对齐该范围内代码格式（不改变运行语义，不触及冻结历史模块）。[Write scope: `scripts/`, `src/benchmark/autonomous-pack/`]
- [x] 3.2 在 `.github/workflows/validate.yml` 的 `workspace` job 中接入 `bun run tooling:install`、`bun run typecheck`、`bun run lint`、`bun run fmt:check`，并核对 `scripts/ci-change-classifier.ts` 分类边界。[Write scope: `.github/workflows/validate.yml`, `scripts/ci-change-classifier.ts`]
- [x] 3.3 同步更新 `README.md`、`README.zh-CN.md`、`CONTRIBUTING.md`、`AGENTS.md` 与 `docs/WORKSPACE_LAYOUT.md` 中的命令与 `tooling/` 目录说明。[Write scope: `README.md`, `README.zh-CN.md`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/WORKSPACE_LAYOUT.md`]

## 4. Verification & Independent Review

- [x] 4.1 核验根目录 `bun.lock` 无任何变更，离线运行 `bun run check:runtime -- --manifest-only`、`bun run validate`、`bun run typecheck`、`bun run lint`、`bun run fmt:check`、`bun run test:contracts:core`、`bun test src/benchmark/autonomous-pack`、`bun run validate:openspec`、`bun run test:openspec-purpose`。[Write scope: verification only]
- [ ] 4.2 确认 GitHub Actions 全部必需及触发的重型 job（`workspace`、`openspec-governance`、`runner-integration`、`formal-container`、`required-validation`）通过。[Write scope: CI verification]
- [ ] 4.3 按 `docs/PR_REVIEW.md` 完成两轮独立只读审查并留档证据，在最终通过前不合并 PR。[Write scope: review evidence]
