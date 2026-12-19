# `backend-evolution-bench-v1` Cloud Evaluation Protocol

## 1. Objective
Evaluate real-world backend engineering value of **Official Lorelum (`0.1.0-alpha.8` + latest 10 official Packs @ `lorelum/lorelum-packs` `387c155`, 215 practices)** against **Native Clean Codex (`0.131.0`)** — and optionally popular Agent Skills (`C`: `obra/superpowers`, `D`: `addyosmani/agent-skills`, `E`: curated 6 `mattpocock/skills`) — on **4 full, unmodified production OSS repositories** (`calcom/cal.com`, `vendure-ecommerce/vendure`, `makeplane/plane`, `outline/outline`).

All 4 tasks are **real existing messy-subsystem reliability, concurrency, and resource-bounds evolutions** (zero greenfield modules, zero single-point bug-fix PRs, zero invented API signatures, zero security-exploit reproduction, natural human-engineer ticket prompts).

## 2. Rollout Discipline (Token Protection)
1. **Phase 1 — 8-Slot Pilot (`A` vs `B` only)**:
   - Run **4 tasks × 2 arms (`A` Native vs `B` Official Lorelum) = 8 slots** on `gpt-6.3-astra (medium)` via stable `codex 0.131.0`.
   - Do **NOT** expand to Arms `C`/`D`/`E` (12 extra slots) until Phase 1 results are pushed and reviewed locally.
2. **Hard Concurrency & Sandbox Guardrails**:
   - **Arm A concurrency**: `K <= 4` (keeps gateway concurrency limit clean).
   - **Arm B concurrency**: **strictly `K = 1`** (serial execution — `lore 0.1.0-alpha.8` shared daemon returns `exit code 2: embedding.busy` under concurrent queries).
   - **Arm B `bwrap` writable mounts**: Inside `bwrap --unshare-all`, mount Lorelum's state, cache, log, trace, and daemon socket paths **writable** while preserving `--unshare-all` offline network isolation. **Stage 0 Preflight MUST execute a real `lore query --require-complete` + `lore get` INSIDE `bwrap` and verify `exit 0`, `coverage: complete`, `215` vectors, and `0` trace write failures BEFORE launching any Arm B model slot.**
   - **Stage 2 Independent Grading concurrency**: **strictly `K = 1`**.
   - **Per-slot wall-clock timeout**: `900s`.
   - **Web search**: explicitly `-c web_search="disabled"` (`web_search_count == 0`).

## 3. Latest 10 Official Packs Pin (Upgrade Isolated Store in Stage 0)
- Repo: `https://github.com/lorelum/lorelum-packs.git`
- Commit: `387c15561fa4cc5a45c973fc6507a6d3e4bb2c1d`
- Total effective Practices: **215** across **10 official Packs**:
  - `agentic-coding@0.9.1` (39)
  - `backend-engineering@0.2.0` (68)
  - `code-review@0.2.2` (12)
  - `frontend-engineering@0.1.0` (2)
  - `issue-pr-etiquette@0.1.1` (12)
  - `modern-web-guidance@0.1.0` (14)
  - `pack-creator@0.3.1` (28)
  - `plain-language@0.1.0` (2)
  - `product-first-spec@0.1.0` (14)
  - `react-web-craft@0.1.1` (24)
- Zero manual practice injection. Arm B uses only official `SessionStart` + `PreToolUse` hooks and model-autonomous `lore query` / `lore get`.

## 4. Roles, Exemption & Sanitized Delivery
- This `scratch/backend-evolution-bench-v1/` suite is an **independent exploratory benchmark** explicitly authorized to run without a repo Issue/OpenSpec gate on `main` (and must NEVER modify `main` or tracked `suites/`).
- Cloud agent strictly executes frozen inputs, runs Stage 2 independent grading (`baseline_test_cmd` + `private_acceptance_cmd`), and pushes ONLY sanitized artifacts (`grade.json`, `workspace.diff`, `final-message.md`, `metrics.json`, and `lore-trace.json` for Arm B) to private results repo `Starduet/lorelum-eval-results` under `runs/backend-evolution-bench-v1/<batch-id>.<UTC_TIMESTAMP>`.
- NEVER edit prompts, acceptance tests, or model outputs; NEVER push `gate/`, `events.jsonl`, `wire-audit.json`, `broker-receipt.json`, `*.zip`, credentials, or internal gateway URLs; NEVER declare winners/losers.
