<p align="center">
  <h1 align="center">Lorelum Benchmark</h1>
  <p align="center">用于可复现地衡量工程知识（Knowledge Packs / Practices / Skills）对 AI 编程 Agent 真实效果的评测框架、任务集与契约仓库。</p>
  <p align="center">
    <a href="./LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache--2.0-blue"></a>
    <a href="https://github.com/lorelum/lorelum-benchmark/actions/workflows/validate.yml"><img alt="Validate CI" src="https://github.com/lorelum/lorelum-benchmark/actions/workflows/validate.yml/badge.svg"></a>
    <a href="./CONTRIBUTING.md"><img alt="欢迎贡献" src="https://img.shields.io/badge/contributions-welcome-brightgreen"></a>
  </p>
  <p align="center">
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
- **可复现的评测执行器**：包括容器化的自主 Pack 对照框架（`v2`，`bun run bench`）与正式 Pi v2 执行器，固定运行时版本、任务快照与网络出站隔离策略。
- **机器可读的评测契约**：通过 `schemas/` 与 `openspec/specs/` 明确拆分运行健康度、功能语义硬门槛与工程质量软信号。

## 核心设计原则

1. **公开与私有严格隔离**：Agent 只能看到 `public/task.md`、`public/starter/` 及当前实验条件声明的 `treatment`。私有 evaluator、oracle、校准缺陷与 rubric 绝不进入 Agent 工作区或模型提示词。
2. **功能正确性与质量软信号分离**：任务是否完成仅由对外可观察的功能验收决定（`semantic: pass | fail | not-run`）。运行健康度（`evaluated` / `execution-failed` / `indeterminate`）与代码质量软信号（探针或可选 `JudgeAgent` sidecar）独立报告，不引入隐藏加权总分。
3. **版本冻结与完整溯源**：一旦某个任务版本已有运行记录，就永久冻结不可修改；需要修正时必须创建 `v<N+1>`，历史退休版本仍保留在原路径以支持显式重放。
4. **自主 Pack 对照不强制检索**：在自主 Pack 评测中，`empty-store` 与 `pack-installed` 两组共享完全相同的提示词、工具和预算，由 Agent 自主决定是否调用 Lorelum 检索。

## 评测轨道

| 轨道 | 研究的问题 | 主要位置 | 参考指南 |
| --- | --- | --- | --- |
| **自主 Pack 对照（`v2` / `bench`）** | 当 Agent 自主决定是否检索 `lore` 时，安装 Knowledge Pack 是否带来提升？支持 Node.js / Python 等多运行时任务的 `empty-store` vs `pack-installed` 配对容器运行。 | [`incubator/autonomous-pack/`](./incubator/autonomous-pack/)<br>[`src/benchmark/autonomous-pack/`](./src/benchmark/autonomous-pack/) | [自主 Pack 对照指南](./docs/AUTONOMOUS_PACK_BENCHMARK.md) |
| **真实 React Skill 对比** | 在多文件 Next.js App Router 仓库任务中，固定版本的 Vercel React Skill（`G1`）相比基线（`G0`）是否改善结果？当前默认活动集含 3 个 pilot 版本（`workspace-dashboard-rsc-v2`、`team-directory-rsc-payload-v3`、`workspace-invitation-reconciliation-v2`）。 | [`suites/realistic-react-skill-comparison/`](./suites/realistic-react-skill-comparison/) | [Benchmark 协议](./docs/BENCHMARK_PROTOCOL.md)<br>[Pi Runner 契约](./docs/PI_RUNNER.md) |
| **Practice 注入与质量软信号** | 定向注入版本化 Practice（`practice-card`、`project-convention/v1` 或源自 Pack 的 `pack-practice-treatment/v1`）对代码结构质量的影响，配合校准探针与可选 `JudgeAgent` sidecar 评估。 | [`incubator/practice-injection/`](./incubator/practice-injection/)<br>[`src/benchmark/judge/`](./src/benchmark/judge/) | [Practice Benchmark 指南](./docs/PRACTICE_BENCHMARK_GUIDE.md) |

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

### 2. 离线检查一个自主 Pack v2 任务

```sh
# 校验任务契约、public/private 边界与私有 verifier 声明
bun --no-env-file run bench task inspect "$PWD/incubator/autonomous-pack/config-migration-v2"
```

### 3. 常用验证命令

| 命令 | 作用 |
| --- | --- |
| `bun run test:contracts` | 依次运行核心契约测试（`test:contracts:core`）与 runner 契约测试（`test:contracts:runner`）。 |
| `bun run test:realistic-repo` | 离线校准 `realistic-react-skill-comparison` 的 Next.js App Router 任务（需安装 Playwright Chromium）。 |
| `bun run validate:openspec` | 对所有 OpenSpec 稳定规范与活动变更执行 strict 校验。 |
| `bun run evaluate -- <suite> <task-slug>/v<version>` | 运行指定 suite 任务版本的私有 evaluator。 |

> **真实模型调用需要明确授权与隔离环境。**
> 请勿仅凭快速开始示例发起外部大模型 API 调用。自主 Pack 容器化 pilot 请阅读 [`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md)；正式 Pi G0/G1 运行前置条件请阅读 [`docs/FORMAL_SMOKE.md`](./docs/FORMAL_SMOKE.md) 与 [`docs/FORMAL_SANDBOX.md`](./docs/FORMAL_SANDBOX.md)。

## 目录结构

```text
suites/          冻结与 pilot 阶段的正式任务集（每个版本区分 public/ 与 private/）
incubator/       孵化中的候选任务（autonomous-pack/、practice-injection/ 等）
src/benchmark/   校验器、快照工具、evaluator、JudgeAgent、outcome 契约与各类 runner
schemas/         任务、实验计划、verifier 与运行记录的 JSON Schema 契约
treatments/      版本化的实验条件（baseline、固定 Skill、Practice 交付）
environments/    版本化的运行时、依赖锁与容器/沙箱环境声明
openspec/        经评审的稳定 capability（specs/）与活动变更提案（changes/）
docs/            维护者指南、实验协议与文档导航（建议从 docs/README.md 入手）
results/records/ 已提交的不可变正式运行记录（正式运行获批前保持为空）
```

完整的目录归属与隔离边界见 [`docs/WORKSPACE_LAYOUT.md`](./docs/WORKSPACE_LAYOUT.md)。

## 文档导航

- **首次参与贡献**：先读 [`CONTRIBUTING.md`](./CONTRIBUTING.md)（使用 AI 编程助手协作时，同时阅读 [`AGENTS.md`](./AGENTS.md)）。
- **维护者文档索引**：[`docs/README.md`](./docs/README.md) 说明每份协议、runner、生命周期与工作流文档的适用范围。
- **自主 Pack 对照（v2）**：[`docs/AUTONOMOUS_PACK_BENCHMARK.md`](./docs/AUTONOMOUS_PACK_BENCHMARK.md) — 任务编写、镜像构建、索引准备、配对运行与受控交接包。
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
