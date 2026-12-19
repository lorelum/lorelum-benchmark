# Tasks: Prune Zero-Record Retired Tasks (#257)

- [x] 1.1 核实 `results/records/` 为 0 条正式记录，并确认 13 个目标 `retired` 目录无活跃代码或测试引用。
- [x] 1.2 移除 `suites/realistic-react-skill-comparison/tasks/` 下 13 个零记录 `retired` 版本目录（保留 3 个活跃 pilot 任务原样不动）。
- [x] 1.3 更新 `suites/realistic-react-skill-comparison/suite.yaml`（`1.0.2`）与 `manifests/coverage.yaml`，使其仅声明 3 个活跃 pilot 任务及对应规则。
- [x] 1.4 同步更新 `docs/TASK_LIFECYCLE.md`、`CONTRIBUTING.md`、`docs/WORKSPACE_LAYOUT.md`，并移除过时草稿 `docs/SLIMMING_PLAN.md` 及其 `docs/README.md` 索引行。
- [ ] 1.5 运行全套离线校验（`check:runtime`、`typecheck`、`lint`、`fmt:check`、`validate`、`test:contracts:core`、`validate:openspec`、`test:openspec-purpose`、相对链接校验），推送 PR 并等待 CI（含 `realistic-repository`）与独立只读审查通过。
