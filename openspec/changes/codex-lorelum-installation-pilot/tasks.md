# Tasks

关联 [#248](https://github.com/lorelum/lorelum-benchmark/issues/248)，本变更交付首个两题 pilot，不关闭整个安装价值评估。初始 [Draft PR #249](https://github.com/lorelum/lorelum-benchmark/pull/249) 和 strict validation 已完成，需求方已确认 design 所列实施 Plan。模型运行前仍要完成适用的隔离与生命周期检查。

## 1. 先用真实 Codex 对现有题完成一对 A/B

- [ ] 1.1 在 `csv-import-v3` 上完成真实 Codex 安装 A/B，并分别用现有 v2 verifier 独立评分。两组固定同一基线、题面、实际 GPT-6.2 Sol `high`、运行权限和 20 分钟时限；A 无残留，B 通过真实官方安装和启动交付。只增加首对必需的 pilot 运行步骤和薄 evaluator 入口，不泛化 runner。

  当前：两个原始模型 attempt 及独立评分已保留，但安装对照链路未验收。B 收到了 Catalog/Skill 并实际尝试检索；首次 `query` 因登录 shell 找不到 `lore` 失败，第二次使用绝对路径返回 `backend.state-invalid`，未读到 Practice。不能按「没有检索」记账，也不能用两次评分或耗时判断安装价值。先在与 B 相同的隔离 Codex 路径中修复并验证原生 `query/get`；不得绕过 Hook 或用诊断替换原始 attempt。若再做配对，另编号并保留本次。

## 2. 接入上游原题，再完成一对 A/B

- [ ] 2.1 首对链路复核后，在同一实验目录锁定 SWE-bench Lite 单行原始输入、Requests base、上游 harness/依赖与实例镜像。评测侧用未改的上游 CLI 跑 `gold` 验证镜像和原评分；该结果不是 A/B。Agent 仅见原题面与 base tree，不见全数据行、gold、测试 patch、评测日志和后续历史。记录实际命令、镜像身份与评分证据；运行失败继续保留原题并指出具体阻断。
- [ ] 2.2 按已选定的同一 Codex 路径和 arm 配置对公开题各运行一次，提交候选 patch 给上游原 evaluator，保留两个 slot 的健康、原始结果与证据。若两次 B 都没有可见自然检索，可另行执行一次官方产品 query/get smoke 证明安装链路，不影响四个 slot 的计数。

## 3. 交付 pilot 证据与正式确认集边界

- [ ] 3.1 写可从锁定版本重建的真实命令和受控产物索引（输入/模型/安装身份、候选 diff、verifier、各类时间/usage/费用、query/get 可见性、缺失理由）；复核四个 slot 与两对是否有效。用实际产物说明失败、超时和基础设施故障；不给缺失赋零、不报收益估计、不写正式 record。不将原 trace、私有源码、验收材料和凭据写入 Git。触及 suite、任务、schema 或 benchmark 代码时运行 `bun run validate` 并为新增路径保留窄验证；按工作流做适用的双轮只读审查。
- [ ] 3.2 将 pilot 及一切调参题列入后续正式确认集排除项；正式运行属于独立审批，在揭晓正式结果前冻结两轨题单、分层与版本、重复、顺序、预算、停止与缺失处理、配对统计口径。Fast 的固定查询及 C−B、Pi 便携 Skill 和 omp DeepSeek 案例另列，不计入此次四份记录或 Codex 主效应。
