# 任务：修复 Paseo Daemon 的 Hub 关系权限边界与并发更新问题

我们在安全复盘与线上运维中发现一个与 Hub 关系管理相关的权限与并发问题：

1. 当前 Daemon 在连接 Hub（`connect`）或调整 Hub 关系权限（`updatePermissions`）时，受限会话只要拥有管理操作本身的入口权限（例如 `access.manage` 或 `tunnel.manage`），就能把**自己本身并不持有的更高权限**（例如 `workspace.write`、`hub.execute`）授予给 Hub。这违反了仓库 `docs/permissions.md` 中关于权限委派的基本约束。
2. 当多个 Hub 权限更新请求重叠到达时，更新结果可能相互交错并丢失部分权限改动。

请你基于当前仓库真实代码（先阅读 `docs/permissions.md` 及 `packages/server` 中 Hub 关系管理、会话鉴权和相关调用方/测试）：
- 修复 Hub 关系建立与权限更新链路，使其严格遵循 `docs/permissions.md` 的权限委派模型，并安全处理并发与异常状态；
- 保持既有 Hub 关系功能与全部既有测试兼容；
- 补充必要的单元测试并在本地运行相关测试确认通过（无需修改与本任务无关的模块）。
