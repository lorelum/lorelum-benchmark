<p align="center">
  <h1 align="center">Lorelum Benchmark</h1>
  <p align="center">Reproducible evaluation harness, tasks, and contracts for measuring how engineering knowledge improves AI coding agents.</p>
  <p align="center">
    <a href="./LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue"></a>
    <a href="https://github.com/lorelum/lorelum-benchmark/actions/workflows/validate.yml"><img alt="Validate CI" src="https://github.com/lorelum/lorelum-benchmark/actions/workflows/validate.yml/badge.svg"></a>
    <a href="./CONTRIBUTING.md"><img alt="Contributions welcome" src="https://img.shields.io/badge/contributions-welcome-brightgreen"></a>
  </p>
  <p align="center">
    <a href="#how-an-evaluation-works">How It Works</a> ·
    <a href="#quickstart">Quickstart</a> ·
    <a href="#benchmark-tracks">Tracks</a> ·
    <a href="./docs/README.md">Maintainer Docs</a> ·
    <a href="./CONTRIBUTING.md">Contributing</a> ·
    <a href="./README.zh-CN.md">简体中文</a>
  </p>
</p>

---

> **Status: active development / pilot stage.**
> All schema validation, snapshot checks, contract tests, and offline calibrations run locally without external LLM API keys. No official benchmark results have been published in [`results/records/`](./results/records/) yet; pilot runs are diagnostic only.

## What is Lorelum Benchmark?

