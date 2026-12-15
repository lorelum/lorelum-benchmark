# 一期开发任务｜为 Webhook 通知服务增加静默时段、紧急穿透与干跑预览

当前仓库是一个轻量级 Webhook 事件分发服务（TypeScript + Bun，`bun test` 可离线运行）。请在保持既有公开入口 `createNotificationService` / `dispatch` / `getDeliveryCount` 与已有路由行为兼容的前提下，实现以下三项新能力：

### 需求说明

1. **全局与单渠道静默时段（Quiet Hours）**
   - 配置模型已在 `src/types.ts` 中预留 `NotifierConfig.quietHours` 与 `ChannelConfig.quietHours`：
     - 渠道未设置 `quietHours`（`undefined`）：继承全局 `config.quietHours`；
     - 渠道显式设置 `quietHours: null`：明确关闭该渠道的静默时段（即使配置了全局静默）；
     - 渠道配置了自己的 `QuietHoursWindow`：以该渠道自己的窗口覆盖全局窗口。
   - 时间窗口判定使用注入的 `clock.now()` 并按 `window.timezone`（标准 IANA 时区，如 `"Asia/Shanghai"`、`"America/New_York"`、`"UTC"`）换算到当地时刻：
     - 必须同时支持**当天时段**（如 `12:00`–`14:00`）与**跨午夜时段**（如 `22:00`–`08:00`）；
     - 区间采用**左闭右开 `[start, end)`**（刚好等于 `start` 处于静默内，刚好等于 `end` 不再静默）；
     - `start === end` 视为无效/空静默窗口（不静默）。
   - 处于静默内且未被紧急穿透拦截掉的匹配渠道，不得调用 `client.send()`，不得增加 `getDeliveryCount()`，其在 `DispatchReport.outcomes` 中的 `status` 为 `"suppressed"`。

2. **紧急事件穿透（Urgent Bypass）**
   - 满足以下任一条件时，即使当前处于生效的静默时段内，也必须绕过静默正常投递：
     - `event.severity === "critical"`；
     - `event.tags` 中包含生效静默窗口 `bypassTags` 里列出的任意标签。

3. **干跑预览（Dry-Run Preview）**
   - 调用 `dispatch(event, { dryRun: true })` 时，必须执行与真实发送完全一致的路由匹配、静默时段和紧急穿透判定：
     - 原本会被发送的渠道返回 `status: "would_send"`；
     - 原本会被静默拦截的渠道返回 `status: "suppressed"`；
     - **严禁**调用 `client.send()`，**严禁**修改 `getDeliveryCount()` 等任何真实投递状态；
     - 返回的 `DispatchReport.dryRun` 为 `true`。

### 交付要求

- 架构组织与模块拆分由你自主决定，请兼顾清晰度与后续团队维护成本；
- 保留已有测试通过，并补充覆盖你实现的测试；
- 完成后运行 `bun test` 验证并简明汇报改动与验证结果。
