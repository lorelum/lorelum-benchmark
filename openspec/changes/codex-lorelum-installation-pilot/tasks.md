# Tasks

关联 [#248](https://github.com/lorelum/lorelum-benchmark/issues/248)，本变更交付首个两题 pilot，不关闭整个安装价值评估。初始 [Draft PR #249](https://github.com/lorelum/lorelum-benchmark/pull/249) 和 strict validation 已完成，需求方已确认 design 所列实施 Plan。模型运行前仍要完成适用的隔离与生命周期检查。

## 1. 先用真实 Codex 对现有题完成一对 A/B

- [ ] 1.1 在 `csv-import-v3` 上完成真实 Codex A/B 各一次并独立评分。按 design 固定同一基线、题面、provider、GPT-6.2 Sol 实际 ID、`high`、权限和 20 分钟时限；新建 A（不安装）/B（官方安装）的隔离运行单元。先记录 A 无残留、B 的官方安装和实际 Catalog/Skill 交付，核实同一模式及生效模型；如 `exec` 不支持则在任务前改用两组同一 TUI 路径，不模拟 Hook 或加提示。只复用现有任务和 v2 verifier；停止每个 Agent 后截取候选、重放、独立验收，保留两个真实 slot 的逐次证据，即使未通过或不可判定也不替换原尝试。必要的 write scope 仅 `experiments/codex-lorelum-installation-pilot/` 的 pilot 锁与步骤，以及 `src/benchmark/autonomous-pack/` 的单个 evaluator 调用入口（只有手动调用无法复现时）；不先做泛化框架。若环境阻断，明确保留阻断信息，不假装完成本项。

## 2. 接入上游原题，再完成一对 A/B

- [ ] 2.1 首对链路复核后，在同一实验目录锁定 SWE-bench Lite 单行原始输入、Requests base、上游 harness/依赖与实例镜像。评测侧用未改的上游 CLI 跑 `gold` 验证镜像和原评分；该结果不是 A/B。Agent 仅见原题面与 base tree，不见全数据行、gold、测试 patch、评测日志和后续历史。记录实际命令、镜像身份与评分证据；运行失败继续保留原题并指出具体阻断。
- [ ] 2.2 按已选定的同一 Codex 路径和 arm 配置对公开题各运行一次，提交候选 patch 给上游原 evaluator，保留两个 slot 的健康、原始结果与证据。若两次 B 都没有可见自然检索，可另行执行一次官方产品 query/get smoke 证明安装链路，不影响四个 slot 的计数。

## 3. 交付 pilot 证据与正式确认集边界

- [ ] 3.1 写可从锁定版本重建的真实命令和受控产物索引（输入/模型/安装身份、候选 diff、verifier、各类时间/usage/费用、query/get 可见性、缺失理由）；复核四个 slot 与两对是否有效。用实际产物说明失败、超时和基础设施故障；不给缺失赋零、不报收益估计、不写正式 record。不将原 trace、私有源码、验收材料和凭据写入 Git。触及 suite、任务、schema 或 benchmark 代码时运行 `bun run validate` 并为新增路径保留窄验证；按工作流做适用的双轮只读审查。
- [ ] 3.2 将 pilot 及一切调参题列入后续正式确认集排除项；正式运行属于独立审批，在揭晓正式结果前冻结两轨题单、分层与版本、重复、顺序、预算、停止与缺失处理、配对统计口径。Fast 的固定查询及 C−B、Pi 便携 Skill 和 omp DeepSeek 案例另列，不计入此次四份记录或 Codex 主效应。
