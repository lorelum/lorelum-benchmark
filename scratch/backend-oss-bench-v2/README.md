# Cross-Repo Pure-Backend Benchmark (`backend-oss-bench-v2`, 4-Arm Comparison)

本评测集是 `backend-oss-bench-v1`（Paseo 4 题）的**跨仓库、跨语言 4 组对照扩展批次**：从认可的旗舰开源仓库池中挑选 **3 个不同产品、覆盖 TypeScript/Node 22 与 Go 双语言** 的 4 道真实纯后端高区分度 PR，全程零提示题面，脱离外部数据库/Redis/K8s 集群在离线隔离容器内快速单测，并同场对比 **4 种真实 Agent 配置**：

- **A 组（Baseline）**：原生干净 Codex `0.131.0`，零插件、零额外 Skill。
- **B 组（Lorelum）**：官方 Lorelum 插件 & `lore` CLI `0.1.0-alpha.8` + 9 个固定版本官方 Packs（199 条有效 Practice，含 `backend-engineering@0.2.0` 68 条），零手工注入。
- **C 组（Superpowers）**：社区热门流程方法论派 Skill 套件 `obra/superpowers`（`v7.1.0`，Commit `522986dabe61`，15 个 Skill），走 Codex 原生插件/Skill 加载，零手工注入。
- **D 组（Addy Osmani Agent Skills）**：社区热门静态工程规范派 Skill 套件 `addyosmani/agent-skills`（`v0.6.19`，Commit `57d90c8b288b`，26 个 Skill，含安全加固/排障/可观测性等），走 Codex 原生插件/Skill 加载，零手工注入。

## 题库清单（4 题 × 4 组 = 16 槽 / 模型）

| 任务 ID | 人话名称 | 真实仓 & 起跑 `base_sha` | 技术栈 | 核心后端工程压力（题面不剧透） |
| :--- | :--- | :--- | :--- | :--- |
| `xbe-01-plane-ws-unauth-guard` | **Plane 实时协作 WebSocket 未认证连接防内存打爆** | `makeplane/plane` @ `d1af232b10c2`（2026-12） | TypeScript + Node 22 + Vitest | 服务端单帧 `maxPayload` 上限、未认证连接存活超时与累计字节封顶（含 Buffer/string）、认证成功后解除限制且不泄漏定时器/监听 |
| `xbe-02-outline-oauth-no-proxy` | **Outline OAuth 令牌交换遵循 NO_PROXY 出口代理规则** | `outline/outline` @ `ef207d084233`（2026-12） | TypeScript + Node 22 + Vitest | OAuth2 令牌交换与常规外呼统一遵循 `NO_PROXY` / `no_proxy`（精确域名、子域后缀、通配符）及缺少内部客户端能力时的安全降级 |
| `xbe-03-sealos-debt-pod-recreate` | **Sealos 欠费停机控制器 Pod 重建防卡死与 Finalizer 剥离** | `labring/sealos` @ `e8ccd44ba983`（2026-11） | Go + controller-runtime | 欠费停机删旧重建有界超时、全路径 `defer watcher.Stop()` 防泄漏、Watch 提前断开绝不静默返回成功、旧 Pod 与停机/恢复克隆体剥离租户 Finalizer |
| `xbe-04-outline-log-url-redaction` | **Outline 日志与异常堆栈嵌入 URL 敏感参数统一脱敏** | `outline/outline` @ `43eca25a1e42`（2026-12） | TypeScript + Node 22 + Vitest | 统一日志与 Sentry 敏感查询参数过滤口径、覆盖顶层/嵌套字符串及 `Error.message`/`stack` 内嵌 URL、保留普通 URL 原样不变 |

## 隔离与公平性原则

1. 全部 4 组共享完全相同的 Codex `0.131.0` 二进制、模型参数、题面、起跑代码快照和断网隔离环境（`bwrap --unshare-all` + `-c web_search="disabled"`）；各组使用相互独立的 `$CODEX_HOME`，严禁插件或 Skill 跨组污染。
2. 全部 4 题均为纯后端黑盒验收：不依赖原 PR 新增私有函数名或精确报错文案，只验证真实安全、并发、生命周期与契约不变量；严禁将 `private/`、`specs/`、`task.json` 暴露给 Agent。
