# Evaluate Your Knowledge Pack (Quick Guide)

> **Scope:** Concise English walkthrough of the **Autonomous Pack v2 (`bun run bench`)** workflow for Pack authors and benchmark contributors.
> For exact Docker build commands, index-preparation flags, schema fields, and security/isolation constraints, [`AUTONOMOUS_PACK_BENCHMARK.md`](./AUTONOMOUS_PACK_BENCHMARK.md) remains the canonical operational reference.

## What `bench` Measures

The Autonomous Pack v2 runner runs each coding task in paired isolated containers under two conditions:

- **`empty-store` (control)** — Same prompt, tools, runtime, and turn/time budget, with an empty Lorelum Store.
- **`pack-installed` (treatment)** — Identical setup, with a frozen snapshot of your Knowledge Pack and its prebuilt semantic index installed.

Neither condition pre-selects queries, injects Practices directly, or forces the agent to call `lore`. Whether the agent decides to query Lorelum—and whether doing so improves functional pass rate or code quality—is part of the observation.

> **Important:** Pilot runs are diagnostic evidence; they do not produce committed official records in `results/records/` and should not be cited as formal benchmark conclusions. Real LLM calls require explicit authorization.

## 4-Step Workflow

### 1. Pick or Author Tasks (`incubator/autonomous-pack/`)

Start from real engineering work rather than rewriting a single Practice rule into a trivia test. Reference examples already in this repo:

- Node.js CLI: [`incubator/autonomous-pack/config-migration-v2/`](../incubator/autonomous-pack/config-migration-v2/)
- Python CLI: [`incubator/autonomous-pack/csv-import-v3/`](../incubator/autonomous-pack/csv-import-v3/)

Every task keeps agent-visible inputs strictly separate from verification material:

- `public/task.md` & `public/starter/` — The only task files visible to the coding agent.
- `private/candidate.yaml` — Task metadata and runtime declaration ([`coding-task-v1.schema.json`](../schemas/coding-task-v1.schema.json)).
- `private/evaluator/contract.json` + driver — Network-isolated JSON Lines functional verifier ([`coding-verifier-v1.schema.json`](../schemas/coding-verifier-v1.schema.json)).
- `private/calibration/expectations.json` — Sound reference implementations and intentional functional defect mutations ([`coding-calibration-v1.schema.json`](../schemas/coding-calibration-v1.schema.json)).

Inspect a task contract offline (no Docker or API keys needed):

```sh
# macOS / Linux / Git Bash
bun --no-env-file run bench task inspect "$PWD/incubator/autonomous-pack/config-migration-v2"
```

### 2. Build Images & Prepare Frozen Pack Indexes

Before running calibrations or pilots:

1. Build the base agent container (`Dockerfile.autonomous-pack`, plus `Dockerfile.autonomous-pack-python` for Python tasks) and egress model proxy (`Dockerfile.autonomous-pack-proxy`), and record their immutable `sha256:...` image IDs.
2. Snapshot your Pack directory with `snapshotPack(...)` so its exact tree digest (`autonomous-pack-tree/v1`) is frozen even if the source repo has uncommitted edits.
3. Build and verify the two offline Lorelum Store archives (`empty-store` and `pack-installed`) against the pinned embedding model (`model.gguf`).
4. Optionally run offline task calibration against your environment image:
   ```sh
   bun --no-env-file run bench task calibrate /abs/path/to/task "$IMAGE_ID" /abs/path/to/new-calibration-out
   ```

Exact commands and pinned digests live in [`AUTONOMOUS_PACK_BENCHMARK.md`](./AUTONOMOUS_PACK_BENCHMARK.md).

### 3. Prepare, Run, and Report a Paired Pilot

Create a local JSON plan referencing your tasks, Pack snapshot, immutable image IDs, model parameters, shared public system prompt, and both index archives (never put API keys in JSON or Git; provide `LORELUM_PI_BASE_URL` and `LORELUM_PI_API_KEY` via process environment variables only for authorized runs):

```sh
bun --no-env-file run bench prepare /abs/path/to/config.json /abs/path/to/new-prepared-dir
bun --no-env-file run bench run /abs/path/to/new-prepared-dir/pilot.json
bun --no-env-file run bench report /abs/path/to/new-prepared-dir/output
```

Need to hand off an exact reproducible pilot to a collaborator? Use `bench bundle export`, `bench bundle verify`, and `bench bundle run` (keep `--include-private` bundles private; never commit them or publish them as public reports).

### 4. Interpret `summary.json` Honestly

- **Keep planned denominators intact** — Failed, timed-out, or `indeterminate` runs stay in the denominator and are never silently dropped or counted as functional failures.
- **Separate semantic pass from quality and retrieval** — Functional correctness (`semantic`) is decided solely by the private verifier; quality evaluation is off by default (and is not reported as `0` when skipped).
- **Respect retrieval limits** — Because an agent can run shell commands outside the dedicated tool wrapper, retrieval coverage is marked `indeterminate` when shell access could bypass ordinary trace hooks; do not infer "never queried" from an incomplete trace.
- **Avoid single-task overclaiming** — Use multiple tasks and repetitions before drawing conclusions about a Pack.

## Next Reading

- Full operational & Docker handbook (Chinese): [`AUTONOMOUS_PACK_BENCHMARK.md`](./AUTONOMOUS_PACK_BENCHMARK.md)
- Outcome contract (health / semantic / quality): [`BENCHMARK_PROTOCOL.md`](./BENCHMARK_PROTOCOL.md)
- Contributing rules & OpenSpec workflow: [`../CONTRIBUTING.md`](../CONTRIBUTING.md)
