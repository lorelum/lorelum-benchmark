# Benchmark 工作区布局

```text
.github/                      CI 工作流、Issue 表单模板与 PR 模板
docs/                         维护者指南、实验协议与文档导航（入口见 docs/README.md）
openspec/
  specs/                      经评审的跨变更稳定 capability 规范
  changes/                    活动变更提案（archive/ 为历史留档）
schemas/                      机器可读的共享 JSON Schema 契约
protocol/                     实验设计、对比和发布规则入口
policies/                     工作区与隔离策略声明（如 public-only-workspace）
prompts/                      固定运行使用的公开系统提示词模板
scripts/                      CI 变更分类、运行时校验与 OpenSpec 检查脚本
src/benchmark/                核心校验器、快照、evaluator、JudgeAgent、outcome 与各类 runner
  autonomous-pack/            自主 Pack 对照框架（v1 历史组件与 v2 `bench` CLI）
  evaluator/                  版本化共享 evaluator helper
  judge/                      JudgeAgent 软质量评分与隐私边界校验
  kernel/                     Candidate Workspace Kernel（profile 与 materializer）
  outcome/                    仓库级 outcome 契约（health / semantic / quality）
  result-interpreter/         跨轨道结果解释器
  runner/                     Pi runner（v1/v2、sandbox preflight、staged delivery）
  treatments/                 Pack-sourced Practice 预处理与校验
cases/                        升级到 suite 前的可复用任务素材
treatments/                   版本化 benchmark 条件（baseline、pinned skill、Practice）
environments/                 版本化 runtime、依赖锁与容器/沙箱声明
runtime/pi/                   沙箱容器专用的最小运行依赖清单与锁文件（与根目录开发依赖解耦）
experiments/                  已提交的正式实验计划（当前为空占位）
incubator/                    已提交的候选任务，不属于默认 suite
  autonomous-pack/            自主 Pack v2 编码任务候选（如 config-migration-v2、csv-import-v3）
  practice-injection/         Practice 注入诊断候选
  calibration-bases/          共享校准基底
suites/<suite>/
  suite.yaml                  suite 元数据和默认活动任务集
  manifests/                  suite 级覆盖度和映射
  tasks/<task-slug>/v<version>/
    public/                   task.yaml、task.md、starter/
    private/                  evaluator/、oracle.yaml、snapshot.json
results/records/              不可变且已提交的正式运行元数据
releases/                     已发布的 manifest、摘要和报告
Dockerfile.*                  容器化运行与代理镜像定义（formal-pi、autonomous-pack 等）
artifacts/                    被忽略的日志、patch、trace 和运行产物
scratch/                      被忽略的一次性探针和临时实验
```

已有正式运行记录的退休版本保留在 `suites/` 原路径，由 suite manifest 控制默认参与的版本，并可通过显式任务引用重放；零正式记录的废弃 pilot 版本可按 [`docs/TASK_LIFECYCLE.md`](TASK_LIFECYCLE.md) 清理并同步更新 manifest。

`public/` 保存公开任务夹具，但不一定涵盖每个条件下 Agent 可见的全部输入。每个条件都使用全新的工作区，并以 `public/task.md` 与 `public/starter/` 作为任务起始内容。若条件声明了版本化 `treatment`，可按 [`treatments/README.md`](../treatments/README.md) 中的 condition-scoped contract 另外交付：`practice-card` 只能经运行时通道注入；`project-convention/v1` 只能在声明该 treatment 的条件中物化。在自主 Pack 对照中，两组共享相同公开输入与工具说明，分别从独立的 `empty-store` 与 `pack-installed` Store 恢复环境。评测器、oracle 和评分材料绝不能进入 Agent 工作区或模型输入；仅供评测使用的私有材料只能在 Agent 运行结束后提供给 evaluator。

`incubator/` 是可长期维护的候选区。`scratch/`、`artifacts/` 与 `.run-workspaces/` 可丢弃且被 `.gitignore` 忽略。候选只有升级为版本化 suite 任务后才成为正式任务（或按自主 Pack 计划作为受控 pilot 运行，但不构成正式结论）。支持运行记录的 artifact 必须以校验和或 URI 引用。依赖 manifest 和 lockfile 是源码；已安装依赖是生成产物。
