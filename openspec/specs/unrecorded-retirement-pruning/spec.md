# unrecorded-retirement-pruning Specification

## Purpose
Define when retired task revisions must remain permanently immutable in place (recorded revisions referenced in `results/records/`) versus when zero-record retired pilot revisions may be pruned from the working tree with synchronized suite manifests.

## Requirements
### Requirement: Recorded retired revisions remain permanently in place

Any task revision referenced by a committed record under `results/records/` MUST remain immutable at its original `suites/<suite>/tasks/<slug>/v<version>/` path with its valid `private/snapshot.json` even after retirement.

#### Scenario: Retiring a task revision with committed run records
- **WHEN** a task revision that already has committed records in `results/records/` is retired
- **THEN** it is removed from `default_active_task_set` and marked `retired` in `suite.yaml`, while its committed source and snapshot remain intact at the original path for explicit replay

### Requirement: Unrecorded retired pilot revisions may be pruned with manifest synchronization

A retired pilot or candidate revision that has zero committed records in `results/records/` and is not referenced by active tests or experiments MAY be deleted from the working tree in a reviewed PR, and the PR MUST synchronously update `suite.yaml` and `manifests/coverage.yaml` while preserving all remaining active task snapshots intact.

#### Scenario: Pruning zero-record retired pilot revisions
- **WHEN** unrecorded retired pilot revisions are removed from a suite
- **THEN** `suite.yaml` and `manifests/coverage.yaml` remove all references to the pruned revisions, remaining active task snapshots pass `bun run validate`, and Git history preserves historical traceability

