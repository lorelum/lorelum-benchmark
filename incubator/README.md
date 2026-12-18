# Incubator（候选任务区）

候选任务在评审、校准或 pilot 期间存放于此。它们需要版本化提交，但在正式升级到 `suites/<suite>/tasks/<slug>/vN/` 前不属于默认 suite。一次性探针应放入被 `.gitignore` 忽略的 `scratch/`，且不得用于支撑 benchmark 结论。

## 子目录说明

| 目录 | 用途 | 对应指南 |
| --- | --- | --- |
| `autonomous-pack/` | 自主 Pack 对照（`v2` / `bun run bench`）的编码任务候选，例如 `config-migration-v2`（Node.js）与 `csv-import-v3`（Python） | [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](../docs/AUTONOMOUS_PACK_BENCHMARK.md) |
| `practice-injection/` | Practice 注入与软质量信号诊断候选（含 `public/` 与 `private/` 校准和探针） | [`docs/PRACTICE_BENCHMARK_GUIDE.md`](../docs/PRACTICE_BENCHMARK_GUIDE.md) |
| `practice-injection-plans/` | 面向 Practice 注入候选的本地诊断实验计划配置 | [`docs/PRACTICE_BENCHMARK_GUIDE.md`](../docs/PRACTICE_BENCHMARK_GUIDE.md) |
| `calibration-bases/` | 供 Candidate Workspace Kernel 复用的校准基础模板 | [`docs/KERNEL.md`](../docs/KERNEL.md) |
| `skill-trigger-orchestration/` | 技能触发与编排诊断候选（如 `async-cleanup-v1..v4`） | [`docs/PRACTICE_BENCHMARK_GUIDE.md`](../docs/PRACTICE_BENCHMARK_GUIDE.md) |
