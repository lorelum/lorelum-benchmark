# Design

## Context

Autonomous Pack v2 已有公开任务指纹、校准和隔离 verifier；其执行布线绑定 Pi、OpenAI Completions、空 Store 与安装 Store，双方都有 Lore CLI。正式 Pi runner 又绑定自身 runtime、treatment 和记录合同。此次处理是**整个官方产品安装**，不能借用这两条执行路径冒充 Codex。参考 [Autonomous Pack 指南](../../../docs/AUTONOMOUS_PACK_BENCHMARK.md)、[#242 的设计](../autonomous-pack-benchmark-242/design.md) 和 [#246 的设计](../judge-autonomous-pack-case-246/design.md)。

## Goals / Non-Goals

先完成一题两组真实端到端并复核，再接入第二题。两题只验证链路，预定分母四个，不创建 `results/records/` 正式记录、不改旧 revision 或历史结果、不扩展成通用宿主 adapter。不将任何检测、评分或统计工具装到 Agent 工作区。

需求方在初始 Draft PR #249 创建且 strict validation 通过后确认：先完成 CSV 题的一对真实 A/B，保留四个预定 slot 的证据，再接入上游原题；官方接入、模型或隔离不可证时记录阻断，不替换模型、不模拟 Hook。后续正式确认、Fast、Pi 和 omp 不在本 PR 实施。

## Decisions

### 1. 开发题与独立 oracle

| 轨道 | 固定来源 | Agent 输入 | 独立验收 |
| --- | --- | --- | --- |
| 本仓先跑 | `incubator/autonomous-pack/csv-import-v3`；本仓 `b1d78ac5c73aef00017cf1b891b89329c642c42c` | 原 `public/task.md` 与 `public/starter/`；不改题名或加 Lore 提示。逻辑记录、校验顺序、无效行不能占用 ID、请求间隔离是选择该题的理由，不另喂给 Agent。 | 现有 `coding-verifier/v1`，Python driver 和 candidate 分别挂载、无网络，通过既有 broker 完整判定语义结果。 |
| 公开第二题 | [SWE-bench Lite test](https://huggingface.co/datasets/princeton-nlp/SWE-bench_Lite/tree/6ec7bb89b9342f664a54a6e0a6ea6501d3437cc2)，`psf__requests-3362`；[原始仓库提交](https://github.com/psf/requests/commit/36453b95b13079296776d11b09cab2567ea3e703) 与 `environment_setup_commit` 均为 `36453b95b13079296776d11b09cab2567ea3e703`，数据行 `version=2.10` | 固定 parquet 的原始 `problem_statement`（UTF-8 SHA-256 `c892f19e423f708b6b873b60423fee993d206cb4813a408e3031c8ea494e51d6`）和 base tree；不附 hints、上游修复、测试 patch 或完整数据行。题意是 `iter_content(decode_unicode=True)` 与文本行为的编码边界。 | [SWE-bench evaluator v3.0.17](https://github.com/SWE-bench/SWE-bench/tree/3f01bd622c0a22c00406139f69a234ef08225f22) 原 harness、Linux amd64 原 instance 环境、原 `FAIL_TO_PASS`/`PASS_TO_PASS` 和原 `resolved` 判定。不替写测试或评分。 |

仓库题从固定提交用 `git archive` 导出。Windows 工作树可能转换换行，不用于冻结；原始字节的 `input_sha256=263f80df7c2a45fb51406dd5f51beb471bc9880b272b232e68cc11d9d02c60b5`、`evaluator_sha256=31cf162864b1502df8a32b1e06c18ffd9e0777c2f92f4e4fa9674347a24ac7da`。将 starter 单独初始化为同一干净 Git 基线（固定基线内容和提交元数据，两个工作区 checkout 同一身份）。Docker verifier 使用 [pilot.json](../../../experiments/codex-lorelum-installation-pilot/pilot.json) 中的不可变镜像 ID；要求 `/usr/bin/python3`，使用现有 120 秒合同。已单独跑通原有校准，不作为每次任务的重复 preflight。

公开题的完整 parquet、单行原始数据及评测产物均留在可信评测侧；部署时固定 parquet 字节摘要、原始题面字节、base commit/tree、harness 及其 host 依赖锁、上游 instance 镜像仓库 digest/本地 image ID。将原始行无改动导出为单元素 JSON 数组（v3.0.17 支持本地 JSON，不接收 parquet 路径；v5.0.1 要求此 revision 没有的 `image`、`eval_script` 等字段，故不采用）。仅在准备侧取出题面和 base tree；初始化仅含 base 内容的 Agent 工作树，不给原仓库对象库、远程、隐藏 refs 或结果仓访问。评测侧继续按真实上游 base commit 接受该树导出的 patch。先用独立的 `gold` 运行证明该固定环境可产出原评分；不把 gold 当作一次 A/B。若上游镜像或评分跑不通，保留失败证据并修复环境，不能换题或用本地重写结果填补。

已核对该 [parquet 文件](https://huggingface.co/datasets/princeton-nlp/SWE-bench_Lite/resolve/6ec7bb89b9342f664a54a6e0a6ea6501d3437cc2/data/test-00000-of-00001.parquet) 的 SHA-256 `7a21f37b8bc179c7db5beeb14e88ac538ba283455c776e6b2535bbfb6e3551b4`。上游 Requests 2.10 定义为 Python 3.9 / pytest；registry 已返回 `swebench/sweb.eval.x86_64.psf_1776_requests-3362` 的 Linux amd64 manifest `sha256:d1c8c15eeb5e12b7eb3815307d1131d68c72d53419fa2f8b89bc46bc0009a61b`。备机按 digest 拉取后在专用 daemon 内将该镜像标记为 harness 解析的 `:latest` 并核对该标签 ID 与拉取 ID 一致；不让运行期解析远端浮动 tag。registry 可访问只证明镜像可定位，未证明容器能执行或 `gold` 能评过。

### 2. 真实 Codex 安装对照

发行 API 给出的 Linux x64 归档锁：[Codex](https://github.com/openai/codex/releases/download/rust-v0.131.0/codex-x86_64-unknown-linux-musl.tar.gz) SHA-256 `f5b26732b76c9543742f7937a7c88f879e00c0a73b673008043a5cee63e8361d`；[Lore CLI](https://github.com/lorelum/lorelum/releases/download/v0.1.0-alpha.8/lore-0.1.0-alpha.8-linux-x64.tar.gz) SHA-256 `d3e208588cabc2722c45f6158e8006a7bd67c3fd7d798b4434053651c4ba419e`。准备时校验下载字节，再记录实际执行文件和已装插件的摘要。

- **A：**干净 Linux amd64 运行单元，无 Lorelum 插件/Skill/CLI/Store/Pack/Catalog 和继承配置。**B：**同一镜像基底，仅加官方安装。候选固定 Codex CLI `0.131.0`（正式运行固定实际 Linux 二进制摘要）；插件 `lorelum@lorelum-plugins` 和 CLI `v0.1.0-alpha.8`（[官方发行物](https://github.com/lorelum/lorelum/releases/tag/v0.1.0-alpha.8)，源码 `e70de63951e742c5f8a7dd960b9760f9c37eba83`）；官方 Registry `agentic-coding@0.9.1`（[发布 ref](https://github.com/lorelum/lorelum-packs/tree/agentic-coding-v0.9.1)，commit `f3b0a27199b237a5c4e6102c461d1299d65c383e`）。实际快照摘要必须从安装内容计算，不用 Git commit 代替；身份不符先修正来源，不漂到最新版本。
- B 按 [官方 Codex 安装](https://github.com/lorelum/lorelum/blob/e70de63951e742c5f8a7dd960b9760f9c37eba83/apps/site/content/docs/codex.zh.mdx)：安装并核验该版本 CLI 发行物，`lore pack install agentic-coding@0.9.1`，`codex plugin marketplace add lorelum/lorelum --ref v0.1.0-alpha.8`，再 `codex plugin add lorelum@lorelum-plugins`；用官方 Hook 审阅/信任流程，并核对实际安装内容与固定提交。不拉无版本 HEAD。B 沿用产品默认本地检索；用产品正常准备流程使默认模型和索引就绪，记录版本、内容摘要与实际 profile/route，不覆盖检索算法。准备观测不进入任务 trace，不传入任务检索词或候选；从准备完成的独立快照启动会话。
- 每次从各自只读基底重新创建运行单元（工作区、HOME、CODEX_HOME、临时目录、Lore Store/后端状态均独立）。白名单化继承环境、PATH、挂载与出站；两组相同任务工具权限、workspace-write、approval=never，禁网页搜索与外部 MCP；准备下载与任务 egress 分开，任务只需预注册模型入口与 B 的同端本地服务，不允许查看上游修复、benchmark checkout、先前会话或归档。授权客户端凭据经受控路径提供，Agent shell 不继承可转储密钥，不挂宿主账号目录或 Docker socket。隔离不是只改 `CODEX_HOME`；每次实际证明挂载、祖先配置、插件/Skill 发现及 PATH/Store 边界。非 treatment 配置以脱敏有效配置和公开输入 hash 核对。
- 冻结 Codex provider、endpoint 身份、目标实际模型（GPT-6.2 Sol）及 `high`。`gpt-6.2-sol` 仅是待核验的路由 ID 候选；不根据 omp 模型名、旗标、CLI 转述或本机 Codex 配置宣称服务端实际路由。保存 Codex 生效设置和可获得的 provider 请求/响应模型与 effort 证据（不得保存密钥或上传完整请求）；实际路由/档位不可证、不可用或有自动回退时不得算有效对照，不能改用其他模型或档位。相同每次任务墙钟预算 20 分钟，从用户题面提交到进程及子进程停止；准备和独立验收各自计时。无 Codex 可审计的硬 token/金额控制不承诺该上限，拟用墙钟作为本 pilot 执行预算。
- 先走原生 `codex exec --json` 候选路径：安装设置正常加载且通过官方方式信任 Hook；不加 `--ignore-user-config`、不绕过 Hook 信任、不用 `--ephemeral` 丢失可用证据。若同一版本非交互下不能证明真实 `SessionStart` Catalog 注入和 Skill 可用，**两组均**改用官方 Codex TUI（`codex --no-alt-screen`），采集会话/受控终端证据，不增加任务交互；不混用模式。模式用独立安装验证确定，不用已出分结果选择。两条路径都不能证明则停止并记录，不替用户手动跑 Hook 或伪造 Catalog。
- CSV 首对已验证原生 `codex exec --json`：B 的实际模型输入收到官方 Catalog 与 Skill，A 无残留，两组 Responses 请求及供应商回报均为 `gpt-6.2-sol` / `high`。未配置能力标志的准备 smoke 中，Codex 对非内置模型省略 `reasoning` 并收到 `medium`；该 smoke 不算 A/B。两组统一通过 `model_supports_reasoning_summaries=true` 使 Codex 发送 effort，并用 `model_reasoning_summary=\"none\"` 禁止附加 reasoning summary。参考运行手册和版本锁。

### 3. 实施命令与产物

先交同题 A/B 的薄宿主步骤：在 `experiments/codex-lorelum-installation-pilot/` 写版本锁、slot 表及真实运行手册；仓库题仅在需要命令入口时增加一个 pilot 专用薄桥接，调用 `inspectCodingTask` 和 `evaluateSemantic`（`src/benchmark/autonomous-pack/v2/`），复用 `v1/snapshot.ts` 计算 Pack 快照摘要。不修改 Pi adapter、模型代理、Lore 工具或公共 schema。准备和运行依据以下接口；`$…` 由运行手册绑定实际值，本文件不是已存在的整套 runner：

```sh
bun --no-env-file run bench task inspect incubator/autonomous-pack/csv-import-v3
# 只在 A 或 B 的隔离运行单元，有效设置和工作区已核验：
timeout --kill-after=15s 1200s codex exec --json -C "$WORKSPACE" \
  --sandbox workspace-write --model "$MODEL_ID" \
  -c "model_provider=\"$PROVIDER_ID\"" -c 'model_reasoning_effort="high"' \
  -c 'model_supports_reasoning_summaries=true' -c 'model_reasoning_summary="none"' \
  -c 'approval_policy="never"' \
  - < "$PROMPT" > "$TRACE" 2> "$STDERR"
# 上游独立评测侧，先以独立 run_id 将 PREDICTIONS 设置为 gold 验证环境；
# 后续每次使用预测 JSONL（instance_id、model_name_or_path、model_patch）：
python -m swebench.harness.run_evaluation --dataset_name "$FROZEN_INSTANCE_JSON" \
  --split test --instance_ids psf__requests-3362 --predictions_path "$PREDICTIONS" \
  --run_id "$ATTEMPT_ID" --max_workers 1 --timeout 1800
```

输入重定向只传原始题面；评测、shell 退出和超时清理需由宿主捕获。TUI 时等价约束采用 `-a never`，逐字提交并保存提交内容身份；两种模式外层强制同一时限并确认进程树已停止。预定顺序 CSV A→B，公开 B→A；每个 slot 一次，不共享进程、候选、缓存写层或输出。宿主结束后提取完整可复现候选 patch（含新增、删除、模式和二进制变更，不含 `.git`、插件支持、依赖/构建产物或 trace），保存候选树摘要，重放到新验收副本核对。Verifier 不接触组别、模型或会话。公开题在专用评测 VM 上运行真实上游容器，候选容器无宿主凭据、源码挂载或 Docker socket；网络仅按原上游测试需要控制，模型侧不能访问评测 VM。

受控目录为每个 slot 留一份结构化 observation、候选 patch（或缺失原因）、固定身份、证据 URI+SHA-256 和两组摘要。至少包含：

| 维度 | 必存证据 |
| --- | --- |
| 计划与身份 | pilot/任务/轨道/slot/attempt ID、组别/顺序、基线和题面 hash、主机/环境/权限/时限、实际模型 provider/ID/effort 及来源、A/B 安装清单与差异。B 另存插件/CLI 内容、Pack version/ref/commit、artifact 与 corpus 摘要、默认检索配置身份。 |
| 安装与自主使用 | B 列表与会话内首次 Catalog、Skill 发现证据（不要求读取）；可见 query/get 的次序、结果（命中/空/失败、成功读取的 ID）、路由与退出证据，原 trace 受控。`no-call` 仅限覆盖充分；调用绕过或轨迹不全用 `indeterminate`，可见调用不抹去其他观测缺口；`get` 成功不等于遵循。A 为 `not-applicable`。两次 B 均无可见自然检索时，允许独立会话做一次明确要求 query/get 的产品 smoke，排除于四个 slot。 |
| 结果 | Agent 状态、超时/退出码、候选 patch/树摘要、verifier 命令/镜像/输出/退出，健康和语义判定分开；上游原 `resolved` 及原报告保留，即使宿主因链路故障不能据其给功能结论。无完成/无有效评分用 `not-run` 或评测不可判定理由，非健康不混算为功能失败；质量 `not-run`。保留被阻断或缺失 slot 和配对不可比较原因。 |
| 花费 | 环境准备、任务、独立评分各计墙钟；token 取供应商/宿主提供且可归因的用量，分入/出/缓存及可得推理字段（避免重复相加）；实际费用仅记可归因的账单或实际扣费及单位。缺失值显式 `unknown`，不假填零或估价作账单。 |

可比较要求双方处理身份及输入一致、实际模型可证、各自有独立有效结果；无检索不排除。失败、超时及不确定均进入计划分母，留原始 attempt；原因分析不覆盖原记录，另批诊断或重跑不替换 pilot slot。公开材料必须另获授权并经人工脱敏审核；原 trace、私有源码、验收内容和凭据禁止公开。受控方案可分享脱敏元数据、补丁（获许可才公开）、日志摘要及证据索引。

### 4. Pilot 之后，正式轮前另行冻结

两条轨道分开报告：官方 Pack 对应工程任务（允许多种正确实现）与公开原题冻结子集（照上游评分，不称官方榜单成绩）。预分层明显适用、相近不适用、无明显 Pack 需求；开发题、Pack/检索调参及 Fast 选档题全部排除，不看组别输赢再选题。披露公开题训练污染和历史修复可记忆的风险。以 24–40 题、每组每题三次估计资源；按 pilot 收集的成本/波动信息（每格一次无法可靠估计题内波动）确定并在正式结果前冻结最终题单/版本/重复、配对和组别顺序、预算、停止/故障记账和不确定性方法。按轨道报告 B−A 配对通过率差、胜/负/平和不确定性（题为重复聚类单位），同时公开计划分母、无法评分/配对比例与缺失处理，不揉成总分；执行健康、质量、延迟、实际费用单列。正式轮启动后不因结果改题、改 Pack 或择优重跑。

Fast 是另一个实验。待检索服务 [#2](https://github.com/lorelum/lorelum-retrieval-service/issues/2) 和 [#24](https://github.com/lorelum/lorelum-retrieval-service/issues/24) 稳定后先做固定查询对比，再做 C−B；C 只改 B 的检索路由，宿主、模型、Skill、Pack、最终返回上限不改。记录预期与实际路由；超时、失败、fallback 不算 Fast 成功。`retrieve:fast` CLI 不是远程产品合同，不加入本 pilot。

博客的 Pi 案例用便携 Skill + `lore` CLI、由 Skill 按需发现 Catalog；benchmark 专用 extension 若只负责采集也必须披露，不冒充官方原生安装。omp 案例固定官方 marketplace 插件和实际 DeepSeek API 模型 ID，同宿主/模型做安装前后对照，展示 Catalog、按需读取和独立验收。两类案例均不汇入 Codex 安装主效应，不用于跨宿主/模型排名。

## Risks / Trade-offs

- `exec` 的产品交付、provider 有效身份、Docker daemon 和上游镜像均需要实际证据。题目/源码只读核对、CLI capability、安装显式 smoke 或 OpenSpec strict 均不算 A/B 实跑。缺一项就附具体错误和解阻动作，不新增通用配置扫描或备用模型。
- 稳定需求仅覆盖产品安装、上游原评分和逐次证据这三个可跨任务边界；本案具体版本、权限、路径、预算和题单不是 stable capability。
- 现有 verifier 受测代码可以看到传给它的测试数据；仅评测阶段在隔离容器接触，不能将其无意回传给 Agent。SWE-bench 的公开性和历史题源不能证明模型未曾见过原解；本 pilot 仅证明链路。
