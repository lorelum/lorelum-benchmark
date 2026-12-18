## Summary

<!-- Explain the problem, why this change is needed, and the observable outcome. Do not just paste a file list or commit log. -->

## Related Issue and OpenSpec

<!--
- Benchmark contract changes (suites, tasks, schemas, evaluators, runners, treatments, environments, protocol, or records) MUST link a GitHub Issue and a validated `openspec/changes/<change-name>/`.
- Non-contract docs, community infrastructure, or workflow/tooling fixes may use the direct PR exception (see `docs/CHANGE_WORKFLOW.md`): state the scope and why no contract semantics change.
-->

- Issue: <!-- e.g. Closes #123 / Refs #123 / N/A (direct PR exception: docs-only) -->
- OpenSpec change: <!-- e.g. `openspec/changes/<name>/` / N/A -->

## Change Scope

- [ ] Benchmark contract change (suite / task / schema / evaluator / runner / treatment / environment / protocol / record)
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
- [ ] For contract changes: OpenSpec strict validation passed, Plan confirmation recorded, and dual independent review (`docs/PR_REVIEW.md`) completed or scheduled before merge
- [ ] Re-read the saved GitHub PR title and body after creating/editing to verify Markdown formatting

## AI Assistance and Review

- [ ] This PR used AI assistance (describe scope/tools below)
- [ ] If AI-assisted: material findings from code review are resolved or documented below

<!-- Optional: harness/model and review summary. Leave unchecked for human-only PRs. -->
