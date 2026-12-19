# Contributing to Lorelum Benchmark

Thank you for your interest in contributing to **Lorelum Benchmark**! This guide covers local setup, contribution workflows, task authoring paths, and repository rules.

> **Using an AI coding assistant (Codex, Claude Code, Cursor, Antigravity, etc.)?**
> Read [`AGENTS.md`](./AGENTS.md) as well. `CONTRIBUTING.md` is the entry guide for human contributors; `AGENTS.md` carries the repository-level execution and safety gates for agents.

## Table of Contents

- [Code of Conduct](#code-of-conduct)
- [Development Environment](#development-environment)
- [Which Workflow Applies?](#which-workflow-applies)
- [Contributing a Coding Task](#contributing-a-coding-task)
- [Freeze, Revision, and Retirement Rules](#freeze-revision-and-retirement-rules)
- [Results, Artifacts, and Secrets](#results-artifacts-and-secrets)
- [Pull Request Expectations](#pull-request-expectations)
- [AI-Assisted Contributions](#ai-assisted-contributions)
- [Security](#security)

## Code of Conduct

Everyone participating in this repository is expected to follow the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Development Environment

### Prerequisites

Pinned tool versions verified by CI (`.github/workflows/validate.yml`) and `bun run check:runtime`:

- **Bun `1.4.4`**
- **Node.js `26.13.0`**
- **Git**
- **Docker** (optional for doc/schema changes; required for containerized Autonomous Pack calibration/runs and Pi sandbox checks)

### Setup and Offline Verification

```sh
git clone https://github.com/lorelum/lorelum-benchmark.git
cd lorelum-benchmark
bun install --frozen-lockfile

# Required fast validation (matches CI workspace & openspec-governance jobs)
bun run check:runtime          # Local mode warns on non-26.13.0 Node; CI enforces exact versions with `-- --strict-host`
bun run typecheck
bun run lint
bun run fmt:check
bun run validate
bun run test:contracts:core
bun run validate:openspec
```

Additional commands depending on what you changed:

| Command | When to run |
| --- | --- |
| `bun run test:contracts:runner` | Changes to runners, evaluators, schemas, environments, policies, or treatments. |
| `bun run test:realistic-repo` | Changes to `suites/realistic-react-skill-comparison/` or its evaluator/kernel. Requires Playwright Chromium (`bunx playwright@1.61.1 install --with-deps chromium`). |
| `bun --no-env-file run bench task inspect <abs-task-dir>` | Inspecting an Autonomous Pack v2 task under `incubator/autonomous-pack/`. |
| `bun run evaluate -- <suite> <task-slug>/v<version>` | Running a suite task's private evaluator locally. |

Offline validation never calls external LLM APIs and does not need a `.env` file.

## Which Workflow Applies?

This repository uses two contribution lanes so small fixes stay lightweight while benchmark validity stays auditable.

### Lane 1: Direct Focused PR (Non-Contract Changes)

You can open a focused PR directly from a feature branch (no Issue or OpenSpec required) when your change **does not** alter benchmark evaluation semantics, isolation boundaries, shared schemas, formal task/snapshot identity, or official records:

- Documentation, onboarding, README, or community template improvements
- CI, development tooling, validation, bug fixes, refactors, and non-frozen exploratory / `incubator/` candidate work that preserves shared contracts
- Pure wording conflict cleanup in an existing `openspec/specs/` file that strictly follows an already-approved decision without changing scope or allowed behavior

State the motivation, scope boundaries, and exact verification commands/results in your PR body.

### Lane 2: OpenSpec-Aligned PR (Benchmark Contract Changes)

Changes that add or modify **formal `suites/` tasks, shared `schemas/`, evaluator/outcome semantics, public/private isolation boundaries, core `runner` contracts, `treatments/`, `environments/`, experiment protocols, or official `results/records/`** require spec-driven alignment via [OpenSpec](./openspec/) (`openspec/changes/` for active proposals, `openspec/specs/` for approved cross-change capabilities):

1. **GitHub Issue** — Open or link a single-scope issue stating the problem, boundaries, acceptance criteria, and verification plan (use the [task proposal](https://github.com/lorelum/lorelum-benchmark/issues/new?template=benchmark_task.yml) or [feature request](https://github.com/lorelum/lorelum-benchmark/issues/new?template=feature_request.yml) template).
2. **OpenSpec Alignment** — Create and strictly validate `openspec/changes/<change-name>/` (`bun run validate:openspec`). When key boundaries or trade-offs are undecided, align on scope, expected outcomes, verification, and non-goals before coding.
3. **Single Focused PR** — Keep OpenSpec artifacts, implementation, tests, and verification in one focused PR on the same branch (no mandatory empty-shell initial PR; mark the PR as **Draft** first if you want early design feedback).
4. **Independent Review** — Before merging a contract PR, complete one thorough independent read-only review covering both benchmark validity/isolation and code quality as described in [`docs/PR_REVIEW.md`](./docs/PR_REVIEW.md).

Read [`docs/CHANGE_WORKFLOW.md`](./docs/CHANGE_WORKFLOW.md) and [`AGENTS.md`](./AGENTS.md) before starting a Lane 2 change.

## Contributing a Coding Task

Two main task formats are active in this repository:

### Option A: Autonomous Pack v2 Task (`incubator/autonomous-pack/`)

Recommended if you want to test whether an AI agent benefits from Lorelum Knowledge Packs on realistic Node.js, Python, or other containerized coding tasks.

1. Review the quick walkthrough in [`docs/EVALUATE_YOUR_PACK.md`](./docs/EVALUATE_YOUR_PACK.md) and the full operational/verifier spec in [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md), alongside reference tasks [`config-migration-v2`](./incubator/autonomous-pack/config-migration-v2/) or [`csv-import-v3`](./incubator/autonomous-pack/csv-import-v3/).
2. Create `incubator/autonomous-pack/<task-id>/` with:
   - `public/task.md` and `public/starter/` — everything the agent sees (real-world task description, no hints about hidden tests or specific Practice titles).
   - `private/candidate.yaml` — conforms to [`schemas/coding-task-v1.schema.json`](./schemas/coding-task-v1.schema.json).
   - `private/evaluator/contract.json` + driver — conforms to [`schemas/coding-verifier-v1.schema.json`](./schemas/coding-verifier-v1.schema.json) and communicates via JSON Lines across isolated containers.
   - `private/calibration/expectations.json` — conforms to [`schemas/coding-calibration-v1.schema.json`](./schemas/coding-calibration-v1.schema.json) with at least a sound solution and intentional functional defect mutations.
3. Validate offline (pass an absolute path; on Windows PowerShell use forward slashes, e.g. `E:/.../incubator/autonomous-pack/<task-id>`):
   ```sh
   bun --no-env-file run bench task inspect "$PWD/incubator/autonomous-pack/<task-id>"
   bun run validate
   ```
   When your environment image is built, run `bun --no-env-file run bench task calibrate ...` to verify reference and defect expectations offline.

### Option B: Formal Suite Task Revision (`suites/<suite>/tasks/`)

Used for versioned suite tracks such as `suites/realistic-react-skill-comparison/`.

1. Create `suites/<suite>/tasks/<task-slug>/v<version>/`.
2. Place `task.yaml`, `task.md`, and `starter/` under `public/`.
3. Place `evaluator/` and `oracle.yaml` under `private/`.
4. Register the revision in `suites/<suite>/suite.yaml`.
5. Generate `private/snapshot.json` with `bun run snapshot`, then run `bun run validate` and `bun run evaluate -- <suite> <task-slug>/v<version>`.
6. Only add run records after the task revision is frozen and authorized.

For exploratory work before promotion to `suites/`, commit durable candidates under `incubator/`. Disposable one-off probes belong in the gitignored `scratch/` directory and must never be cited as benchmark evidence.

## Freeze, Revision, and Retirement Rules

- **Never modify a frozen revision in place.** Once a task revision has recorded results, its prompt, starter, evaluator, oracle mapping, environment, and pinned evaluator helper version are immutable.
- **Create `v<N+1>` for fixes.** Add a new version directory and register it in the suite manifest instead of editing `v<N>`.
- **Retire in place once recorded.** Retired revisions that have committed run records in `results/records/` are removed from `default_active_task_set` in `suite.yaml` while keeping their committed source and snapshot at the original path so historical runs remain replayable. Unrecorded retired pilot revisions (0 records) may be pruned after review with synchronized manifest updates.
- **Version shared evaluator helpers.** Never rewrite a helper version under `src/benchmark/` used by a frozen task; create a new version directory instead.

See [`docs/TASK_LIFECYCLE.md`](./docs/TASK_LIFECYCLE.md) for the full lifecycle (`candidate -> pilot -> frozen -> official -> published -> retired`).

## Results, Artifacts, and Secrets

- **Official records** belong in `results/records/` (one small, non-sensitive JSON file per `run_id`) backed by an immutable `schemas/run-manifest.schema.json` manifest.
- **Never commit** `node_modules/`, `.env`, `.run-workspaces/`, `artifacts/`, `scratch/`, logs, traces, generated diffs, private Pack snapshots, or unredacted handoff bundles.
- **Never run unauthorized external LLM calls** or present pilot runs as official benchmark conclusions.

## Pull Request Expectations

- Keep each PR focused on a single declared scope.
- Fill out [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md), including the exact verification commands and actual results (never summarize as "tested locally").
- For collaborator-facing issues, PR titles/bodies, and review discussions, Chinese is the default convention in this repository unless English is requested; technical terms, file paths, commands, and identifiers remain verbatim.
- After creating or editing an issue or PR on GitHub, re-read the saved Markdown to ensure headings, lists, and code blocks rendered cleanly.

## AI-Assisted Contributions

AI-assisted PRs are welcome and held to the same verification and review bar as human-written contributions:

- Disclose AI assistance and summarize how review findings were handled in the PR template.
- Ensure every claimed command and test was actually executed on the final commit.
- Respect all repository gates in [`AGENTS.md`](./AGENTS.md).

## Security

Do not report security or isolation vulnerabilities in public issues or PRs. Follow [`SECURITY.md`](./SECURITY.md) for private disclosure.
