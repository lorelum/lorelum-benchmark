# Codex Lorelum 安装对照：两题 pilot

[总 Issue #248](https://github.com/lorelum/lorelum-benchmark/issues/248) · [OpenSpec](../../openspec/changes/codex-lorelum-installation-pilot/design.md) · [版本与 slot 锁](pilot.json)。四个 slot 只验证链路，不创建正式 record。准备、供应商路由探针、校准和安装 smoke 均不计入 A/B。

## 先做 CSV 题

在可信操作端从仓库根目录执行。Docker daemon/镜像属于私有验收侧，不授予 Agent。所有路径均用绝对路径；运行目录和输出都在仓库外。Windows checkout 的换行转换可能改变内容摘要；从 Git 对象明确导出原始字节，不对已冻结题或 verifier 做归一化。

```sh
set -eu
umask 077
PLAN=experiments/codex-lorelum-installation-pilot/pilot.json
CASE=$(jq -r '.repository_task.root' "$PLAN")
SOURCE=$(jq -r '.repository_task.source_commit' "$PLAN")
OUT=$(mktemp -d)
mkdir "$OUT/frozen" "$OUT/baseline"
git archive "$SOURCE" "$CASE" | tar -xf - -C "$OUT/frozen"
FROZEN="$OUT/frozen/$CASE"
bun --no-env-file run bench task inspect "$FROZEN"
# 只交付这两个公开输入，不把 OUT/frozen 或 benchmark checkout 挂进 Agent。
cp "$FROZEN/public/task.md" "$OUT/task.md"
cp -R "$FROZEN/public/starter/." "$OUT/baseline/"
git -C "$OUT/baseline" init -q
git -C "$OUT/baseline" -c core.autocrlf=false add -f -- .
GIT_AUTHOR_DATE=2020-01-01T00:00:00Z GIT_COMMITTER_DATE=2020-01-01T00:00:00Z \
  git -C "$OUT/baseline" -c user.name=Benchmark -c user.email=benchmark@example.invalid \
  -c commit.gpgsign=false commit -qm 'Frozen CSV starter'
BASE=$(git -C "$OUT/baseline" rev-parse HEAD)
```

在干净、独立的 Linux amd64 运行单元分别交付 `$OUT/task.md` 和 `$OUT/baseline` 的副本；验证两组基线提交与题面摘要相同。固定两组共用的 Codex 归档哈希，并记录解包后二进制摘要。A 的 `PATH` 无 `lore`，插件/Skill/Store/Catalog 无继承；B 只增加下列官方安装。B 的准备可访问官方分发源，任务运行只允许模型入口和本地服务。

```sh
# 仅 B；先验证 pilot.json 中 Lore CLI release 归档摘要并正常安装 CLI。
lore --version
lore pack install agentic-coding@0.9.1 --json > "$PRIVATE_INSTALL_REPORT"
codex plugin marketplace add lorelum/lorelum --ref v0.1.0-alpha.8
codex plugin add lorelum@lorelum-plugins
codex plugin list --marketplace lorelum-plugins
```

核对安装返回的 Pack 版本、提交、artifact 摘要和默认本地索引状态；保存实际树摘要。按真实产品提示完成 Hook 审阅并开新会话。只接受会话中真实启动的 Catalog 和 Skill 可用证据，不把插件列表、单独 CLI 调用或 `continue` 当成已注入。先以非题目 probe 验证会话/权限/路由，并验证代理配置不会让 Agent 读取密钥、宿主路径和私有 fixture。探针通过后两组统一选择 `exec` 或 TUI，`exec` 示例：

```sh
timeout --kill-after=15s 1200s codex exec --json --sandbox workspace-write \
  -C "$WORKSPACE" --model gpt-6.2-sol \
  -c "model_provider=\"$PROVIDER_ID\"" -c 'model_reasoning_effort="high"' \
  -c 'approval_policy="never"' - < "$TASK_PROMPT" > "$TRACE" 2> "$STDERR"
```

`$TRACE`、`$STDERR` 由可信端保存，不能让下一次 Agent 读取。独立归档生效请求/响应的 model 与 effort 证据。超时确认整个 Agent 进程树退出，保留该次退出和候选状态。已停止的 Agent 产出复制至可信端；相对于 `$BASE` 检查完整 patch（包括未跟踪实现文件、模式、新增/删除及二进制），应用到干净 checkout，另导出无 `.git` 的候选树。用不可变镜像 ID 和冻结 verifier 执行：

```sh
bun --no-env-file src/benchmark/autonomous-pack/codex-pilot/verify-csv.ts \
  "$FROZEN" "$CANDIDATE_TREE" "$NEW_EVAL_OUTPUT"
```

退出码 `0` 为功能通过，`1` 为有效功能失败，`2` 为不可评分或输入错误；以结构化结果的 `health` 和 `semantic` 区分故障。真实任务启动前核对 [OpenSpec 的产物字段](../../openspec/changes/codex-lorelum-installation-pilot/design.md#3-实施命令与产物)。后续公开题保留上游 `gold` 链路与候选原评分；不把 `gold` 送给 Agent，也不在本仓重写评分器。
