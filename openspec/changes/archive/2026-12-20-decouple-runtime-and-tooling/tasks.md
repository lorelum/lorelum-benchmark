# Tasks: Decouple Sandbox Runtime Lockfile & Add Root Dev Tooling (#253)

## 1. Isolated Sandbox Runtime & Environments

- [x] 1.1 创建 `runtime/pi/package.json` 并生成冻结的 `runtime/pi/bun.lock`（仅含 `@earendil-works/pi-coding-agent@1.5.0` 与 `ajv@^8.17.1`）。
- [x] 1.2 新增指向 `runtime/pi/` 的活跃环境 manifest：`environments/local-pi/v6/environment.yaml`、`environments/local-wsl-pi/v6/environment.yaml`、`environments/autonomous-pack/v3/environment.yaml`（保留历史版本不变）。
- [x] 1.3 更新 `Dockerfile.formal-pi`、`Dockerfile.autonomous-pack`、`.github/workflows/publish-formal-pi-image.yml`、`scripts/ci-change-classifier.ts` 及单测，使容器与 formal 镜像触发绑定 `runtime/pi/`。

## 2. Root Dev Tooling & Relaxed Local Runtime Check

- [x] 2.1 在根目录 `package.json` 补齐 `"license": "Apache-2.0"`、安装 `@types/bun@1.4.4`、`oxlint@1.74.0`、`oxfmt@0.59.0` 到根 `devDependencies`，并添加 `typecheck`、`lint`、`fmt`、`fmt:check` 脚本。
- [x] 2.2 新增 `tsconfig.json`、`.oxlintrc.json`、`.oxfmtrc.json` 与 `src/benchmark/bun-compat.d.ts`，首批强门禁覆盖 `scripts/` 与 `src/benchmark/autonomous-pack/`，排除 `suites/`、`incubator/` 及历史冻结 helper。
- [x] 2.3 升级 `scripts/check-runtime.ts`（及单测）：校验 `runtime/pi/bun.lock` 与活跃环境一致；默认本地运行对不同宿主 Node 版本输出警告而非报错，`--strict-host` 在 CI 严格校验精确版本。
- [x] 2.4 修复 `src/benchmark/autonomous-pack/` 中首批严格范围暴露的 6 处类型/oxlint 错误，并以独立格式化提交用 `oxfmt` 对齐 `scripts/` 与 `src/benchmark/autonomous-pack/` 格式。

## 3. CI, Docs & Verification

- [x] 3.1 更新 `.github/workflows/validate.yml`：CI 改用 `bun run check:runtime -- --strict-host`，并在 `workspace` job 接入 `typecheck`、`lint`、`fmt:check`。
- [x] 3.2 同步更新 `README.md`、`README.zh-CN.md`、`CONTRIBUTING.md`、`AGENTS.md`、`environments/README.md`、`docs/WORKSPACE_LAYOUT.md`、`docs/AUTONOMOUS_PACK_BENCHMARK.md` 与 `docs/FORMAL_SMOKE.md`。
- [x] 3.3 完成全套离线验证（`check:runtime`、`typecheck`、`lint`、`fmt:check`、`validate`、`test:contracts:core`（含 `autonomous-pack` 单测）、`validate:openspec`、`test:openspec-purpose`），完成独立只读审查 findings 修复并验证 GitHub Actions 全绿。
