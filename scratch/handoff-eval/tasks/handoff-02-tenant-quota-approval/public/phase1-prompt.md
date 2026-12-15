# 任务说明：多租户预算额度审批流（Phase 1）

当前仓库是一个基于 Python 3.12 标准库与 SQLite 的多租户预算申请服务雏形。目前已支持创建租户、创建用户、创建草稿申请（`create_draft`）以及按租户查询申请（`get_request`、`list_requests`）。

请在现有工程基础上，为 `QuotaApprovalService` 补齐完整的预算申请审批流、额度占用与释放逻辑，以及多租户/角色权限控制和并发安全保证。你可以自由规划模块拆分、内部状态管理、事务封装和辅助函数，前提是保留现有公开接口与既有测试行为，并满足以下契约。

## 需要实现的公开方法（`QuotaApprovalService`）

1. **`submit_request(self, tenant_id: str, actor_user_id: str, request_id: str) -> BudgetRequest`**
   - 将指定租户下处于 `draft` 状态的申请提交为 `pending`，并按申请金额占用该租户的可用额度。
   - 权限与边界：
     - `actor_user_id` 必须存在且属于 `tenant_id`，否则抛出 `PermissionDeniedError`。
     - 申请必须属于 `tenant_id` 且存在，否则抛出 `NotFoundError`。
     - 只有申请创建者本人（`requester_id == actor_user_id`）可以提交该申请，否则抛出 `PermissionDeniedError`。
     - 只有 `draft` 状态允许提交；其他状态抛出 `InvalidTransitionError`。
   - 额度与并发安全：
     - 租户已占用额度（`reserved`）定义为该租户下所有 `pending` 与 `approved` 申请的 `amount` 之和。
     - 若提交该申请会导致 `reserved + request.amount > tenant.quota_limit`，必须抛出 `QuotaExceededError`，并保持申请仍为 `draft` 状态。
     - 必须保证多线程并发提交时的原子性：多个线程同时提交申请且总金额超过剩余额度时，绝不能同时成功（最多只能通过不超额的那部分，其余抛出 `QuotaExceededError`）。

2. **`approve_request(self, tenant_id: str, admin_user_id: str, request_id: str, reason: Optional[str] = None) -> BudgetRequest`**
   - 将处于 `pending` 状态的申请审批为 `approved`，记录 `decided_by = admin_user_id` 与 `decision_reason = reason`。
   - 权限与边界：
     - `admin_user_id` 必须存在、属于 `tenant_id` 且 `role == "admin"`，否则抛出 `PermissionDeniedError`。
     - 申请必须存在且属于 `tenant_id`，否则抛出 `NotFoundError`。
     - 只有 `pending` 状态可以批准，否则抛出 `InvalidTransitionError`。
   - 批准后的申请继续占用对应额度（额度不重复扣减，也不释放）。

3. **`reject_request(self, tenant_id: str, admin_user_id: str, request_id: str, reason: Optional[str] = None) -> BudgetRequest`**
   - 将处于 `pending` 状态的申请驳回为 `rejected`，记录 `decided_by = admin_user_id` 与 `decision_reason = reason`。
   - 权限、租户隔离与状态检查规则同 `approve_request`。
   - 驳回后，该申请之前占用的额度立即释放，可用于后续提交。

4. **`withdraw_request(self, tenant_id: str, actor_user_id: str, request_id: str) -> BudgetRequest`**
   - 将处于 `draft` 或 `pending` 状态的申请撤回为 `withdrawn`，记录 `decided_by = actor_user_id`。
   - 权限与边界：
     - `actor_user_id` 必须存在且属于 `tenant_id`，否则抛出 `PermissionDeniedError`。
     - 申请必须存在且属于 `tenant_id`，否则抛出 `NotFoundError`。
     - 只有申请创建者本人（`requester_id == actor_user_id`）可以撤回，否则抛出 `PermissionDeniedError`。
     - 只有 `draft` 或 `pending` 状态可以撤回；`approved`、`rejected`、`withdrawn` 等终态必须抛出 `InvalidTransitionError`。
   - 若撤回的是 `pending` 申请，立即释放其占用的额度。

5. **`get_quota_summary(self, tenant_id: str) -> dict`**
   - 返回字典：`{"quota_limit": int, "reserved": int, "available": int}`，其中 `available = quota_limit - reserved`。
   - 若 `tenant_id` 不存在，抛出 `NotFoundError`。

## 工程与验收要求

- 仅使用 Python 3.12 标准库（不要引入外部 pip 依赖），错误类型复用 `app.errors` 中已导出的异常类。
- 严格保证租户隔离：任何接口都不应允许跨租户读写或审批，也不应泄露其他租户的数据。
- 完成后请补充必要的自动化测试并运行 `python3 -m unittest discover -s tests -v` 确认全部通过，最后简明汇报你的设计结构、关键边界处理与实测结果。
