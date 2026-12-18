# Change Proposal: Decoupled Development Tooling (`typecheck` / `oxlint` / `oxfmt`)

- **Issue**: #253
- **Change ID**: `decoupled-dev-tooling`
- **Track / Scope**: Repository developer infrastructure & CI quality gates (does not alter any benchmark task, evaluator semantics, runner behavior, treatment, environment, or run record)

## Why

Compared with `lorelum/lorelum`, this repository lacks repository-level TypeScript type checking (`typecheck`), linting (`oxlint`), and formatting (`oxfmt`) checks, and its root `package.json` omits `"license": "Apache-2.0"`.

Two repository invariants prevent adding dev tooling naively into root `devDependencies`:

1. `scripts/check-runtime.ts` and three environment manifests (`environments/formal-pi-deepseek-v4-pro/v4`, `environments/local-pi/v5`, `environments/local-wsl-pi/v5`) pin the exact SHA-256 of root `bun.lock`, and both `Dockerfile.formal-pi` and `Dockerfile.autonomous-pack` run `COPY package.json bun.lock ./ && RUN bun install --frozen-lockfile`. Adding linters/formatters/types to root `bun.lock` would force environment version bumps, formal image rebuilds, and dev-tool bloat inside sandboxed agent containers.
2. Strict TypeScript checks across all 214 `.ts` files surface ~249 legacy non-Bun errors across historical/frozen modules (including versioned shared evaluator helpers such as `src/benchmark/evaluator/v2/result.ts`), whereas `AGENTS.md` forbids rewriting shared evaluator helper versions referenced by frozen tasks.

## What Changes

1. Add a decoupled dev-tooling manifest (`tooling/package.json` + `tooling/bun.lock`) pinning `@types/bun`, `oxlint`, and `oxfmt` without changing root `bun.lock`.
2. Add root configuration (`tsconfig.json`, `.oxlintrc.json`, `.oxfmtrc.json`) and a thin runner script (`scripts/run-dev-tooling.ts`) exposing `tooling:install`, `typecheck`, `lint`, `fmt`, and `fmt:check` in root `package.json` (plus `"license": "Apache-2.0"`).
3. Enforce the first active gate on `scripts/` and `src/benchmark/autonomous-pack/` (50 `.ts` files, only a handful of strict TS errors), explicitly excluding frozen task fixtures (`suites/`, `incubator/`, `cases/`, `treatments/`) and historical frozen evaluator helpers.
4. Wire `tooling:install`, `typecheck`, `lint`, and `fmt:check` into the fast `workspace` CI job in `.github/workflows/validate.yml` while keeping `tooling/` isolated from sandbox container images and heavy path-gated CI jobs.
5. Update `README.md`, `README.zh-CN.md`, `CONTRIBUTING.md`, `AGENTS.md`, and `docs/WORKSPACE_LAYOUT.md` with the new commands and `tooling/` ownership boundary.

## Non-Goals

- Do not modify root `bun.lock` or root `dependencies` / `devDependencies`.
- Do not modify or bump `environments/formal-pi-deepseek-v4-pro/v4`, `local-pi/v5`, or `local-wsl-pi/v5`.
- Do not edit any `suites/` or `incubator/` task files, `private/snapshot.json`, or frozen shared evaluator helpers under `src/benchmark/evaluator/`.
- Do not clean up legacy strict TS errors in `src/benchmark/judge/`, `kernel/`, `runner/pi/v2/`, or `outcome/v1/` in this change (those can be opted into `tsconfig.json` incrementally in dedicated follow-up changes).
- Do not execute real LLM API calls or create run records.

## Capability Impact

- **Added stable capability**: `dev-tooling-isolation` — cross-change invariant ensuring development static-analysis tooling stays decoupled from sandbox runtime lockfiles, container images, and frozen benchmark fixtures across every track and experiment.
