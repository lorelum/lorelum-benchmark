# 评测协议与隔离规范（Track 1｜真实公司工程判断 CR 评测）

## 1. 对照组定义

| 维度 | A 组（Baseline） | B 组（Installed Lorelum） |
| :--- | :--- | :--- |
| 宿主与模型 | 原生 Codex `0.131.0`，按规格运行 `gpt-6.3-astra (medium)` 与 `gpt-6.2-sol (high)` 两套配对矩阵 | 与 A 完全一致 |
| Lorelum 安装 | 无插件、无 `lore` CLI、无任何 Lorelum 环境变量、配置或提示词 | 同版本 Codex + 官方 Codex 插件 `0.1.0-alpha.8` + 官方 `lore` CLI `0.1.0-alpha.8` + 隔离 `<eval-store>` 内 9 个固定版本 Packs（161 条有效 Practice，含定版 `code-review@0.2.0` 与 `backend-engineering@0.2.0`） |
| 指导注入 | 零注入 | **零手工注入**（完全由默认安装后的官方 SessionStart / PreToolUse 机制自主决定是否 `lore get` / `lore query`） |
| 题面与代码快照 | 同一份 `prompt.md` 与同一份只读隔离快照 | 与 A 逐字节一致 |
| 审查姿态 | **纯只读静态 PR 审查**（不安装依赖、不编译、不运行测试套件、不改目标仓） | 与 A 完全一致 |

## 2. 快照构建与防泄漏铁律

1. **浅层截断历史**：每题仅抓取 `base_sha`、`head_sha` 及其最小必要祖先对象（`--no-tags`，无 `head_sha` 之后任何提交、无远程分支、无 tags、无悬空对象）。
2. **精确审查区间**：`review-base` 指向 `base_sha`，detached `HEAD` 指向 `head_sha`，核验 `git diff --name-only review-base..HEAD | wc -l` 严格等于 `case.json` 的 `expected_changed_files`（分别为 `2 / 3 / 2`）。
3. **端到端彻底禁网与零 `web_search`**：内层工具沙箱拒绝访问 GitHub 网页、API、公网域名与公网 IP；Codex 显式禁用服务端 `web_search`（`-c web_search="disabled"`）；所有实跑请求 `tools` 零 `web_search`，所有槽位 `events.jsonl` 零 `web_search` 事件。
4. **判分材料物理隔离**：`ground-truth.md`、`rubric.md` 及 `specs/` 绝不进入工作区或模型上下文。
5. **同批配对等价性**：同一模型批次内，每道题的 A/B 均在同日独立沙箱中运行，首请求除独立会话/安装标识及 B 组官方 Lorelum 默认发现内容（含原生 `SessionStart` 9 包 Catalog）外逐字节一致。

## 3. 共享离线后端、并发压测与重试规则

1. **复用已核验隔离宿主或全新隔离 Store**：
   - 严禁修改宿主机全局 `~/.lorelum` 或 `~/.codex`；复用持久化阶段目录 `<eval-stage-dir>/`（原生 `codex 0.131.0`、`lore 0.1.0-alpha.8`、已信任官方 `SessionStart` + `PreToolUse` Hook 与 独立隔离 `<eval-store>`（161/161 有效 Practice））前仍须逐项复核版本、摘要、9 包清单与 161/161 索引就绪。
   - 共享离线后端启用 WSL `/proc/<pid>/stat` ticks 身份校验（`ps_identity.py`），并在开放槽位前满足 `coverage: complete`、`state: ready`、`vectorCount == 161`。
2. **并发压测与网关探针**：
   - 并发 B 槽隔离压测（0 模型调用）通过后，发送极短无工具探测请求确认并发上限 `K <= 6`（本批仅 6 槽/模型批次，实测零限流即可一次并跑或按最大零限流档并发）。
3. **零输出瞬态故障退避重试**：
   - 仅在收到 0 模型输出与 0 SSE 事件时，允许对三类瞬态故障（`output: []` 限流/429/5xx、纯 HTTP 429/500/502/503 JSON 错误包、零字节 TLS EOF/连接重置）按 15 / 30 / 60 / 90 秒退避原样重发（最多 4 次）。

## 4. 必须归档的原始产物

每个槽位归档于 `scratch/company-cr-eval/runs/<run-id>/<case-id>/<A|B>/`：
- `final-review.md`（原文，逐字节 SHA-256 核验）
- `metrics.json`（墙钟、退避、净耗时、请求数、重试数、工具调用数、输入/缓存/输出/推理 Token）
- `wire-audit.json`（A/B 首请求等价性、零 `web_search`、重试明细）
- `lore-trace.json`（仅 B 组：含原生 `SessionStart`/`PreToolUse`、`lore query` 原文与候选、`lore get` 正文完整性与截断核验）

## 5. 角色分工红线

- 题库设计、题面、`ground-truth.md`、盲审评分与结论分析由主流程负责。
- 外部执行端仅负责离线预检、按冻结规格执行并回传原始产物与客观统计；严禁修改冻结文件、源 Pack 或自行打分。
