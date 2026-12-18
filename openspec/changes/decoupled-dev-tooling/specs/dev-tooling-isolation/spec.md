# dev-tooling-isolation Specification

## Purpose

定义 benchmark 仓库开发期静态检查工具链（类型检查、lint、格式化）与沙箱运行环境锁文件及冻结任务夹具之间的隔离契约，确保引入或升级开发工具不会破坏环境身份、污染沙箱容器或改动冻结快照。

## ADDED Requirements

### Requirement: Development tooling is decoupled from the pinned sandbox runtime lockfile

Development-only static analysis dependencies (such as type definitions, linters, and formatters) MUST be managed outside the root runtime dependency lockfile (`bun.lock`) whenever that lockfile is pinned by active `environments/` manifests or agent sandbox Dockerfiles. Installing or running development tooling MUST NOT alter the root `bun.lock` SHA-256 digest and MUST NOT inject dev-only tooling into agent sandbox container images.

#### Scenario: Development tooling is installed and executed in a clean checkout
- **WHEN** a contributor or CI installs the isolated development tooling manifest and runs `typecheck`, `lint`, and `fmt:check`
- **THEN** the root `bun.lock` digest remains identical to the value pinned by active environment manifests and `bun run check:runtime` continues to pass without modifying `environments/`

#### Scenario: Development tooling dependencies are missing locally
- **WHEN** a contributor invokes `typecheck`, `lint`, or `fmt:check` before installing the isolated development tooling dependencies
- **THEN** the command fails closed with a non-zero exit code and an actionable installation instruction rather than silently passing

### Requirement: Static analysis and formatting exclude frozen fixtures and versioned helpers

Repository-level `typecheck`, `lint`, and `fmt` configurations MUST declare an explicit active target scope and MUST exclude frozen or candidate benchmark fixtures (`suites/`, `incubator/`, `cases/`, `treatments/`) as well as versioned frozen evaluator helpers from automatic checks and formatting writes.

#### Scenario: Formatting or linting runs across the repository
- **WHEN** a contributor runs repository `lint`, `fmt`, or `fmt:check`
- **THEN** only the declared active tooling/harness source scope is checked or formatted, and no file under `suites/` or `incubator/` (or any `private/snapshot.json`) is modified

#### Scenario: Active source code introduces a type error or correctness lint violation
- **WHEN** a change inside the declared active scope introduces a TypeScript strict type error, an `oxlint` correctness error, or unformatted code
- **THEN** the corresponding `typecheck`, `lint`, or `fmt:check` command exits non-zero and blocks fast CI validation
