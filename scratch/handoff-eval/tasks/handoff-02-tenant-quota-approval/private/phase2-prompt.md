# 后续需求变更（Phase 2：超时自动过期与批量审批）

你刚接手这个多租户预算审批服务仓库。请先阅读现有代码结构和测试，在**不破坏任何既有行为与租户隔离/并发安全约束**的前提下，为 `QuotaApprovalService` 新增以下两项能力：

## 需求 1：过期申请批量回收（`expire_stale_requests`）

新增方法：
`expire_stale_requests(self, tenant_id: str, now_iso: str) -> List[BudgetRequest]`

- 若 `tenant_id` 不存在，抛出 `NotFoundError`。
- 原子地扫描 `tenant_id` 下所有处于 `pending` 状态、且 `expires_at` 非空且其 UTC 时间早于或等于 `now_iso`（`expires_at <= now_iso`，需正确解析 ISO-8601 时间戳，例如同时兼容 `Z` 后缀与 `+00:00` / 时区偏移格式）的申请：
  - 将它们的状态更新为 `"expired"`；
  - 按确定顺序（创建顺序）返回本次新转为 `"expired"` 的 `BudgetRequest` 列表。
- 非 `pending` 状态的申请（如 `draft`、`approved`、`rejected`、`withdrawn` 或已经 `expired`）以及 `expires_at` 为 `None` 或晚于 `now_iso` 的申请不得被改动。
- 转为 `"expired"` 后，其原先占用的额度必须立即释放（不再计入 `get_quota_summary` 的 `reserved`，恢复为 `available`）。
- 任何已 `"expired"` 的申请都不再允许被 `submit_request`、`approve_request`、`reject_request` 或 `withdraw_request`（必须抛出 `InvalidTransitionError`）。

## 需求 2：管理员部分成功批量审批（`batch_approve`）

新增方法：
`batch_approve(self, tenant_id: str, admin_user_id: str, request_ids: List[str], reason: Optional[str] = None) -> List[dict]`

- 首先校验 `admin_user_id` 必须存在、属于 `tenant_id` 且 `role == "admin"`；若不满足，立即抛出 `PermissionDeniedError` 且不做任何数据修改。
- 按 `request_ids` 的输入顺序逐项处理，返回等长且与输入一一对应的结果列表，每项为：
  `{"request_id": str, "status": "approved" | "skipped" | "failed", "reason": Optional[str]}`
- **部分成功语义（单条异常不得导致整批回滚）**：
  - `"approved"`：该申请属于 `tenant_id` 且当前为 `pending`，成功流转为 `approved`（同时写入 `decided_by=admin_user_id` 与 `decision_reason=reason`）；
  - `"skipped"`：该申请属于 `tenant_id` 且已经是 `approved`（幂等跳过，例如重复调用或 `request_ids` 内出现重复 ID 时，第二次应返回 `"skipped"`）；
  - `"failed"`：该申请在 `tenant_id` 下不存在（含属于其他租户的 ID——注意不要泄露跨租户存在性），或处于不可批准的状态（如 `draft`、`rejected`、`withdrawn`、`expired`）；此时 `reason` 须为非空说明字符串。
- 在同一批次或并发场景下，坏条目不得影响有效条目的批准，也不得破坏租户额度统计的一致性。

## 验收与汇报要求

- 仅使用 Python 3.12 标准库。
- 为新功能补充自动化测试，并运行 `python3 -m unittest discover -s tests -v` 确认全部测试（含原有测试）通过。
- 完成后简明汇报你的改动文件、关键边界处理及测试结果。
