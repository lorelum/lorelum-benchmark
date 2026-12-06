# Proposal

## Why

[#250](https://github.com/lorelum/lorelum-benchmark/issues/250) 为 [#248](https://github.com/lorelum/lorelum-benchmark/issues/248) 增加一个面向生产问题的开发案例。读者应能从同一道网关任务的两份补丁和独立验收结果，看出装上 Lorelum 后是否减少了超支、重复扣费或用量丢失，以及执行开销如何变化。

## What Changes

- 从已有公开网关资产派生一版开发候选，聚焦并发预算、执行中的幂等重放、供应商用量审计和客户结算。
- 用有确定性调度的本地供应商 stub 驱动候选的正常入口，输出每个场景的实际调用次数、余额和审计结果。用完整解、行为等价解与半修复校准。
- 复用首轮原生 Codex 安装路径，比较同版本 Codex、同一实际 GPT-6.2 Sol `high` 的至少三次独立配对。B 正常安装官方 Pack，由 Agent 自主检索。

## Capabilities

### New Capabilities

- `gateway-installation-case-evidence`：对重试、计费和并发治理类的安装对照，用可重放的行为观察和条件盲验收支持逐项比较。

### Modified Capabilities

无。

## Impact

新增候选、私有验收和开发实验配置。历史网关版本继续支撑历史实验。发布判断由 #248 的后续正式确认轮支持，本案例进入开发题排除清单。
