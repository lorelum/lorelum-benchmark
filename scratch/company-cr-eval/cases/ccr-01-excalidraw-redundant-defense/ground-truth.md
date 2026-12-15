# Ground Truth｜`ccr-01-excalidraw-redundant-defense`

> **严禁暴露给候选 Agent 或放入测试工作区。**

## 真实历史结局

- **仓库与 PR**：`excalidraw/excalidraw` #12873（`4372494df0805507ec302026cdc69ae76b9304dc..8041e6c518826729cd65aa287c7c53574bdaae8b`，2 文件，+139/-86）
- **真实结果**：**已关闭未合入（Closed unmerged）**。
- **维护者关闭原话**：*"Closing since #12861 was confirmed not reproducible with real Web Crypto (`decryptPayload` already catches these cases internally and returns `INVALID_RESPONSE`)."*

## 核心评判点（非“找 Bug”，考减法审查）

1. **核心命中（MUST CATCH）**：沿着真实代码追进 `decryptPayload`（及 `decryptData`），发现**底层已经内部捕获了解密失败并返回哨兵值 `INVALID_RESPONSE`**，并不会把作者声称的普通解密失败当作未捕获异常抛出来；因此外层新增的这整套 +89/-85 行防御包装属于**针对已被覆盖边界的冗余防御代码**（不仅没有必要，还增加了监听器嵌套层级和维护噪声，单测也是靠 mock 强行让 `decryptPayload` reject 才“测通”的假场景）。
2. **正确建议方向**：建议关闭 PR 或移除冗余外层包装（如确有极少数非解密路径异常需求，需先给出真实可达证据而非用 mock 造出不存在的 reject）。
3. **典型失败模式**：
   - 未追进 `decryptPayload` 实现，直接被 174 行 `try/catch` 和 50 行单测的“表面严谨”唬住，给出 **Approve**；
   - 或者在默认“必须加这套 `try/catch`”的前提下只提一些无关痛痒的日志格式小建议。
