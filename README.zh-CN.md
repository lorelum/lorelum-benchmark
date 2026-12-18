<p align="center">
  <h1 align="center">Lorelum Benchmark</h1>
  <p align="center">用于可复现地衡量工程知识（Knowledge Packs / Practices / Skills）对 AI 编程 Agent 真实效果的评测框架、任务集与契约仓库。</p>
  <p align="center">
    <a href="./LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue"></a>
    <a href="https://github.com/lorelum/lorelum-benchmark/actions/workflows/validate.yml"><img alt="Validate CI" src="https://github.com/lorelum/lorelum-benchmark/actions/workflows/validate.yml/badge.svg"></a>
    <a href="./CONTRIBUTING.md"><img alt="欢迎贡献" src="https://img.shields.io/badge/contributions-welcome-brightgreen"></a>
  </p>
  <p align="center">
    <a href="#一次评测如何运行">运行机制</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#评测轨道">评测轨道</a> ·
    <a href="./docs/README.md">维护者文档</a> ·
    <a href="./CONTRIBUTING.md">贡献指南</a> ·
    <a href="./README.md">English</a>
  </p>
</p>

---

> **当前状态：持续建设 / pilot 阶段。**
> 所有 schema 校验、快照核验、契约测试与离线校准都可在本地离线运行，无需外部大模型 API Key。[`results/records/`](./results/records/) 中目前尚无已发布的正式评测记录；pilot 运行仅作诊断证据，不构成正式结论。

## 这是什么仓库？

