<p align="center">
  <h1 align="center">Lorelum Benchmark</h1>
  <p align="center">Reproducible evaluation harness, tasks, and contracts for measuring how engineering knowledge improves AI coding agents.</p>
  <p align="center">
    <a href="./LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue"></a>
    <a href="https://github.com/lorelum/lorelum-benchmark/actions/workflows/validate.yml"><img alt="Validate CI" src="https://github.com/lorelum/lorelum-benchmark/actions/workflows/validate.yml/badge.svg"></a>
    <a href="./CONTRIBUTING.md"><img alt="Contributions welcome" src="https://img.shields.io/badge/contributions-welcome-brightgreen"></a>
  </p>
  <p align="center">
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
- **Reproducible execution runners** (containerized Autonomous Pack v2 CLI `bench`, and Pi v2 formal runner) with pinned runtimes, snapshots, and egress controls.
- **Machine-readable contracts** (`schemas/`, `openspec/specs/`) that separate execution health, functional correctness (`semantic`), and soft engineering quality (`quality`).

## Core Design Principles

1. **Strict public / private isolation** — Agents only see `public/task.md`, `public/starter/`, and their declared experimental condition (`treatment`). Private evaluators, reference solutions, calibration defects, and rubrics never enter the agent workspace or model prompt.
2. **Functional correctness separated from quality signals** — Task completion is decided solely by functional behavior checks (`semantic: pass | fail | not-run`). Execution health (`evaluated`, `execution-failed`, `indeterminate`) and soft quality signals (probes or optional `JudgeAgent` sidecars) are reported independently—no hidden weighted scores.
3. **Immutable revisions and full provenance** — Once a task revision has recorded results, it is frozen forever. Updates create a new `v<N+1>` revision while retired versions stay in the repository for replay.
4. **No forced retrieval in Pack comparisons** — In Autonomous Pack benchmarks, both paired conditions (`empty-store` and `pack-installed`) share identical prompts, tools, and budgets; the agent decides independently whether to query Lorelum.

## Benchmark Tracks

| Track | Question it studies | Location | Key guide |
| --- | --- | --- | --- |
| **Autonomous Pack (`v2`, `bench`)** | Does an installed Knowledge Pack help when the agent autonomously decides whether to query `lore`? Paired `empty-store` vs `pack-installed` runs across Node.js / Python tasks. | [`incubator/autonomous-pack/`](./incubator/autonomous-pack/)<br>[`src/benchmark/autonomous-pack/`](./src/benchmark/autonomous-pack/) | [Autonomous Pack Guide](./docs/AUTONOMOUS_PACK_BENCHMARK.md) |
| **Realistic React Skill Comparison** | Does a pinned React Skill (`G1`) improve outcomes over baseline (`G0`) on multi-file Next.js App Router tasks? Currently 3 active pilot revisions (`workspace-dashboard-rsc-v2`, `team-directory-rsc-payload-v3`, `workspace-invitation-reconciliation-v2`). | [`suites/realistic-react-skill-comparison/`](./suites/realistic-react-skill-comparison/) | [Benchmark Protocol](./docs/BENCHMARK_PROTOCOL.md)<br>[Pi Runner](./docs/PI_RUNNER.md) |
| **Practice Injection & Quality Signals** | How do targeted Practices (`practice-card`, `project-convention/v1`, or Pack-sourced retrieval treatments) affect engineering quality measured via calibrated probes and optional `JudgeAgent` sidecars? | [`incubator/practice-injection/`](./incubator/practice-injection/)<br>[`src/benchmark/judge/`](./src/benchmark/judge/) | [Practice Benchmark Guide](./docs/PRACTICE_BENCHMARK_GUIDE.md) |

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

### 2. Inspect an Autonomous Pack v2 task (offline)

```sh
# Inspect a task contract, public/private layout, and verifier declaration
bun --no-env-file run bench task inspect "$PWD/incubator/autonomous-pack/config-migration-v2"
```

### 3. Additional verification commands

| Command | What it checks |
| --- | --- |
| `bun run test:contracts` | Runs both core contracts (`test:contracts:core`) and runner contract suites (`test:contracts:runner`). |
| `bun run test:realistic-repo` | Offline calibration of the `realistic-react-skill-comparison` Next.js App Router tasks (requires Playwright Chromium). |
| `bun run validate:openspec` | Strict validation of all OpenSpec specs and active changes. |
| `bun run evaluate -- <suite> <task-slug>/v<version>` | Runs the private evaluator for a specific suite task revision. |

> **Real LLM runs require explicit authorization and isolated setup.**
> Do not invoke external model APIs just from reading quickstart examples. For containerized Autonomous Pack pilots, see [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md); for formal Pi G0/G1 runs, see [`docs/FORMAL_SMOKE.md`](./docs/FORMAL_SMOKE.md) and [`docs/FORMAL_SANDBOX.md`](./docs/FORMAL_SANDBOX.md).

## Repository Layout

```text
suites/          Frozen & pilot formal benchmark suites (public/ + private/ per revision)
incubator/       Candidate tasks under development (autonomous-pack/, practice-injection/, ...)
src/benchmark/   Validators, snapshot tools, evaluators, JudgeAgent, outcome contracts, and runners
schemas/         Machine-readable JSON Schemas for tasks, plans, verifiers, and run records
treatments/      Versioned experimental conditions (baseline, pinned skills, Practice treatments)
environments/    Versioned runtime, lockfile, and container/sandbox manifests
openspec/        Approved stable capability specs (specs/) and active change proposals (changes/)
docs/            Maintainer guides, protocols, and reading map (start at docs/README.md)
results/records/ Immutable committed official run records (empty until official runs are approved)
```

For full directory ownership and isolation rules, see [`docs/WORKSPACE_LAYOUT.md`](./docs/WORKSPACE_LAYOUT.md).

## Documentation Map

- **New contributors**: Start with [`CONTRIBUTING.md`](./CONTRIBUTING.md) (and [`AGENTS.md`](./AGENTS.md) if working with an AI coding assistant).
- **Maintainer index**: [`docs/README.md`](./docs/README.md) maps every protocol, runner, lifecycle, and workflow guide to its exact scope.
- **Autonomous Pack v2**: [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md) — task authoring, Docker image builds, index preparation, paired runs, and handoff bundles.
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
