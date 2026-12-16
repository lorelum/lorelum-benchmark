# Pure-Backend Real-Repo Benchmark (`backend-oss-bench-v1`)

本评测集专门评估 **`backend-engineering@0.2.0`（68 条）** 与官方 Lorelum 安装在**纯后端真实大仓**下的实战价值，彻底移除了前端题，并严格执行**零提示题面**（仅描述真实线上故障/安全审计现象，不提供文件名、内部类名或工程检查清单）。

## 题库清单（4 道纯后端真实大仓题 × 2 组 = 8 槽 / 模型）

| 任务 ID | 人话名称 | 真实仓 & 起跑 `base_sha` | 核心后端工程压力（题面不剧透） |
| :--- | :--- | :--- | :--- |
| `be-01-local-credential-transport` | **Paseo 本地凭据跨传输边界防越权** | `getpaseo/paseo` @ `b8b7ed31525f`（2026-12） | 全入口鉴权覆盖（HTTP 状态、MCP、WebSocket）、识别 `X-Forwarded-For` / `Forwarded` 外部代理转发头、区分本机回环/IPC 与外部网络 |
| `be-02-icon-path-containment` | **Paseo 项目图标防状态目录越界读取** | `getpaseo/paseo` @ `01b562a3c39b`（2026-12） | 不可信路径与软链接逃逸防护、覆盖即时请求与自动快照全部入口、同时不误杀指向正常外部素材目录的软链接 |
| `be-03-sqlite-storage-hardening` | **Paseo SQLite 存储并发与缓存回滚加固** | `getpaseo/paseo` @ `711188aadcb1`（2026-12） | 新库增量空间回收、兼容旧库不触发阻塞全量清理、新版库拒开前零改写无 WAL 残留、嵌套事务自动回滚保留原错、语句缓存防泄漏与出错不污染复用 |
| `be-04-claude-subprocess-leaks` | **Paseo Claude 子进程并发泄漏与后台任务有界化** | `getpaseo/paseo` @ `e994be29586e`（2026-11） | 并发会话恢复单飞合并防孤儿进程、启动中途切换配置淘汰旧进程、启动失败不卡死重试、初始化前取消恢复可回收状态、后台无头生成有界超时与彻底清理 |

## 隔离与评分原则

1. 全部 4 题均为纯后端黑盒验收：不依赖原 PR 新增测试辅助函数，不对内部自定义报错类名或非契约常量过度断言。
2. 严禁将 `private/`、`specs/`、`task.json` 暴露给 Agent；运行全程在 `bwrap --unshare-all` 断网与 `-c web_search="disabled"` 下执行。
