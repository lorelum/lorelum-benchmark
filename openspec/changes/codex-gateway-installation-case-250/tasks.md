# Tasks

## 1. 冻结可执行网关案例

- [ ] 1.1 在 `incubator/autonomous-pack/gateway-settlement-v1/` 构建公开题面、API 合同和可运行的普通请求 starter。绑定公开 v3 资产身份。用正常、顺序重放与跨租户用例确认起点可运行，保留历史输入和验收边界。
- [ ] 1.2 在新候选 `private/` 实现真实 HTTP 黑盒验收。用 stub 握手确定重叠，分别保存供应商请求计数、预算、重放、用量完整性与客户费用。用两种正确实现和三种独立半修复校准并冻结 starter、stub、verifier 和场景。执行 `bun run validate`。

## 2. 执行并复核开发 A/B

- [ ] 2.1 在 `experiments/codex-gateway-installation-case-250/` 锁定两组身份和三对顺序。复用已验证的真实 Codex 配置，核对官方安装、Pack、默认本地检索、模型响应的 `high`、隔离和评测身份。用六个新环境提交原题面。
- [ ] 2.2 用独立验收评分六份候选。保留各次失败与缺失、每个场景的实际行为、patch 摘要、可见读取、墙钟、token 与实际费用状态。交付可供博客选例的逐项对照以及全部分母。将此题列进正式确认集排除项。在同一 PR 留下复现命令和审查证据。
