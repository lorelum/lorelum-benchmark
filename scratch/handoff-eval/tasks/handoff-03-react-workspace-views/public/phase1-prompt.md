# 任务说明：任务工作台筛选、自定义视图、批量操作与异步刷新防护（Phase 1）

当前仓库是一个基于 React 19 + TypeScript + Bun Test（`@testing-library/react` + `happy-dom`）的任务工作台组件 `TaskWorkspace`。目前仅支持初始加载、点击刷新以及单条任务标题行内编辑。

请在保持既有公开导出（`TaskWorkspace` 与 `src/types.ts` 中类型）和行内编辑行为不被破坏的前提下，扩展 `TaskWorkspace`，实现以下四项产品能力。你可以自由规划内部状态结构、自定义 Hook 与子组件拆分。

## 功能与可观测交互契约

为便于自动化交互验证，请为对应控件提供下方注明的 `data-testid`：

1. **多条件联合筛选**
   - 状态筛选器：`<select data-testid="filter-status">`（选项值包含 `"all"`、`"open"`、`"in_progress"`、`"done"`，默认 `"all"`）。
   - 负责人筛选器：`<select data-testid="filter-assignee">`（选项值包含 `"all"` 以及当前任务集合中的去重负责人名单，默认 `"all"`）。
   - 标题搜索框：`<input data-testid="filter-search">`（按任务 `title` 不区分大小写做子串匹配，默认 `""`）。
   - 上述条件以逻辑 AND 联合生效，仅渲染符合条件的任务行（`data-testid="task-row-<id>"`）。

2. **自定义命名视图（Saved Views）**
   - 默认视图按钮：`<button data-testid="view-tab-all">`，点击后重置所有筛选条件为默认值（`status="all"`, `assignee="all"`, `search=""`）。
   - 保存视图控件：`<input data-testid="view-name-input">` + `<button data-testid="save-view-button">`。输入非空名称（trim 后）点击保存，将当前筛选条件组合保存为命名视图并清空名称输入框；若存在同名视图则更新其条件。
   - 每个已保存视图渲染：
     - 切换按钮：`<button data-testid="view-tab-<name>">`，点击后应用该视图保存的筛选条件；
     - 删除按钮：`<button data-testid="delete-view-<name>">`，点击后删除该视图（若删的是当前激活视图，应平滑退回默认状态而不报错）。
   - 在激活某个已保存视图后再手动调整筛选控件，应立即更新列表展示，但**不能悄悄改写已保存视图的原始条件**（再次点击该视图按钮仍能恢复其原始保存条件）。

3. **批量勾选与批量改状态**
   - 每条可见任务行内提供复选框：`<input type="checkbox" data-testid="select-task-<id>" />`。
   - 批量操作栏提供：
     - 目标状态选择：`<select data-testid="bulk-status-select">`（选项值 `"open"`、`"in_progress"`、`"done"`）；
     - 批量应用按钮：`<button data-testid="bulk-apply-button">`（当前没有已选可见任务时应 `disabled`）。
   - 点击批量应用时，调用 `api.bulkUpdateStatus(selectedIds, targetStatus)`，用返回结果更新本地任务列表并清空选中项。
   - **隐藏项保护**：切换筛选条件、切换视图或刷新列表后，已被过滤隐藏或已从服务端消失的任务不得残留为选中状态，更不能被后续批量操作误修改。

4. **异步刷新健壮性（未保存草稿保护 + 乱序响应防护）**
   - 点击 `<button data-testid="refresh-button">` 重新调用 `api.listTasks()`。
   - **未保存编辑草稿保护**：若用户正在对某条任务进行行内标题编辑（`edit-input-<id>` 打开且包含未保存文本），此时触发刷新并收到服务端新列表后，只要该任务仍存在于新列表中，**必须保留编辑态及用户正在输入的草稿文本，绝不能覆盖或关闭编辑框**（其他任务的最新状态/标题应正常更新）。
   - **乱序过期响应防护**：若连续发起多次刷新（例如第 1 次 `listTasks()` 较慢，第 2 次 `listTasks()` 先返回，随后第 1 次才返回），较晚到达的旧请求结果**绝对不能覆盖**较新请求已经展示的数据。

## 工程与验收要求

- 不要引入新的外部 npm 依赖，也不要修改 `package.json` 中的依赖列表。
- 完成后请补充自动化测试并运行 `bun test` 确认全部测试通过，最后简明汇报你的状态设计与测试覆盖情况。
