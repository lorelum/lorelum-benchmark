# Design: Prune Zero-Record Retired Tasks

- **Issue**: #257
- **Change ID**: `prune-zero-record-retired-tasks`

## Scope & Safety Invariants

1. **Zero-record prerequisite**: Verified `results/records/` contains only `.gitkeep` and `README.md` (0 committed run records).
2. **Active tasks preserved verbatim**: `workspace-dashboard-rsc/v2`, `team-directory-rsc-payload/v3`, and `workspace-invitation-reconciliation/v2` remain byte-for-byte untouched along with their `private/snapshot.json`.
3. **Manifest consistency**: `suites/realistic-react-skill-comparison/suite.yaml` (v1.0.2) and `manifests/coverage.yaml` list only the 3 active pilot tasks and their 8 covered React rules; `suites/react-skill-comparison/` stays intact because `judge.test.ts` and `provider.test.ts` reference its `public/task.md` path.
4. **Lifecycle rule clarification**: Align `docs/TASK_LIFECYCLE.md`, `CONTRIBUTING.md`, and `docs/WORKSPACE_LAYOUT.md` with `docs/BENCHMARK_PROTOCOL.md` — recorded retired revisions are permanent in-place fixtures, whereas unrecorded superseded pilot revisions may be pruned cleanly via PR.

## Why `unrecorded-retirement-pruning` Belongs in Stable Specs

Distinguishing permanent retention of **recorded** retired revisions from explicit pruning of **zero-record** superseded pilot revisions applies across all future suites and task revisions, preventing indefinite boilerplate accumulation before official runs are recorded while preserving full auditability once results exist.
