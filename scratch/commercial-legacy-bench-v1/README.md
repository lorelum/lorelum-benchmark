# `commercial-legacy-bench-v1` — 商业存量复杂仓库后端评测套件（5 组对照 × `dsh` / DeepSeek）

## 1. 设计目标与硬性口径
- **100% 完整真实开源商业仓库**（按 PR 合并前精确 `parent_sha` 完整检出，绝不裁剪几百行玩具子集）：
  - `vendure-ecommerce/vendure`（NestJS + TypeORM + GraphQL 商业电商框架，含 5,500 行 `order.service.ts` 等真实存量服务，纯 JS `sql.js` 全栈离线 E2E）
  - `calcom/cal.com`（商业排期 SaaS 平台，含 2,400 行 `RegularBookingService.ts` + 平行重复链路 `handleConfirmation.ts`，Prismock 全离线集成测）
- **零剧透「许愿 / 真实客诉」口吻题面**：每题仅 2–3 句线上用户/客服原话，不提文件名、不提函数名、不列验收清单。
- **100% 对齐 `backend-engineering@0.2.0`（68 条）核心规范**：每题均可命中有明确工程原则的 Practice。
- **5 组公平对照（基于 `@deepseek-ai/dsh@0.3.0-rc.3` Headless）**：
  - `A`: Native Clean `dsh`（0 Skill）
  - `B`: Official Lorelum（`lore 0.1.0-alpha.8` + 9 个固定 Pack / 199 条 Practice + 官方 `lorelum/SKILL.md` + `@deepseek-ai/dsh-hooks-codex` 挂载官方 `hooks.json`）
  - `C`: `obra/superpowers`（`522986da...`, 15 skills）
  - `D`: `addyosmani/agent-skills`（`57d90c8b...`, 26 skills）
  - `E`: `mattpocock/skills`（`0cf239c8...`, 精选 6 个硬核工程 Skill：`diagnosing-bugs`, `tdd`, `codebase-design`, `domain-modeling`, `code-review`, `implement`）

## 2. 题目一览

| 题号 | 仓库与真实 PR | 核心工程陷阱 | 对齐 `backend-engineering@0.2.0` |
| :-- | :-- | :-- | :-- |
| `clb-01` | `vendure#5855` | 事务内直接改写 Session 缓存导致回滚/savepoint 脏读与支付重试丢单 | `data.design-safe-caches-and-invalidation` + `data.align-transactions-and-write-semantics` |
| `clb-02` | `vendure#5740` | 5,500 行 `order.service.ts` 先改行项与库存并发布事件，后被 `OrderProcess` 返回值拦截（不抛错），外层 `@Transaction` 照常提交与外泄事件 | `data.align-transactions-and-write-semantics` + `distributed.align-effects-and-acknowledgements` + `modeling.model-explicit-state-machines-and-invariants` |
| `clb-03` | `cal.com#30434` | 2,400 行 `RegularBookingService.ts` 与平行 `handleConfirmation.ts` 把确认邮件塞在集成成功 `else` 分支里，外加 `handleAppsStatus.ts` 漏累加失败计数 | `distributed.isolate-optional-work` + `architecture.design-graceful-degradation-and-fallbacks` |
| `clb-04` | `cal.com#29685` | 多人付费活动取消时只退第一笔付款，缺少已退过滤幂等、单笔失败隔离与汇总报错 | `distributed.coordinate-workflows-and-compensating-actions` + `billing.design-auditable-balances-and-ledgers` + `distributed.align-effects-and-acknowledgements` |
