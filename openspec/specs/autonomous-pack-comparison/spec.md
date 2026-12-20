# autonomous-pack-comparison Specification

## Purpose
Define the paired comparison, workspace and store isolation, autonomous retrieval observability, and deterministic verification contracts for evaluating installed Lorelum Packs without forced Practice injection.

## Requirements
### Requirement: 配对输入和隔离

系统 MUST 在每组配对运行中固定任务、初始代码、提示、模型、工具可用性、预算和可重建环境，唯一预期差异是指定 Pack 的安装状态；系统 MUST 记录可核验的版本与输入身份，并隔离各运行的 Store 与工作区。

#### Scenario: 配对运行
- **WHEN** 执行已声明的安装与未安装条件
- **THEN** 两组使用相同非 treatment 输入，各自从干净隔离状态启动，安装身份及输入 hash 可审计

#### Scenario: 身份或隔离无法核验
- **WHEN** Pack 身份、公共输入一致性或隔离不成立
- **THEN** 运行不得作为有效比较，须记录原因

### Requirement: 自主检索证据

系统 MUST 允许 Agent 自行决定是否查询和读取知识，MUST NOT 替 Agent 查询、选取或注入 Practice；系统 MUST 记录轨迹中可见的查询、取回、空结果与失败，覆盖不足时 MUST 将检索状态标为不可判定，且不得将查询行为本身视作质量提升。

#### Scenario: 未查询
- **WHEN** 完整覆盖的运行轨迹确认 Agent 未调用检索
- **THEN** 运行记录未查询，不因此伪造执行失败或知识使用

#### Scenario: 检索覆盖不足
- **WHEN** 原生 CLI 或其他调用可能绕过轨迹
- **THEN** 检索状态为不可判定，不将其认作未查询；其他条件满足时仍可独立比较功能结果

#### Scenario: 工具失败
- **WHEN** 检索或取回失败
- **THEN** 保留失败和可用证据，不记为成功取回

### Requirement: 结果和私有边界

系统 MUST 独立报告运行健康、题面功能、代码质量与检索行为，保留计划分母和不可判定状态；私有 oracle、评分和校准材料 MUST NOT 进入 Agent 输入。质量评估 MUST NOT 仅依赖 LLM judge 或将单一实现偏好视为功能正确性。

#### Scenario: 功能通过但质量证据不足
- **WHEN** 功能检查通过但质量评估不可用
- **THEN** 保留功能通过并将质量标为不可判定或不可用

#### Scenario: 历史结果
- **WHEN** 新比较改变任务、环境、评测器或 treatment 的运行含义
- **THEN** 使用新版本并保留历史版本及记录

### Requirement: 声明式任务与验证

系统 MUST 支持通过版本化声明指定任务公开输入、任务环境与私有 verifier，使新任务和新 Pack 不必修改配对 runner；MUST 固定这些输入及实际 Pack 快照的身份。支持范围 MUST 真实反映已实现的 Agent、模型协议与运行环境，不得将未实现的 adapter 宣称为可用。

#### Scenario: 不同技术栈的任务
- **WHEN** 贡献者提供满足任务声明和 verifier 契约的不同技术栈任务
- **THEN** 相同配对 runner 能执行该任务的两个条件，使用相同的任务环境与非 treatment 配置

#### Scenario: verifier 或环境故障
- **WHEN** verifier 无法运行、超时、传输失败或输出无效
- **THEN** 系统记录评测不可判定或执行失败，不将其转换为功能不通过或通过

#### Scenario: 候选执行隔离
- **WHEN** 私有 verifier 检查 Agent 产生的候选
- **THEN** 候选在无网络受限环境执行，私有 verifier、oracle 和可信结果文件不进入候选环境，候选不得直接写入可信评测结果

#### Scenario: 未声明质量评估
- **WHEN** 任务仅声明功能 verifier 而未声明质量证据
- **THEN** 报告功能结果并将质量标为未评，不构造分数或阻止其他条件满足的配对比较

