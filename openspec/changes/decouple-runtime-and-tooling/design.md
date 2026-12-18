# Design: Decouple Sandbox Runtime Lockfile & Add Root Dev Tooling

- **Issue**: #253
- **Change ID**: `decouple-runtime-and-tooling`

## Architecture

Invert the dependency coupling so the **sandbox runtime** owns a dedicated minimal manifest (`runtime/pi/package.json` + `runtime/pi/bun.lock`), freeing the **repository root** (`package.json` + `bun.lock`) to behave as a standard Bun + TypeScript project like `lorelum/lorelum`.

```text
runtime/pi/
  package.json        # Minimal sandbox deps: @earendil-works/pi-coding-agent@1.5.0, ajv@^8.17.1
  bun.lock            # Pinned by Dockerfiles & active environments/ (never polluted by linters)

package.json          # Normal root dev manifest: license Apache-2.0, @types/bun, oxlint, oxfmt, scripts
tsconfig.json         # Strict TS gate for scripts/ & src/benchmark/autonomous-pack/ (excludes frozen fixtures)
.oxlintrc.json        # Org-aligned oxlint baseline; excludes suites/ & incubator/
.oxfmtrc.json         # Org-aligned oxfmt config; excludes suites/ & incubator/
```

## Key Decisions

1. **Historical environments remain immutable**: `environments/formal-pi-deepseek-v4-pro/v4`, `local-pi/v5`, `local-wsl-pi/v5`, and `autonomous-pack/v2` stay untouched. New active manifests (`local-pi/v6`, `local-wsl-pi/v6`, `autonomous-pack/v3`) reference `runtime/pi/package.json` and `runtime/pi/bun.lock`. After merging to `main`, `.github/workflows/publish-formal-pi-image.yml` builds and publishes the leaner `formal-pi` image so `formal-pi-deepseek-v4-pro/v5` can pin its real immutable GHCR digest.
2. **CI trigger separation**: `publish-formal-pi-image.yml` and `scripts/ci-change-classifier.ts` (`formalPaths`) watch `runtime/pi/package.json` and `runtime/pi/bun.lock` instead of root `package.json` / `bun.lock`, so future root dev-tool updates do not trigger formal Docker image rebuilds.
3. **Local vs CI runtime enforcement**: `scripts/check-runtime.ts` supports three modes:
   - default (`bun run check:runtime`): verifies manifests and `runtime/pi/bun.lock` SHA-256 strictly, verifies Bun & Pi versions, and warns (instead of failing) when local host Node differs from `26.13.0`;
   - `--strict-host` (CI `workspace`, `runner-integration`, `realistic-repository`): strictly asserts exact `Bun 1.4.4`, `Node v26.13.0`, and `Pi 1.5.0`;
   - `--manifest-only`: skips host binary checks.
4. **Scoped quality gates**: `tsconfig.json`, `lint`, `fmt`, and `fmt:check` cover `scripts/` and `src/benchmark/autonomous-pack/` (plus ambient `src/benchmark/bun-compat.d.ts` for Bun 1.4.4's `Bun.cwd`), explicitly excluding `suites/`, `incubator/`, `cases/`, `treatments/`, and frozen shared evaluator helpers.

## Why `runtime-lockfile-isolation` Belongs in Stable Specs

Separating sandbox container runtime locks from repository development dependencies—and keeping exact patch-level host Node enforcement scoped to CI/containers rather than blocking local contributors—is a cross-track repository invariant independent of any single task, model, or experiment.
