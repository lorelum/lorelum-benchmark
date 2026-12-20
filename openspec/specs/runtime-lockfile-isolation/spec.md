# runtime-lockfile-isolation Specification

## Purpose
Isolate container sandbox runtime dependencies under `runtime/pi/` from repository-root developer tooling, distinguish local Node.js compatibility warnings from strict CI/container runtime pinning, and exclude frozen fixtures from repository static analysis.

## Requirements
### Requirement: Sandbox container runtime lockfile is isolated from root developer dependencies

Agent sandbox Dockerfiles and active environment manifests MUST pin their runtime dependencies through the dedicated minimal manifest under `runtime/pi/` (`runtime/pi/package.json` and `runtime/pi/bun.lock`) rather than the repository root `bun.lock`. Repository-level development tools (such as `@types/bun`, `oxlint`, and `oxfmt`) MUST reside in the root manifest and MUST NOT be copied into sandbox container images or trigger formal container image rebuilds.

#### Scenario: Developer tools are updated in root package.json
- **WHEN** a contributor adds or updates a root dev dependency (such as `oxlint` or `@types/bun`)
- **THEN** `runtime/pi/bun.lock` remains unchanged, active `environments/` lockfile digests remain valid, and formal Pi container image workflows are not triggered

#### Scenario: Sandbox image is built from Dockerfile.formal-pi or Dockerfile.autonomous-pack
- **WHEN** Docker builds a sandbox runtime image
- **THEN** only `runtime/pi/package.json` and `runtime/pi/bun.lock` are installed inside the container, providing the exact pinned Pi runtime without dev linters or formatters

### Requirement: Runtime preflight distinguishes local compatibility from strict CI/container pinning

`bun run check:runtime` MUST always enforce consistency between `runtime/pi/package.json`, `runtime/pi/bun.lock`, and active environment manifests. Exact host `Node.js` patch-version matching MUST be enforced in CI and container checks via `--strict-host`, while default local invocation MUST warn rather than fail when only the local host `Node.js` version differs from the pinned container version.

#### Scenario: Local contributor runs check:runtime on a different Node.js version
- **WHEN** a contributor runs `bun run check:runtime` locally with consistent manifests and pinned Bun/Pi, but a different local Node.js version (such as Node 22)
- **THEN** manifest checks pass, a clear warning notes the Node.js version difference, and the command exits 0

#### Scenario: CI runs strict host runtime check
- **WHEN** CI runs `bun run check:runtime -- --strict-host`
- **THEN** any mismatch in Bun, Node.js, or Pi host versions fails closed with a non-zero exit code

### Requirement: Repository static analysis excludes frozen fixtures and historical evaluator helpers

Repository-level `typecheck`, `lint`, and `fmt` scripts MUST target an explicitly declared active harness scope and MUST exclude `suites/`, `incubator/`, `cases/`, `treatments/`, and frozen shared evaluator helper versions from automatic checks and formatting writes.

#### Scenario: Contributor runs repository lint or fmt
- **WHEN** `bun run lint`, `bun run fmt`, or `bun run fmt:check` runs
- **THEN** only the declared active harness paths are checked or formatted, and no file under `suites/` or `incubator/` is modified