[Lorelum](https://github.com/lorelum/lorelum) is a local engineering knowledge layer for AI coding agents that packages reusable guidance as **Practices** inside versioned **Knowledge Packs**.

**Lorelum Benchmark** answers a concrete empirical question: *when an AI coding agent solves realistic software engineering tasks, does giving it access to Lorelum Knowledge Packs, Practices, or Skills actually improve correctness and code quality—and can we verify that reproducibly?*

This repository provides:

- **Isolated coding tasks** with strict separation between agent-visible inputs (`public/`) and private evaluators, oracles, and calibration mutations (`private/`).
- **Reproducible execution runners** — the containerized Autonomous Pack v2 CLI (`bun run bench`) and the formal `pi/v2` runner (built on `@earendil-works/pi-coding-agent`) — with pinned runtimes, snapshots, and egress controls.
- **Machine-readable contracts** (`schemas/` and [`openspec/specs/`](./openspec/specs/), our spec-driven contract store) that separate execution health, functional correctness (`semantic`), and soft engineering quality (`quality`).

## How an Evaluation Works

In a paired Autonomous Pack comparison, both conditions receive the exact same task, prompt, tools, and budget inside isolated containers; the only difference is whether a frozen Knowledge Pack is installed. Verification runs afterward in a separate network-isolated container:

```mermaid
flowchart LR
  Pub["public/: task.md + starter/"] --> CondA["Control: empty-store (no Pack)"]
  Pub --> CondB["Treatment: pack-installed (frozen Pack)"]
  CondA --> Verifier["private/evaluator/ (no-network verifier)"]
  CondB --> Verifier
  Verifier --> Health["Execution health (evaluated / failed / indeterminate)"]
  Verifier --> Semantic["Semantic gate (pass / fail / not-run)"]
  Verifier --> Quality["Quality (not-run by default in bench v2)"]
```

> **Note on `JudgeAgent`:** `src/benchmark/judge/` provides an optional repository-level soft-quality sidecar (currently used in the Practice injection / quality signal track). `bun run bench` v2 runs functional verification only and records `quality: not-run` by default.

### Core Design Principles

1. **Strict public / private isolation** — Agents only see `public/task.md`, `public/starter/`, and their declared experimental condition (`treatment`). Private evaluators, reference solutions, calibration defects, and rubrics never enter the agent workspace or model prompt.
2. **Functional correctness separated from quality signals** — Task completion is decided solely by functional behavior checks (`semantic: pass | fail | not-run`). Execution health (`evaluated`, `execution-failed`, `indeterminate`) and soft quality signals (deterministic probes or an optional `JudgeAgent` sidecar report stored alongside the run) are reported independently—no hidden weighted scores.
3. **Immutable revisions and full provenance** — Once a task revision has recorded results, it is frozen forever. Updates create a new `v<N+1>` revision while retired versions stay in the repository for replay.
4. **No forced retrieval in Pack comparisons** — In Autonomous Pack benchmarks, both paired conditions (`empty-store` and `pack-installed`) share identical prompts, tools, and budgets; the agent decides independently whether to query Lorelum.

## What a Task Looks Like

Tasks are self-contained engineering problems (such as a dependency-free CLI migration or a multi-file Next.js App Router feature), not single-function puzzles. For example, [`incubator/autonomous-pack/config-migration-v2/`](./incubator/autonomous-pack/config-migration-v2/) asks the agent to implement a version-2 JSON Lines config migrator (read the actual prompt in [`public/task.md`](./incubator/autonomous-pack/config-migration-v2/public/task.md)):

```text
incubator/autonomous-pack/config-migration-v2/
├── public/                        # Everything the agent sees
│   ├── task.md                    # Product/CLI requirements (no hints about private tests)
│   └── starter/src/               # Starting Node.js codebase
└── private/                       # Never enters the agent workspace or prompt
    ├── candidate.yaml             # Task contract & runtime binding
    ├── snapshot.json              # Canonical tree hash
    ├── evaluator/
    │   ├── contract.json          # Isolated container verifier commands & timeout
    │   └── driver.mjs             # JSON Lines functional verifier
    └── calibration/               # Reference solutions & intentional defects for offline checks
        ├── expectations.json
        ├── valid-clone/  valid-spread/
        └── defect-legacy/  defect-precedence/
```

For multi-file React / Next.js tasks, browse [`suites/realistic-react-skill-comparison/`](./suites/realistic-react-skill-comparison/).

## Benchmark Tracks

| Track | Status | Question it studies | Location | Key guide |
| --- | --- | --- | --- | --- |
| **Autonomous Pack (`v2`, `bench`)** | **Active primary focus** | Does an installed Knowledge Pack help when the agent autonomously decides whether to query `lore`? Paired `empty-store` vs `pack-installed` runs across Node.js / Python tasks. | [`incubator/autonomous-pack/`](./incubator/autonomous-pack/)<br>[`src/benchmark/autonomous-pack/`](./src/benchmark/autonomous-pack/) | [Quick Guide (EN)](./docs/EVALUATE_YOUR_PACK.md)<br>[Full Handbook (ZH)](./docs/AUTONOMOUS_PACK_BENCHMARK.md) |
| **Realistic React Skill Comparison** | Maintained pilot | Does a pinned Vercel React Skill (labeled `G1` in protocol docs) improve outcomes over baseline (`G0`) on multi-file Next.js App Router tasks? Currently 3 active pilot revisions (`workspace-dashboard-rsc-v2`, `team-directory-rsc-payload-v3`, `workspace-invitation-reconciliation-v2`). | [`suites/realistic-react-skill-comparison/`](./suites/realistic-react-skill-comparison/) | [Benchmark Protocol](./docs/BENCHMARK_PROTOCOL.md)<br>[Pi Runner](./docs/PI_RUNNER.md) |
| **Practice Injection & Quality Signals** | Diagnostic / research | How do targeted Practices (`practice-card`, `project-convention/v1`, or Pack-sourced retrieval treatments) affect engineering quality measured via calibrated probes and optional `JudgeAgent` sidecar reports? | [`incubator/practice-injection/`](./incubator/practice-injection/)<br>[`src/benchmark/judge/`](./src/benchmark/judge/) | [Practice Benchmark Guide](./docs/PRACTICE_BENCHMARK_GUIDE.md) |
| **Legacy React Skill Comparison** | Retired (replay only) | Earlier single-area React fixtures, kept in place for historical replay. | [`suites/react-skill-comparison/`](./suites/react-skill-comparison/) | [Task Lifecycle](./docs/TASK_LIFECYCLE.md) |

## Quickstart

### Prerequisites

Pinned runtimes enforced by `bun run check:runtime` and CI:

- **Bun `1.4.4`** ([bun.sh](https://bun.sh))
- **Node.js `26.13.0`** ([nodejs.org](https://nodejs.org))
- **Docker** (only needed for containerized Autonomous Pack calibration/runs or formal Pi sandboxes)

### 1. Clone, install, and run offline validation

No API keys or `.env` file are required for offline checks.

```sh
git clone https://github.com/lorelum/lorelum-benchmark.git
cd lorelum-benchmark
bun install --frozen-lockfile

# Verify pinned runtime versions, schemas, snapshots, and core contracts
bun run check:runtime
bun run validate
bun run test:contracts:core
```

> **Different local Node.js version?** If you are on another Node version (for example Node 22) and only checking docs or offline contracts, run `bun run check:runtime -- --manifest-only` instead of the full host runtime check; `validate` and `test:contracts:core` run directly on Bun.

### 2. Inspect an Autonomous Pack v2 task (offline)

Pass the absolute path to a task directory:

```sh
# macOS / Linux / Git Bash
bun --no-env-file run bench task inspect "$PWD/incubator/autonomous-pack/config-migration-v2"

# Windows PowerShell (use forward slashes for absolute paths)
bun --no-env-file run bench task inspect "$((Get-Location).Path -replace '\\','/')/incubator/autonomous-pack/config-migration-v2"
```

### 3. Additional verification commands

| Command | What it checks |
| --- | --- |
| `bun run tooling:install` | Installs decoupled dev tooling (`@types/bun`, `oxlint`, `oxfmt`) under `tooling/` without modifying root `bun.lock`. |
| `bun run typecheck` / `bun run lint` / `bun run fmt:check` | Runs strict TypeScript checking, `oxlint`, and `oxfmt` checks on active harness paths (`scripts/`, `src/benchmark/autonomous-pack/`), excluding frozen fixtures. |
| `bun run test:contracts` | Runs both core contracts (`test:contracts:core`) and runner contract suites (`test:contracts:runner`). |
| `bun run test:realistic-repo` | Offline calibration of the `realistic-react-skill-comparison` Next.js App Router tasks (requires Playwright Chromium). |
| `bun run validate:openspec` | Strict validation of all OpenSpec specs (`openspec/specs/`) and active change proposals (`openspec/changes/`). |
| `bun run evaluate -- <suite> <task-slug>/v<version>` | Runs the private evaluator for a specific suite task revision. |

> **Real LLM runs require explicit authorization and isolated setup.**
> Do not invoke external model APIs just from reading quickstart examples. For containerized Autonomous Pack pilots, see [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md); for formal Pi baseline vs Skill (`G0`/`G1`) runs, see [`docs/FORMAL_SMOKE.md`](./docs/FORMAL_SMOKE.md) and [`docs/FORMAL_SANDBOX.md`](./docs/FORMAL_SANDBOX.md).

## Repository Layout

```text
suites/          Frozen & pilot formal benchmark suites (public/ + private/ per revision)
incubator/       Candidate tasks under development (autonomous-pack/, practice-injection/, ...)
src/benchmark/   Validators, snapshot tools, evaluators, JudgeAgent, outcome contracts, and runners
schemas/         Machine-readable JSON Schemas for tasks, plans, verifiers, and run records
treatments/      Versioned experimental conditions (baseline, pinned skills, Practice treatments)
environments/    Versioned runtime, lockfile, and container/sandbox manifests
openspec/        Spec-driven contracts: approved capabilities (specs/) and change proposals (changes/)
docs/            Maintainer guides, protocols, and reading map (start at docs/README.md)
tooling/         Isolated dev-only static analysis manifest (@types/bun, oxlint, oxfmt)
results/records/ Immutable committed official run records (empty until official runs are approved)
```

For full directory ownership and isolation rules, see [`docs/WORKSPACE_LAYOUT.md`](./docs/WORKSPACE_LAYOUT.md).

## Documentation Map

> **Language note:** While `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, and GitHub templates are in English, detailed maintainer handbooks under `docs/` and `AGENTS.md` are currently maintained primarily in Chinese.

- **New contributors**: Start with [`CONTRIBUTING.md`](./CONTRIBUTING.md) (and [`AGENTS.md`](./AGENTS.md) if working with an AI coding assistant).
- **Maintainer index**: [`docs/README.md`](./docs/README.md) maps every protocol, runner, lifecycle, and workflow guide to its exact scope.
- **Evaluate your own Pack (EN)**: [`docs/EVALUATE_YOUR_PACK.md`](./docs/EVALUATE_YOUR_PACK.md) — 4-step quick guide to Autonomous Pack v2 (`bun run bench`).
- **Autonomous Pack v2 full handbook (ZH)**: [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md) — exact Docker image builds, index preparation, paired runs, and handoff bundles.
- **Task lifecycle & protocol**: [`docs/TASK_LIFECYCLE.md`](./docs/TASK_LIFECYCLE.md) and [`docs/BENCHMARK_PROTOCOL.md`](./docs/BENCHMARK_PROTOCOL.md).

## Lorelum Ecosystem

- [`lorelum/lorelum`](https://github.com/lorelum/lorelum) — Core local knowledge retrieval CLI (`lore`) and agent integrations ([docs](https://lorelum.com/en/docs)).
- [`lorelum/lorelum-packs`](https://github.com/lorelum/lorelum-packs) — Official Knowledge Packs (CC-BY-4.0).
- [`lorelum/lorelum-judge`](https://github.com/lorelum/lorelum-judge) — Independent evaluation agent for software engineering quality.

## Community & License

- **Contributing**: See [`CONTRIBUTING.md`](./CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md).
- **Questions & Discussions**: [Lorelum Discussions](https://github.com/lorelum/lorelum/discussions).
- **Security**: Report vulnerabilities privately via [`SECURITY.md`](./SECURITY.md).
- **License**: [Apache License 2.0](./LICENSE).
