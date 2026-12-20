# Incubator（候选任务区）

候选任务在评审、校准或 pilot 期间存放于此。它们需要版本化提交，但在正式升级到 `suites/<suite>/tasks/<slug>/vN/` 前不属于默认 suite。一次性探针应放入被 `.gitignore` 忽略的 `scratch/`，且不得用于支撑 benchmark 结论。

## 子目录说明

| 目录 | 用途 | 对应指南 |
| --- | --- | --- |
| `autonomous-pack/` | 自主 Pack 对照（`v2` / `bun run bench`）的编码任务候选，例如 `config-migration-v2`（Node.js）、`csv-import-v3`（Python）与 `order-refunds-v2` | [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](../docs/AUTONOMOUS_PACK_BENCHMARK.md) |
