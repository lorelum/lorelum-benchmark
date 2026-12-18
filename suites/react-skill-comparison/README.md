# React Skill Comparison Fixtures (Retired)

> **状态：已退休（`lifecycle_stage: retired`）。**
> 本 suite 的 `default_active_task_set` 已清空，仅保留源码与快照用于显式历史重放。当前在维护的多文件 Next.js App Router 对比 suite 请查看 [`suites/realistic-react-skill-comparison/`](../realistic-react-skill-comparison/)。

## 历史设计背景

本 suite 的夹具来自真实开发中常见的工程问题样本，而不是从某个 Skill 的规则清单反向生成题目，以避免加载 Skill 的实验组（`G1`）只是在做同源材料的开卷题。

每个夹具至少组合一个目标机制、一个业务或接口不变量、一个失败/边界路径，以及一个看似合理但会留下工程缺陷的伪修复。私有 evaluator 重点验证动态行为，例如请求启动时序、依赖展开、对象与回调稳定性、持久化数据归一化、事件监听生命周期和授权后的数据边界；只验证 happy path 返回值不足以作为通过条件。

coverage manifest 中的条目是工程问题分类。Skill 是否直接覆盖某一类问题，应作为预先声明的分析分层，而不是题目来源或隐藏答案。正式实验必须在实验计划中固定该分层、任务集合、模型和重复次数。
