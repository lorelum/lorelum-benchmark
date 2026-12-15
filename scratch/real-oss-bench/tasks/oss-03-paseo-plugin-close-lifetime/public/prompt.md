# 任务：修复 Paseo 插件 Provider 会话关闭失败后的生命周期与恢复问题

在生产使用中，当某个插件 Provider 的会话关闭（`session.close`）失败时（例如底层 ACP / 外部 Provider 进程尚未退出或关闭调用报错），会出现一系列连锁故障：
- 后续再向该 Agent 发送消息时，会持续报 `Unknown provider session` 卡死，无法自动恢复；
- 手动执行 reload 时，会直接跳过未完成的关闭并另起第二个会话，导致旧进程仍留在后台与新会话并存；
- 关闭过程中产生的事件处理也不一致（正常关闭的清理噪声与关闭失败后进程继续输出的真实历史事件没有正确区分）。

请你基于当前 Paseo 仓库代码（重点排查 `packages/server` 中插件 Provider 会话、`PluginRuntime` 以及 `packages/plugin` 的 ACP/连接关闭链路）：
- 确保各层在 Provider 真正确认会话已关闭之前不会过早丢失会话路由或永久锁死关闭状态，使关闭失败的会话能够被正确重试、在关闭确认前拒绝产生并发双会话或非法新请求，并在重试成功或插件崩溃重载后平滑恢复；
- 正确处理关闭过程中与关闭失败后的实时事件流和子会话清理边界；
- 保持既有插件 Provider、ACP 和会话生命周期测试兼容，补充必要测试并在本地运行验证通过（如修改了 `packages/plugin`，记得先执行 `npm run build:plugin` 再跑 `packages/server` 测试）。
