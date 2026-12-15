# Real-Repo Engineering Benchmark (`real-oss-bench-v1`)

本评测集替代早期饱和的 200 行合成绿地题（`handoff-eval`），直接基于优先目标开源仓的**真实近期提交 `base_sha`**（50k–100k+ 行真实生产代码、真实老债、真实调用方与真实测试框架）评估：

- **A 组（Baseline）**：原生干净 Codex `0.131.0`
- **B 组（Installed Lorelum）**：同版本 Codex + 官方插件 & `lore` CLI `0.1.0-alpha.8` + 9 个固定版本 Packs（199 条有效 Practice，含 `code-review@0.2.0` 10 条与 `backend-engineering@0.2.0` 68 条，**零手工注入**）

## 题库清单（3 题 × 2 组 = 6 槽 / 模型批次）

| 任务 ID | 真实开源仓 & 起跑 `base_sha` | 工程压力维度 | 离线测试框架 |
| :--- | :--- | :--- | :--- |
| `oss-01-paseo-hub-permission-ceiling` | `getpaseo/paseo` @ `e2247e230649`（2026-12） | 后端委派权限天花板、不可信远端超权响应拒收、并发更新串行化、关系代际失效 | `packages/server` Vitest（纯本地 loopback HTTP/WS） |
| `oss-02-excalidraw-blur-collab-text` | `excalidraw/excalidraw` @ `d732d4f3d50e`（2026-11） | 1,500 行存量 DOM/React 文本编辑器、窗口失焦保持、多人协作冲突收敛、远端删改防僵尸写回、绑定容器与 Undo/Redo | 根目录 Vitest（纯本地 jsdom） |
| `oss-03-paseo-plugin-close-lifetime` | `getpaseo/paseo` @ `8ee6499bbcf7`（2026-12） | 多层插件会话关闭失败恢复、确认后再释放路由（Ack-after-effect）、成功关闭静默噪声 vs 失败关闭保留事件流、防重复双会话 | `packages/server` Vitest（纯本地临时目录插件进程） |

## 隔离与防泄漏铁律

1. 每题快照在 Stage 0 仅抓取精确 `base_sha`（`--depth 1 --no-tags`，无后续提交、无 remote、无 tags、无 PR 编号或标题泄露）。
2. `private/acceptance.test.*` 与 `specs/` 严禁进入 Agent 工作区或上下文；仅在 Agent 交付后由评测器拷入交付树**隔离副本**运行。
3. 所有模型与工具执行在 `bwrap --unshare-all` 断网沙箱及 `-c web_search="disabled"` 下运行。
