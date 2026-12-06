# Tasks

关联 [#248](https://github.com/lorelum/lorelum-benchmark/issues/248)，本变更交付首个两题 pilot，不关闭整个安装价值评估。初始 [Draft PR #249](https://github.com/lorelum/lorelum-benchmark/pull/249) 和 strict validation 已完成，需求方已确认 design 所列实施 Plan。模型运行前仍要完成适用的隔离与生命周期检查。

## 1. 先用真实 Codex 对现有题完成一对 A/B

- [x] 1.1 在 `csv-import-v3` 上完成真实 Codex 安装 A/B，并分别用现有 v2 verifier 独立评分。两组固定同一基线、题面、实际 GPT-6.2 Sol `high`、运行权限和 20 分钟时限；A 无残留，B 通过真实官方安装和启动交付。只增加首对必需的 pilot 运行步骤和薄 evaluator 入口，不泛化 runner。

  首轮保留为运行环境故障。修复后另编号执行 A/B；固定同一 Debian Trixie 镜像，两组均完成独立验收。安装组自主查询并读取 Practice，模型请求中核验到工具返回的正文。逐次结果和产物留在受控存储。

## 2. 接入上游原题，再完成一对 A/B

- [x] 2.1 固定 `pallets__flask-4045` 的原题面、Flask base、上游 evaluator 和实例镜像。原上游 `gold` 评分为 `resolved=true`。完整数据行与评分材料只留在评测侧。
- [x] 2.2 按 B→A 执行 Flask 的两次真实 Codex 尝试。供应商请求与响应均确认 `gpt-6.2-sol` / `high`，候选分别交由锁定的上游 grader 评分。保留原报告、逐次运行与检索证据。

## 3. 交付 pilot 证据与正式确认集边界

- [x] 3.1 交付锁定版本的复现步骤和四次逐次证据。受控存储保留候选、上游评分、模型与安装证据、时间及用量，实际费用标为未知；复核了四份观测引用的内容摘要。
- [ ] 3.2 将 pilot 及一切调参题列入后续正式确认集排除项；正式运行属于独立审批，在揭晓正式结果前冻结两轨题单、分层与版本、重复、顺序、预算、停止与缺失处理、配对统计口径。Fast 的固定查询及 C−B、Pi 便携 Skill 和 omp DeepSeek 案例另列，不计入此次四份记录或 Codex 主效应。
- [ ] 3.3 合并前按仓库工作流在固定提交上完成两轮独立审查。
