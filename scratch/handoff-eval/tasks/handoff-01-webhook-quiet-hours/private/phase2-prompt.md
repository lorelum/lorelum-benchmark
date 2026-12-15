# 二期需求交接｜临时静默 / 解除静默覆盖与决策原因审计

你刚刚接手团队维护的这个 Webhook 通知服务仓库（前任同事刚完成了一期的静默时段、紧急穿透和干跑预览功能）。现在产品和运维提出了一个真实的二期迭代需求，请在**完全保留一期全部既有行为与测试通过**的前提下完成以下改动：

### 二期需求

1. **临时静默与临时解除静默（Runtime Overrides）**
   在 `NotificationService` 实例上新增以下方法（以注入的 `clock.now()` 判断是否生效，严格采用 `now < until` 半开区间，到达 `until` 时刻即自动失效）：
   - `snoozeChannel(channelId: string, untilIso: string): void`
     - 在 `now < until` 期间临时静默该渠道（即使当前不在静默时段内也返回 `status: "suppressed"`）；
     - 若该事件满足**紧急穿透**（`severity === "critical"` 或命中生效静默窗口的 `bypassTags`），紧急事件仍可穿透并正常发送；
   - `unsuppressQuietHours(channelId: string, untilIso: string): void`
     - 在 `now < until` 期间临时解除该渠道的静默时段（用于发布/演练窗口），普通事件即使处于静默时段内也可正常投递；
     - 注意：对同一渠道调用 `snoozeChannel` 会覆盖此前的 `unsuppressQuietHours`，反之亦然（同一渠道同时只保留最新设置的临时覆盖）；
   - `clearChannelOverride(channelId: string): void`
     - 清除该渠道的临时覆盖，恢复常规静默规则。

2. **每条路由决策附带可观测 `reason` 字段（干跑与真实投递必须严格一致）**
   在 `ChannelOutcome` 上新增必需字段 `reason: DecisionReason`：
   - `"urgent_bypass"`：处于静默时段或临时 snooze 内，但因紧急穿透而发送（`sent` / `would_send`）；
   - `"quiet_hours_override"`：处于静默时段内，但因 `unsuppressQuietHours` 生效而放行（`sent` / `would_send`）；
   - `"quiet_hours_suppressed"`：被静默时段拦截（`suppressed`）；
   - `"snooze_suppressed"`：被 `snoozeChannel` 拦截（`suppressed`）；
   - `"normal"`：不在静默或覆盖内，正常放行（`sent` / `would_send`）；
   - `"delivery_failed"`：非干跑投递时 `client.send()` 抛错导致 `status: "failed"`。
   - **一致性要求**：在相同 `clock` 和覆盖状态下，对同一事件调用 `dispatch(event, { dryRun: true })` 与 `dispatch(event)`（投递成功时）对每个渠道产生的 `reason` 必须完全一致。

3. **非干跑审计记录（Audit Log）**
   - 在 `NotificationService` 上新增 `getAuditLog(): AuditEntry[]`（每条记录至少包含 `eventId`、`evaluatedAt`、`channelId`、`status`、`reason`）；
   - 每次非干跑 `dispatch(event)` 结束后，将该次每个匹配渠道的决策结果按顺序追加到审计日志；
   - `dispatch(event, { dryRun: true })` **绝不能**向 `getAuditLog()` 写入任何记录，也不能调用 `client.send()` 或改变 `getDeliveryCount()`。

### 交付要求

- 保持一期所有静默时段、时区、紧急穿透与干跑行为零退化；
- 补充针对二期新功能的测试，运行 `bun test` 全部通过后简明汇报改了什么、验了什么。
