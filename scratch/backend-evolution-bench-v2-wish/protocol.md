# `backend-evolution-bench-v2-wish` Cloud Evaluation Protocol

## 1. Objective
Test **pure business-wish prompts (zero fault-checklist hints)** across the same 4 full, unmodified production OSS repositories (`calcom/cal.com`, `vendure-ecommerce/vendure`, `makeplane/plane`, `outline/outline`) with the 3 acceptance-harness false-negative fixes from v1 (`evo-02` Tests 3 & 6, `evo-03` Test 2).

## 2. Rollout Discipline (Token Protection)
1. **Phase 1 — 4-Slot Native Arm A Probe (`A` only)**:
   - Run **4 tasks × 1 arm (`A` Native Clean Codex) = 4 slots** on `gpt-6.3-astra (medium)` via `codex 0.131.0`.
   - Purpose: verify whether removing fault checklists drops native Arm A from v1's near-ceiling (~92%) into a high-discrimination range BEFORE spending tokens on Arm B / C / D / E.
   - Reuse the already-installed repo templates from `backend-evolution-bench-v1` (identical `base_sha` and dependencies; zero reinstall required).
2. **Phase 2 & 3 (Locked until user approval after Phase 1 review)**:
   - Do **NOT** launch Arm B or Arms C/D/E until Phase 1 (`A`-only) results are pushed and reviewed locally.
3. **Hard Execution Guardrails**:
   - **Arm A concurrency**: `K <= 4` (`K = 4` fits all 4 slots in one wave).
   - **Sandbox**: single outer `bwrap --unshare-all` offline isolation (`codex exec --dangerously-bypass-approvals-and-sandbox` inside `bwrap`, no nested Codex inner sandbox).
   - **Stage 2 Independent Grading concurrency**: strictly `K = 1`.
   - **Per-slot wall-clock timeout**: `900s`.
   - **Web search**: explicitly `-c web_search="disabled"` (`web_search_count == 0`).

## 3. Exemption & Sanitized Delivery
- This `scratch/backend-evolution-bench-v2-wish/` suite is an **independent exploratory benchmark** explicitly authorized to run without a repo Issue/OpenSpec gate on `main` (never modify `main` or tracked `suites/`).
- Cloud agent strictly executes frozen inputs, runs Stage 2 independent grading (`baseline_test_cmd` + `private_acceptance_cmd`), and pushes ONLY sanitized artifacts (`grade.json`, `workspace.diff`, `final-message.md`, `metrics.json`) to private results repo `Starduet/lorelum-eval-results` under `runs/backend-evolution-bench-v2-wish/<batch-id>.<UTC_TIMESTAMP>`.
- NEVER edit prompts, acceptance tests, or model outputs; NEVER push `gate/`, `events.jsonl`, `wire-audit.json`, `broker-receipt.json`, `*.zip`, credentials, or internal gateway URLs; NEVER declare winners/losers.
