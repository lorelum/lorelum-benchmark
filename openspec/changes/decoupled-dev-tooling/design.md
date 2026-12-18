# Design: Decoupled Development Tooling

- **Issue**: #253
- **Change ID**: `decoupled-dev-tooling`

## Architectural Overview

Development static analysis (`@types/bun`, `oxlint`, `oxfmt`) is isolated in a dedicated `tooling/` directory with its own `tooling/package.json` and `tooling/bun.lock`. Root `package.json` keeps its exact runtime `dependencies` and `devDependencies` unchanged so root `bun.lock` remains byte-for-byte identical.

```text
tooling/
  package.json        # Pinned @types/bun, oxlint, oxfmt (private, dev-only)
  bun.lock            # Independent lockfile for dev tooling
tsconfig.json         # Strict TS gate scoped to active scripts/ & autonomous-pack/
.oxlintrc.json        # Org-aligned oxlint baseline; excludes suites/ & incubator/
.oxfmtrc.json         # Org-aligned oxfmt config; excludes suites/ & incubator/
scripts/
  run-dev-tooling.ts  # Deterministic wrapper checking tooling/node_modules presence
```

## File Responsibilities & Write Scope

| Path | Role |
| --- | --- |
| `tooling/package.json`, `tooling/bun.lock` | Pinned dev-only packages (`@types/bun`, `oxlint`, `oxfmt`) installed via `bun run tooling:install` (`bun install --cwd tooling --frozen-lockfile`). Never copied into `Dockerfile.formal-pi` or `Dockerfile.autonomous-pack`. |
| `tsconfig.json` | Strict TypeScript config (`strict: true`, `target: "ESNext"`, `lib: ["ESNext", "DOM"]`, `moduleResolution: "bundler"`, `allowImportingTsExtensions: true`, `noEmit: true`, `skipLibCheck: true`, `typeRoots: ["./tooling/node_modules/@types"]`, `types: ["bun"]`) scoped via `include` to `scripts/**/*.ts` and `src/benchmark/autonomous-pack/**/*.ts`. |
| `.oxlintrc.json` | Aligned with `lorelum/lorelum` (`plugins: ["typescript"]`, `correctness: "error"`, `suspicious: "warn"`, `perf: "warn"`, `no-debugger: "error"`, `typescript/no-explicit-any: "warn"`), ignoring `suites/`, `incubator/`, `cases/`, `treatments/`, `artifacts/`, `.run-workspaces/`, `scratch/`, `node_modules/`, `tooling/node_modules/`. |
| `.oxfmtrc.json` | Aligned with `lorelum/lorelum` (`proseWrap: "never"` for Markdown), ignoring fixture and generated directories above. |
| `scripts/run-dev-tooling.ts` (+ unit test) | Cross-platform runner (Windows + Linux/macOS) for `typecheck`, `lint`, `fmt`, and `fmt:check`. Fails closed with an actionable error (`Run "bun run tooling:install" first`) when `tooling/node_modules` is missing; runs `oxlint`/`oxfmt` only on the declared active scope (`scripts/` and `src/benchmark/autonomous-pack/`). |
| `package.json` | Adds `"license": "Apache-2.0"` and scripts `tooling:install`, `typecheck`, `lint`, `fmt`, `fmt:check`. Keeps `dependencies` and `devDependencies` unchanged so root `bun.lock` SHA-256 is untouched. |
| `src/benchmark/autonomous-pack/**` | Minimal type/lint fixes strictly needed for the active scope to pass `typecheck` and `lint` with zero behavior change. |
| `.github/workflows/validate.yml` | Adds `bun run tooling:install`, `bun run typecheck`, `bun run lint`, and `bun run fmt:check` to the fast `workspace` matrix job (Ubuntu + Windows). |
| `.gitignore` | Already ignores `node_modules/` recursively (covers `tooling/node_modules/`); verify before commit. |
| `README.md`, `README.zh-CN.md`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/WORKSPACE_LAYOUT.md` | Document `tooling/`, `tooling:install`, `typecheck`, `lint`, and `fmt:check` accurately. |

## Benchmark Integrity & Isolation Boundaries

1. **Public / Private Isolation**: `tooling/` and its configs are repository maintenance tools only; they are never copied into `.run-workspaces/`, agent public workspaces, model inputs, or Docker sandbox images.
2. **Runtime Lockfile & Environment Immutability**: Root `bun.lock` SHA-256 (`39d5b82637cb8c5e824fbde97d005d680b041486374c2092947c1467e9740b4a`) MUST remain unchanged. `environments/formal-pi-deepseek-v4-pro/v4`, `environments/local-pi/v5`, and `environments/local-wsl-pi/v5` remain untouched and pass `bun run check:runtime`.
3. **Frozen Fixture & Helper Protection**: `suites/`, `incubator/`, `cases/`, `treatments/`, and versioned shared helpers under `src/benchmark/evaluator/` are outside the `typecheck`/`lint`/`fmt` write scope; no `private/snapshot.json` is altered.
4. **No Model Calls / No Records**: All verification is deterministic and offline. No evaluator or LLM judge semantics are modified.

## Why `dev-tooling-isolation` Belongs in Stable Specs

The separation between repository-level dev tooling and pinned benchmark runtime environments holds regardless of specific task revisions, models, suites, or experiments. Without this invariant, any future dev-dependency upgrade would silently invalidate environment lockfile hashes, bloat sandbox containers, or risk reformatting frozen task fixtures and breaking their snapshots.

## Verification Plan

- Confirm root `bun.lock` has zero diff (`git diff -- bun.lock` is empty) and `bun run check:runtime -- --manifest-only` passes.
- Run `bun run tooling:install`, `bun run typecheck`, `bun run lint`, `bun run fmt:check`.
- Verify fail-closed behavior when `tooling/node_modules` is absent (covered by unit test on `scripts/run-dev-tooling.ts`).
- Run `bun run validate`, `bun run test:contracts:core`, `bun run test:contracts:runner`, `bun run validate:openspec`, `bun run test:openspec-purpose`.
- Confirm CI `workspace` (Ubuntu + Windows, Node `26.13.0`), `openspec-governance`, `runner-integration`, `formal-container`, and `required-validation` pass on PR.
