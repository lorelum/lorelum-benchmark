# ci-runtime-modernization Specification

## Purpose
定义 benchmark 仓库可重建 runtime 与 CI 校验拓扑，确保工具链版本一致、pull request 校验不重复、成本分层路径可控，并保留失败诊断与正式运行边界。
## Requirements
### Requirement: Exact runtime identity is synchronized

The repository MUST declare and validate exact baseline Bun, Node and Pi versions for the active CI and container runtime paths, while keeping sandbox runtime dependencies isolated in `runtime/pi/package.json` and `runtime/pi/bun.lock`. The `runtime/pi/` manifest and lockfile, formal container Dockerfile inputs, active environment manifests, documentation, and CI assertions MUST agree. CI and container checks MUST enforce exact Bun, Node, and Pi host versions via `bun run check:runtime -- --strict-host`, whereas default local `bun run check:runtime` MUST strictly verify manifest/lockfile consistency plus Bun and Pi versions and warn rather than fail when only the local host Node version differs. Runtime upgrades MUST create new active environment versions and MUST NOT rewrite the identity of historical environments or records.

#### Scenario: Fresh CI checkout resolves the declared runtime under strict host mode
- **WHEN** CI runs frozen dependency installation and `bun run check:runtime -- --strict-host`
- **THEN** dependency resolution succeeds and Bun, Node, and Pi report the exact declared versions alongside matching `runtime/pi/bun.lock` digests without a model call

#### Scenario: Local contributor runs runtime preflight on a different Node version
- **WHEN** a contributor runs default `bun run check:runtime` locally with consistent `runtime/pi/` manifests and exact Bun/Pi, but a different local Node version
- **THEN** manifest checks pass, a warning reports the local Node difference, and the command exits 0

#### Scenario: Historical environment remains interpretable
- **WHEN** a new runtime or decoupled `runtime/pi/` lockfile is activated
- **THEN** prior environment versions (including published `formal-pi-deepseek-v4-pro/v4`) and their recorded runtime identities remain unchanged

### Requirement: Pull request validation is single-run and cancellable

The fast validation workflow MUST run once for a pull request through `pull_request` and once for a post-merge `main` commit through `push`; feature-branch pushes MUST NOT create a duplicate full validation run. Runs for the same pull request or ref MUST share a concurrency group and cancel superseded runs.

#### Scenario: A commit is pushed to an open pull request

- **WHEN** a commit is pushed to a feature branch with an open pull request
- **THEN** only the pull request validation run is scheduled for that change, and a later commit cancels the earlier same-PR run

### Requirement: CI checks are separated by cost and relevance

Fast CI MUST retain deterministic validation, OpenSpec governance, and active-scope static quality gates (`typecheck`, `lint`, `fmt:check`). Runner/coordinator integration, formal container, and realistic repository calibration checks MUST remain available with explicit timeouts and conservative path-trigger rules rather than being deleted or run redundantly for every unrelated PR. The formal container trigger MUST track `Dockerfile.formal-pi`, `.dockerignore`, `runtime/pi/package.json`, `runtime/pi/bun.lock`, environments, runner/policies, and workflow definitions rather than root developer dependencies in root `package.json`/`bun.lock`. The path classifier MUST include the actual realistic calibration execution dependencies, including evaluate, snapshot, filesystem, task-discovery, and evaluator code. A stable aggregation check MUST always report the fast validation result and MUST treat a path-gated heavy job as acceptable only when it is successful or intentionally skipped. Candidate-specific smoke may be added only after the candidate is present in the base branch; this change MUST NOT depend on an unmerged candidate from another PR.

#### Scenario: An unrelated documentation or root dev-dependency change is submitted
- **WHEN** a PR changes only documentation or root dev-only dependencies outside `runtime/pi/` and runner/calibration contracts
- **THEN** fast required validation runs, while unrelated formal container workflows are not triggered

#### Scenario: A runner or formal container runtime input changes
- **WHEN** a PR changes runner, sandbox, environment, `runtime/pi/` manifest/lockfile, `.dockerignore`, or `Dockerfile.formal-pi`
- **THEN** the corresponding integration/container validation is scheduled and reports a bounded, diagnosable result

### Requirement: Snapshot identity is stable for declared text line endings

For v1 snapshot file manifests, snapshot generation and verification MUST normalize text line endings to LF only for an explicitly recognized text payload, while preserving raw-byte hashing for binary, invalid UTF-8, or control-heavy payloads. During verification, the stored snapshot version MUST select the digest policy: v1 may normalize recognized text, while v2 MUST always use raw-byte file digests. This scoped behavior MUST NOT change shared exact-byte hashes or v2 byte-level canonical Merkle identity, and MUST preserve public/private exclusion boundaries.

#### Scenario: The same text tree is checked out with different line endings

- **WHEN** equivalent candidate text files contain LF, CRLF, or mixed CRLF/LF line endings under the repository's text policy
- **THEN** v1 snapshot generation produces the same file digests and snapshot ID, and verification succeeds on each representation

#### Scenario: Binary or invalid text is not normalized

- **WHEN** a candidate contains binary bytes or invalid UTF-8 bytes
- **THEN** snapshot hashing uses the original bytes and does not silently transform the input

### Requirement: Process-backed tests are bounded without weakening production budgets

Runner/coordinator black-box tests MUST set explicit test and subprocess budgets large enough for supported CI platforms and MUST retain process-tree termination and cleanup. The test fixture budget MUST NOT alter the production request budget contract or formal experiment policy.

#### Scenario: Windows process startup is slower than the default test timeout

- **WHEN** the process-backed contract fixture runs on Windows with Bun `1.4.2`
- **THEN** the test remains bounded, completes or fails with a diagnostic timeout, and cleans all generated paths without leaving a record

