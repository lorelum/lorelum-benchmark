## Summary

<!-- Explain the problem, why this change is needed, and the observable outcome. Do not just paste a file list or commit log. -->

## Related Issue and OpenSpec

<!--
- Benchmark contract changes (formal `suites/` tasks, shared `schemas/`, evaluator/outcome semantics, public/private isolation boundaries, core `runner` contracts, `treatments/`, `environments/`, protocol, or official `results/records/`) MUST link a GitHub Issue and a validated `openspec/changes/<change-name>/`.
- Non-contract docs, community infrastructure, CI/tooling, bug fixes, or non-frozen exploratory / `incubator/` work preserving shared contracts may open a direct focused PR (see `docs/CHANGE_WORKFLOW.md`).
-->

- Issue: <!-- e.g. Closes #123 / Refs #123 / N/A (direct PR exception: docs-only) -->
- OpenSpec change: <!-- e.g. `openspec/changes/<name>/` / N/A -->

## Change Scope

- [ ] Benchmark contract change (formal `suites/` task / shared schema / evaluator or outcome semantics / core runner / treatment / environment / protocol / official record)
- [ ] Non-frozen exploratory or `incubator/` candidate (preserves shared contracts)
- [ ] Bug fix (non-contract)
- [ ] Documentation / community infrastructure
- [ ] CI / tooling / chore

## What Changed

<!-- Summarize key before/after changes, non-obvious decisions, and explicit non-goals. -->

## Verification and Results

<!-- List the exact commands run, environment (OS / Bun / Node), and actual results. Explicitly note any checks not run and why. -->

```sh
# Example:
# bun run check:runtime
# bun run validate
# bun run test:contracts:core
# bun run validate:openspec
```

## Checklist

- [ ] No `private/` evaluator, oracle, or scoring material leaks into `public/` workspaces, model inputs, or traces
- [ ] No frozen task revisions or committed official records were modified in place
- [ ] No API keys, tokens, `.env` files, `node_modules/`, run workspaces, logs, or unintended local artifacts are included
- [ ] Affected README / maintainer documentation is updated, or no doc update is needed
- [ ] For contract changes: OpenSpec strict validation passed and an independent read-only review (`docs/PR_REVIEW.md`) is completed or scheduled before merge
- [ ] Re-read the saved GitHub PR title and body after creating/editing to verify Markdown formatting

## AI Assistance and Review

- [ ] This PR used AI assistance (describe scope/tools below)
- [ ] If AI-assisted: material findings from code review are resolved or documented below

<!-- Optional: harness/model and review summary. Leave unchecked for human-only PRs. -->
