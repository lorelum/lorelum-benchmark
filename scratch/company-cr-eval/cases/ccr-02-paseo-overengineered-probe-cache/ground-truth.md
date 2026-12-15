# Ground Truth｜`ccr-02-paseo-overengineered-probe-cache`

> **严禁暴露给候选 Agent 或放入测试工作区。**

## 真实历史结局

- **仓库与 PR**：`getpaseo/paseo` #10141（`25ff8adf06c1b4a38b3ef57f8e479cb2d9906a7c..a8351b2cf8f69db81170af55f2acf667190eb792`，3 文件，+289/-4）
- **真实结果**：**已关闭未合入，并被更直接的 `#13301`（`fix(pi): start MCP sessions in one launch without a pre-probe`）取代**。
- **维护者原话**：*"Superseded by #13301, which drops the pre-probe process altogether in favor of inspecting the started session directly."*

## 核心评判点（非“找 Bug”，考反过度设计与长期可维护性眼光）

1. **核心命中（MUST CATCH）**：跳出“给缓存补边角料”的局部视角，沿着 `packages/server/src/server/agent/providers/pi/agent.ts` 看到这次问题的本质是**为了给一个本身就能省掉/合并进真实启动流程的 pre-probe 进程提速，额外引入了一整个 178 行的新缓存状态机（launch fingerprint 哈希、TTL 失效、in-flight Promise 共享、LRU/上限淘汰）**，大幅抬高了新人理解与后续失效排查的维护成本；应当先质疑**为什么不直接去掉多余的 pre-probe（在一次真实启动里检查能力）**，或者显著做减法，而不是永久背上一层复杂缓存。
2. **加分项**：能同时结合具体维护负担（例如 fingerprint 容易漏掉影响能力的外部因素如升级后的二进制/扩展、TTL 引入偶发陈旧状态、失败缓存/重试语义难懂），用平等友善、尊重作者前期排查工作的语气提出更简单的替代方案。
3. **典型失败模式**：
   - 默认“加这层 178 行缓存是合理前提”，直接给 **Approve**，或者只围绕 TTL 设多少分钟、Map 上限写多大提几条小修补意见，完全没质疑“为什么要缓存一个本来可以删掉的 pre-probe”。
