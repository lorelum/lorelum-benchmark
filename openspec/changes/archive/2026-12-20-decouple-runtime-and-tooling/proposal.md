# Change Proposal: Decouple Sandbox Runtime Lockfile & Add Root Dev Tooling

- **Issue**: #253
- **Change ID**: `decouple-runtime-and-tooling`

## Why

Previously, sandbox container Dockerfiles (`Dockerfile.formal-pi`, `Dockerfile.autonomous-pack`), `.github/workflows/publish-formal-pi-image.yml`, and active `environments/` manifests all pinned the repository root `package.json` and `bun.lock`. As a result:

1. Adding normal developer tooling (`@types/bun`, `oxlint`, `oxfmt`) to root `devDependencies` would break every active environment's `lockfile_sha256`, force formal container rebuilds, and install dev-only linters/formatters inside sandboxed agent containers.
2. `bun run check:runtime` enforced exact host `node --version === v26.13.0` on every local developer machine, blocking contributors on Node 20/22/24 from running basic local checks.

## What Changes

1. Extract the minimal sandbox runtime dependency manifest into `runtime/pi/package.json` + `runtime/pi/bun.lock` (`@earendil-works/pi-coding-agent@1.5.0` and `ajv@^8.17.1` only).
2. Add new active environment manifests (`environments/local-pi/v6`, `environments/local-wsl-pi/v6`, `environments/autonomous-pack/v3`) pointing to `runtime/pi/package.json` and `runtime/pi/bun.lock`, while leaving historical environments (including published `formal-pi-deepseek-v4-pro/v4`) untouched.
3. Update `Dockerfile.formal-pi`, `Dockerfile.autonomous-pack`, `.github/workflows/publish-formal-pi-image.yml`, and `scripts/ci-change-classifier.ts` so container images and formal-image rebuild triggers track `runtime/pi/` instead of root dev dependencies.
4. Liberate root `package.json` / `bun.lock`: add `"license": "Apache-2.0"`, install `@types/bun@1.4.4`, `oxlint@1.74.0`, `oxfmt@0.59.0` directly in root `devDependencies`, add `tsconfig.json`, `.oxlintrc.json`, `.oxfmtrc.json`, and wire `typecheck`, `lint`, and `fmt:check` (initially covering `scripts/` and `src/benchmark/autonomous-pack/`) into CI `workspace`.
5. Relax local `scripts/check-runtime.ts`: keep strict exact host checks (`Bun 1.4.4`, `Node v26.13.0`, `Pi 1.5.0`) under `--strict-host` (enforced in CI & Docker builds), while default local `bun run check:runtime` validates manifests and warns instead of exiting non-zero if local Node differs from `26.13.0`.

## Non-Goals

- Do not overwrite historical environment manifests (`formal-pi-deepseek-v4-pro/v4`, `local-pi/v5`, `local-wsl-pi/v5`, `autonomous-pack/v2`) or invent an unpublished GHCR digest for `formal-pi-deepseek-v4-pro/v5`.
- Do not modify any `suites/` or `incubator/` task fixtures, `private/snapshot.json`, or frozen shared evaluator helpers under `src/benchmark/evaluator/`.
- Do not fix legacy strict TS errors outside `scripts/` and `src/benchmark/autonomous-pack/`.
- Do not execute real LLM API calls or create run records.