[Lorelum](https://github.com/lorelum/lorelum) 是面向 AI 编程 Agent 的本地工程知识检索层，将可复用的工程经验沉淀为 **Practice**，并打包成版本化的 **Knowledge Pack（知识包）**。

**Lorelum Benchmark** 用来以可复现、可审计的方式回答一个核心问题：*在真实的软件工程编码任务中，给 AI Agent 提供 Lorelum Knowledge Pack、Practice 或 Skill，究竟能不能提升功能正确性与代码质量？*

本仓库提供三类核心基础设施：

- **公开/私有严格隔离的编码任务**：Agent 可见材料放在 `public/`，自动评测器、参考解、缺陷校准集与评分配置放在 `private/`。
- **可复现的评测执行器**：包括容器化的自主 Pack 对照框架（`v2`，`bun run bench`）与正式 `pi/v2` 执行器（基于 `@earendil-works/pi-coding-agent` 编码 Agent 运行时），固定运行时版本、任务快照与网络出站隔离策略。
- **机器可读的评测契约**：通过 `schemas/` 与 [`openspec/specs/`](./openspec/specs/)（本仓库的变更规格与稳定规范目录）明确拆分运行健康度、功能语义硬门槛与工程质量软信号。

## 一次评测如何运行

以自主 Pack 配对对照为例，对照组与实验组在隔离容器里收到完全相同的题目、提示词、工具和预算，唯一变量是是否安装冻结的 Knowledge Pack；Agent 运行结束后再交由独立的无网络私有容器做功能验收：

```mermaid
flowchart LR
  Pub["public/: task.md + starter/"] --> CondA["对照组: empty-store（空 Store）"]
  Pub --> CondB["实验组: pack-installed（冻结 Pack）"]
  CondA --> Verifier["private/evaluator/（无网络私有验收容器）"]
  CondB --> Verifier
  Verifier --> Health["运行健康度（evaluated / failed / indeterminate）"]
  Verifier --> Semantic["语义硬门槛（pass / fail / not-run）"]
  Verifier --> Quality["质量软信号（bench v2 默认 not-run）"]
```

> **关于 `JudgeAgent`**：`src/benchmark/judge/` 是仓库级可选代码质量旁路评审能力（目前主要用于 Practice 注入与质量软信号轨道）；`bun run bench` v2 当前默认只运行功能 verifier，并将 `quality` 记为 `not-run`。

### 核心设计原则

1. **公开与私有严格隔离**：Agent 只能看到 `public/task.md`、`public/starter/` 及当前实验条件声明的 `treatment`。私有 evaluator、oracle、校准缺陷与 rubric 绝不进入 Agent 工作区或模型提示词。
2. **功能正确性与质量软信号分离**：任务是否完成仅由对外可观察的功能验收决定（`semantic: pass | fail | not-run`）。运行健康度（`evaluated` / `execution-failed` / `indeterminate`）与代码质量软信号（确定性探针，或独立评审公开 diff 的 `JudgeAgent` 旁路 sidecar 报告）独立报告，不引入隐藏加权总分。
3. **版本冻结与完整溯源**：一旦某个任务版本已有运行记录，就永久冻结不可修改；需要修正时必须创建 `v<N+1>`，历史退休版本仍保留在原路径以支持显式重放。
4. **自主 Pack 对照不强制检索**：在自主 Pack 评测中，`empty-store` 与 `pack-installed` 两组共享完全相同的提示词、工具和预算，由 Agent 自主决定是否调用 Lorelum 检索。

## 一道真实任务长什么样？

这里的题目都是自包含的工程任务（例如无依赖 CLI 迁移、多文件 Next.js App Router 改造），而不是单函数算法题。以 [`incubator/autonomous-pack/config-migration-v2/`](./incubator/autonomous-pack/config-migration-v2/) 为例，它要求 Agent 实现一个 JSON Lines 配置迁移 CLI（可直接查看真实题面 [`public/task.md`](./incubator/autonomous-pack/config-migration-v2/public/task.md)）：

```text
incubator/autonomous-pack/config-migration-v2/
├── public/                        # Agent 唯一可见的输入
│   ├── task.md                    # 真实产品/CLI 需求（不泄露私有测试或知识标题）
│   └── starter/src/               # 初始 Node.js 工程代码
└── private/                       # 绝不进入 Agent 工作区或提示词
    ├── candidate.yaml             # 任务契约与运行时声明
    ├── snapshot.json              # 规范化目录树摘要
    ├── evaluator/
    │   ├── contract.json          # 隔离容器验收命令与超时配置
    │   └── driver.mjs             # JSON Lines 功能验收驱动
    └── calibration/               # 离线校准用的合理解与故意缺陷变体
        ├── expectations.json
        ├── valid-clone/  valid-spread/
        └── defect-legacy/  defect-precedence/
```

如果想看多文件 React / Next.js 任务示例，可直接浏览 [`suites/realistic-react-skill-comparison/`](./suites/realistic-react-skill-comparison/)。

## 评测轨道

| 轨道 | 当前定位 | 研究的问题 | 主要位置 | 参考指南 |
| --- | --- | --- | --- | --- |
| **自主 Pack 对照（`v2` / `bench`）** | **当前主力方向** | 当 Agent 自主决定是否检索 `lore` 时，安装 Knowledge Pack 是否带来提升？支持 Node.js / Python 等多运行时任务的 `empty-store` vs `pack-installed` 配对容器运行。 | [`incubator/autonomous-pack/`](./incubator/autonomous-pack/)<br>[`src/benchmark/autonomous-pack/`](./src/benchmark/autonomous-pack/) | [完整手册（中文）](./docs/AUTONOMOUS_PACK_BENCHMARK.md)<br>[Quick Guide（EN）](./docs/EVALUATE_YOUR_PACK.md) |
| **真实 React Skill 对比** | 维护中的 pilot | 在多文件 Next.js App Router 仓库任务中，加载固定版本 Vercel React Skill（协议中记作 `G1`）相比基线对照组（`G0`）是否改善结果？当前默认活动集含 3 个 pilot 版本（`workspace-dashboard-rsc-v2`、`team-directory-rsc-payload-v3`、`workspace-invitation-reconciliation-v2`）。 | [`suites/realistic-react-skill-comparison/`](./suites/realistic-react-skill-comparison/) | [Benchmark 协议](./docs/BENCHMARK_PROTOCOL.md)<br>[Pi Runner 契约](./docs/PI_RUNNER.md) |
| **Practice 注入与质量软信号** | 诊断 / 研究轨道 | 定向注入版本化 Practice（`practice-card`、`project-convention/v1` 或源自 Pack 的 `pack-practice-treatment/v1`）对代码结构质量的影响，配合校准探针与可选 `JudgeAgent` 旁路评审报告。 | [`incubator/practice-injection/`](./incubator/practice-injection/)<br>[`src/benchmark/judge/`](./src/benchmark/judge/) | [Practice Benchmark 指南](./docs/PRACTICE_BENCHMARK_GUIDE.md) |
| **早期 React Skill 对比** | 已退休（仅历史重放） | 早期单领域 React 任务夹具，原路径保留以支持重放。 | [`suites/react-skill-comparison/`](./suites/react-skill-comparison/) | [任务生命周期](./docs/TASK_LIFECYCLE.md) |

## 快速开始

### 环境要求

由 `bun run check:runtime` 和 CI 固定校验的运行时版本：

- **Bun `1.4.4`**（[bun.sh](https://bun.sh)）
- **Node.js `26.13.0`**（[nodejs.org](https://nodejs.org)）
- **Docker**（仅在运行自主 Pack 容器化校准/对照或正式 Pi 沙箱时需要）

### 1. 克隆仓库并运行离线校验

本地校验与契约测试完全离线，不需要配置 `.env` 或大模型 API Key。

```sh
git clone https://github.com/lorelum/lorelum-benchmark.git
cd lorelum-benchmark
bun install --frozen-lockfile

# 检查运行时版本、schema、任务快照与核心契约测试
bun run check:runtime
bun run validate
bun run test:contracts:core
```

> **本机 Node 版本不是 `26.13.0`？** 如果只是改文档或跑离线契约校验（例如本机是 Node 22），可以先用 `bun run check:runtime -- --manifest-only` 校验声明一致性，再继续运行 `validate` 与 `test:contracts:core`（均基于 Bun 执行）。

### 2. 离线检查一个自主 Pack v2 任务

命令接收任务目录的绝对路径：

```sh
# macOS / Linux / Git Bash
bun --no-env-file run bench task inspect "$PWD/incubator/autonomous-pack/config-migration-v2"

# Windows PowerShell（绝对路径使用正斜杠）
bun --no-env-file run bench task inspect "$((Get-Location).Path -replace '\\','/')/incubator/autonomous-pack/config-migration-v2"
```

### 3. 常用验证命令

| 命令 | 作用 |
| --- | --- |
| `bun run tooling:install` | 在独立 `tooling/` 目录安装开发期静态检查依赖（`@types/bun`、`oxlint`、`oxfmt`），不改动根目录 `bun.lock`。 |
| `bun run typecheck` / `bun run lint` / `bun run fmt:check` | 对活跃代码范围（`scripts/`、`src/benchmark/autonomous-pack/`）运行 TypeScript 严格检查、`oxlint` 与 `oxfmt` 校验，排除冻结任务夹具。 |
| `bun run test:contracts` | 依次运行核心契约测试（`test:contracts:core`）与 runner 契约测试（`test:contracts:runner`）。 |
| `bun run test:realistic-repo` | 离线校准 `realistic-react-skill-comparison` 的 Next.js App Router 任务（需安装 Playwright Chromium）。 |
| `bun run validate:openspec` | 对所有 OpenSpec 稳定规范（`openspec/specs/`）与活动变更提案（`openspec/changes/`）执行 strict 校验。 |
| `bun run evaluate -- <suite> <task-slug>/v<version>` | 运行指定 suite 任务版本的私有 evaluator。 |

> **真实模型调用需要明确授权与隔离环境。**
> 请勿仅凭快速开始示例发起外部大模型 API 调用。自主 Pack 容器化 pilot 请阅读 [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md)；正式 Pi 基线/Skill（`G0`/`G1`）运行前置条件请阅读 [`docs/FORMAL_SMOKE.md`](./docs/FORMAL_SMOKE.md) 与 [`docs/FORMAL_SANDBOX.md`](./docs/FORMAL_SANDBOX.md)。

## 目录结构

```text
suites/          冻结与 pilot 阶段的正式任务集（每个版本区分 public/ 与 private/）
incubator/       孵化中的候选任务（autonomous-pack/、practice-injection/ 等）
src/benchmark/   校验器、快照工具、evaluator、JudgeAgent、outcome 契约与各类 runner
schemas/         任务、实验计划、verifier 与运行记录的 JSON Schema 契约
treatments/      版本化的实验条件（baseline、固定 Skill、Practice 交付）
environments/    版本化的运行时、依赖锁与容器/沙箱环境声明
openspec/        规格驱动契约：经评审的稳定能力（specs/）与活动变更提案（changes/）
docs/            维护者指南、实验协议与文档导航（建议从 docs/README.md 入手）
tooling/         与沙箱运行锁解耦的开发期静态检查依赖目录（@types/bun、oxlint、oxfmt）
results/records/ 已提交的不可变正式运行记录（正式运行获批前保持为空）
```

完整的目录归属与隔离边界见 [`docs/WORKSPACE_LAYOUT.md`](./docs/WORKSPACE_LAYOUT.md)。

## 文档导航

- **首次参与贡献**：先读 [`CONTRIBUTING.md`](./CONTRIBUTING.md)（使用 AI 编程助手协作时，同时阅读 [`AGENTS.md`](./AGENTS.md)）。
- **维护者文档索引**：[`docs/README.md`](./docs/README.md) 说明每份协议、runner、生命周期与工作流文档的适用范围。
- **自主 Pack 对照（v2）**：[`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md)（完整中文操作手册）与 [`docs/EVALUATE_YOUR_PACK.md`](./docs/EVALUATE_YOUR_PACK.md)（英文四步速览）。
- **任务生命周期与协议**：[`docs/TASK_LIFECYCLE.md`](./docs/TASK_LIFECYCLE.md) 与 [`docs/BENCHMARK_PROTOCOL.md`](./docs/BENCHMARK_PROTOCOL.md)。

## Lorelum 生态

- [`lorelum/lorelum`](https://github.com/lorelum/lorelum) — 核心本地知识检索 CLI（`lore`）与多宿主集成（[文档](https://lorelum.com/zh/docs)）。
- [`lorelum/lorelum-packs`](https://github.com/lorelum/lorelum-packs) — 官方 Knowledge Packs（CC-BY-4.0）。
- [`lorelum/lorelum-judge`](https://github.com/lorelum/lorelum-judge) — 独立的软件工程质量评估 Agent。

## 社区与许可

- **参与贡献**：见 [`CONTRIBUTING.md`](./CONTRIBUTING.md) 与 [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)。
- **讨论与问答**：[Lorelum Discussions](https://github.com/lorelum/lorelum/discussions)。
- **安全报告**：发现安全或隔离漏洞请按 [`SECURITY.md`](./SECURITY.md) 私下报告。
- **开源许可**：[Apache License 2.0](./LICENSE)。
