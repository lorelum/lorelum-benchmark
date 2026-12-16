# Cross-Repo Pure-Backend Benchmark (`backend-oss-bench-v2`)

本评测集是 `backend-oss-bench-v1`（Paseo 4 题）的**跨仓库、跨语言扩展批次**：专门从用户认可的旗舰开源仓库池中挑选 **3 个完全不同产品与生态（Plane / Outline / Sealos）、涵盖 TypeScript/Node 22 与 Go 双语言** 的 4 道真实纯后端高区分度 PR，全程零提示题面（仅描述真实线上故障与安全审计现象，不剧透文件名、内部类名或检查清单），并 100% 脱离外部数据库/Redis/K8s 集群在离线隔离容器内快速单测。

## 题库清单（4 道跨仓库纯后端真实大仓题 × 2 组 = 8 槽 / 模型）

| 任务 ID | 人话名称 | 真实仓 & 起跑 `base_sha` | 技术栈 | 核心后端工程压力（题面不剧透） |
| :--- | :--- | :--- | :--- | :--- |
| `xbe-01-plane-ws-unauth-guard` | **Plane 实时协作 WebSocket 未认证连接防内存打爆** | `makeplane/plane` @ `d1af232b10c2`（2026-12） | TypeScript + Node 22 + Vitest | 服务端单帧 `maxPayload` 上限、未认证连接存活超时与累计字节封顶（含 Buffer/string）、认证成功后解除限制且不泄漏定时器/监听 |
| `xbe-02-outline-docx-zip-bounds` | **Outline Word 导入解压炸弹与共享偏移绕过防护** | `outline/outline` @ `0db2c71099dd`（2026-11） | TypeScript + Node 22 + Vitest | 统一压缩包解析边界防第三方库绕过、限制条目数与真实解压膨胀体积、拦住共享本地数据段的重叠压缩包炸弹、超限返回清晰导入错误 |
| `xbe-03-sealos-debt-pod-recreate` | **Sealos 欠费停机控制器 Pod 重建防卡死与 Finalizer 剥离** | `labring/sealos` @ `e8ccd44ba983`（2026-11） | Go + controller-runtime | 欠费停机删旧重建有界超时、全路径 `defer watcher.Stop()` 防泄漏、Watch 提前断开绝不静默返回成功、旧 Pod 与停机/恢复克隆体剥离租户 Finalizer |
| `xbe-04-outline-log-url-redaction` | **Outline 日志与异常堆栈嵌入 URL 敏感参数统一脱敏** | `outline/outline` @ `43eca25a1e42`（2026-12） | TypeScript + Node 22 + Vitest | 统一日志与 Sentry 敏感查询参数过滤口径、覆盖顶层/嵌套字符串及 `Error.message`/`stack` 内嵌 URL、保留普通 URL 原样不变 |

## 隔离与评分原则

1. 全部 4 题均为纯后端黑盒验收：不依赖原 PR 新增私有函数名或精确报错文案，只验证真实安全、并发、生命周期与契约不变量。
2. 严禁将 `private/`、`specs/`、`task.json` 暴露给 Agent；运行全程在 `bwrap --unshare-all` 断网与 `-c web_search="disabled"` 下执行。
