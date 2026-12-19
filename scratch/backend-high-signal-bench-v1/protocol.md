# `backend-high-signal-bench-v1` Cloud Evaluation Protocol

## 1. Objective
Evaluate **Official Lorelum (`0.1.0-alpha.8` + latest 10 official Packs @ `lorelum/lorelum-packs` `387c155`, 215 practices)** vs **Native Clean Codex (`0.131.0`)** — and in Phase 2, popular Agent Skills (`C`: `obra/superpowers`, `D`: `addyosmani/agent-skills`, `E`: curated 6 `mattpocock/skills`) — on the **2 highest-discrimination, multi-module real OSS backend tasks** selected from prior rounds:

1. `task-01-paseo-hub-permission-ceiling` (`getpaseo/paseo` @ `e2247e23`): Hub permission delegation ceiling & concurrent update serialization across auth/session/hub layers (with Test 5 fixed to accept any `DaemonRpcError` on widened remote Hub responses while keeping strict `access_denied` for caller-ceiling violations).
2. `task-02-vendure-bulk-csv-import` (`vendure-ecommerce/vendure` @ `5f2298a2`): Pure business-wish multi-channel bulk CSV import across 4 modules (`ImportParser`, `AssetImporter`, `FastImporterService`, `Importer`) with all v1/v2 acceptance-mock fixes (`FastImporterService` real instance + `connection.withTransaction` + realistic row payload).

## 2. Rollout Discipline (Token Protection)
1. **Phase 1 — 4-Slot A vs B Core Pilot (`A` and `B` only)**:
   - Run **2 tasks × 2 arms (`A` Native vs `B` Official Lorelum) = 4 slots** on `gpt-6.3-astra (medium)` via `codex 0.131.0`.
   - Do **NOT** launch Phase 2 (`C`/`D`/`E`) until Phase 1 results are pushed and reviewed locally.
2. **Hard Execution & Sandbox Guardrails**:
   - **Arm A concurrency**: `K <= 2` (all 2 slots fit in one wave).
   - **Arm B concurrency**: **strictly `K = 1`** (serial execution — avoids `lore` daemon `embedding.busy`).
   - **Single-layer sandbox (NO double-sandbox nesting)**: Outer `bwrap --unshare-all` provides offline isolation; inner Codex runs with `codex exec --dangerously-bypass-approvals-and-sandbox`. Align `lore` daemon and client in the same namespace with writable state/cache/log/trace/socket paths inside `bwrap`.
   - **Arm B Stage 0 Preflight**: Must verify `lore query --require-complete` + `lore get` **from inside the exact Codex tool execution layer** (`exit 0`, `coverage: complete`, `215` vectors, `0` `backend.state-invalid` / `backend.failed` / trace write errors) BEFORE starting any Arm B model slot.
   - **Stage 2 Independent Grading concurrency**: strictly `K = 1`.
   - **Per-slot wall-clock timeout**: `900s`.
   - **Web search**: explicitly `-c web_search="disabled"` (`web_search_count == 0`).

## 3. Latest 10 Official Packs Pin
- Repo: `https://github.com/lorelum/lorelum-packs.git` @ `387c15561fa4cc5a45c973fc6507a6d3e4bb2c1d`
- 10 Packs / 215 effective Practices (`agentic-coding@0.9.1`, `backend-engineering@0.2.0`, `code-review@0.2.2`, `frontend-engineering@0.1.0`, `issue-pr-etiquette@0.1.1`, `modern-web-guidance@0.1.0`, `pack-creator@0.3.1`, `plain-language@0.1.0`, `product-first-spec@0.1.0`, `react-web-craft@0.1.1`).
- Zero manual practice injection: Arm B uses only official `SessionStart` + `PreToolUse` hooks and model-autonomous `lore query` / `lore get`.

## 4. Exemption & Sanitized Delivery
- This `scratch/backend-high-signal-bench-v1/` suite is an **independent exploratory benchmark** explicitly authorized to run without a repo Issue/OpenSpec gate on `main` (never modify `main` or tracked `suites/`).
- Cloud agent strictly executes frozen inputs, runs Stage 2 independent grading (`baseline_test_cmd` + `private_acceptance_cmd`), and pushes ONLY sanitized artifacts (`grade.json`, `workspace.diff`, `final-message.md`, `metrics.json`, and `lore-trace.json` for Arm B) to private results repo `Starduet/lorelum-eval-results` under `runs/backend-high-signal-bench-v1/<batch-id>.<UTC_TIMESTAMP>`.
- NEVER edit prompts, acceptance tests, or model outputs; NEVER push `gate/`, `events.jsonl`, `wire-audit.json`, `broker-receipt.json`, `*.zip`, credentials, or internal gateway URLs; NEVER declare winners/losers.
