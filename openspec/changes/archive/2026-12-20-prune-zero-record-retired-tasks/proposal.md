# Change Proposal: Prune Zero-Record Retired Tasks in `realistic-react-skill-comparison`

- **Issue**: #257
- **Change ID**: `prune-zero-record-retired-tasks`

## Why

`suites/realistic-react-skill-comparison/` currently holds 13 `retired` task revisions (`report-insights-conditional-loading/v1..v8`, `workspace-profile-lru-cache/v1`, `workspace-dashboard-rsc/v1`, `team-directory-rsc-payload/v1..v2`, `workspace-invitation-reconciliation/v1`), each carrying a full copy of Next.js starter boilerplate (~350 files, >8,000 lines).

None of these 13 revisions have any committed run records in `results/records/` (0 records total), and no active test or code references them. Keeping unrecorded superseded pilot revisions bloats clone size and obscures the 3 active pilot tasks without protecting any published evidence.

## What Changes

1. Remove the 13 zero-record `retired` task directories under `suites/realistic-react-skill-comparison/tasks/` and remove their entries from `suite.yaml` (bumping suite version to `1.0.2`) and `manifests/coverage.yaml`.
2. Clarify the retention boundary across `docs/TASK_LIFECYCLE.md`, `CONTRIBUTING.md`, and `docs/WORKSPACE_LAYOUT.md`: retired revisions **with committed run records** MUST remain permanently at their original path for replay; retired pilot/candidate revisions **with zero committed run records** MAY be pruned once superseded (remaining recoverable in Git history).
3. Remove the obsolete feasibility draft `docs/SLIMMING_PLAN.md` and its `docs/README.md` index entry.

## Non-Goals

- Do not modify any of the 3 active pilot tasks (`workspace-dashboard-rsc-v2`, `team-directory-rsc-payload-v3`, `workspace-invitation-reconciliation-v2`) or their `private/snapshot.json`.
- Do not modify `suites/react-skill-comparison/` (referenced by `judge.test.ts` and `provider.test.ts`).
- Do not relax immutability or in-place retention for revisions that have committed run records.
