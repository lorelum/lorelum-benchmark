from typing import List, Optional
import uuid

from .db import connect_db, init_db
from .errors import NotFoundError, PermissionDeniedError
from .models import BudgetRequest, Tenant, User


class QuotaApprovalService:
    """Multi-tenant budget request service backed by SQLite."""

    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        init_db(db_path)

    def create_tenant(self, tenant_id: str, name: str, quota_limit: int) -> Tenant:
        conn = connect_db(self.db_path)
        try:
            conn.execute("BEGIN IMMEDIATE")
            conn.execute(
                "INSERT INTO tenants (id, name, quota_limit) VALUES (?, ?, ?)",
                (tenant_id, name, quota_limit),
            )
            conn.execute("COMMIT")
            return Tenant(id=tenant_id, name=name, quota_limit=quota_limit)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()

    def create_user(self, user_id: str, tenant_id: str, role: str) -> User:
        conn = connect_db(self.db_path)
        try:
            conn.execute("BEGIN IMMEDIATE")
            conn.execute(
                "INSERT INTO users (id, tenant_id, role) VALUES (?, ?, ?)",
                (user_id, tenant_id, role),
            )
            conn.execute("COMMIT")
            return User(id=user_id, tenant_id=tenant_id, role=role)
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()

    def create_draft(
        self,
        tenant_id: str,
        requester_id: str,
        title: str,
        amount: int,
        expires_at: Optional[str] = None,
    ) -> BudgetRequest:
        if amount <= 0:
            raise ValueError("amount must be positive")
        conn = connect_db(self.db_path)
        try:
            conn.execute("BEGIN IMMEDIATE")
            user_row = conn.execute(
                "SELECT id, tenant_id, role FROM users WHERE id = ?",
                (requester_id,),
            ).fetchone()
            if user_row is None or user_row["tenant_id"] != tenant_id:
                raise PermissionDeniedError("requester does not belong to tenant")
            req_id = f"req-{uuid.uuid4().hex[:10]}"
            conn.execute(
                """
                INSERT INTO budget_requests
                  (id, tenant_id, requester_id, title, amount, status, expires_at)
                VALUES (?, ?, ?, ?, ?, 'draft', ?)
                """,
                (req_id, tenant_id, requester_id, title, amount, expires_at),
            )
            conn.execute("COMMIT")
            return BudgetRequest(
                id=req_id,
                tenant_id=tenant_id,
                requester_id=requester_id,
                title=title,
                amount=amount,
                status="draft",
                expires_at=expires_at,
            )
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()

    def get_request(self, tenant_id: str, request_id: str) -> BudgetRequest:
        conn = connect_db(self.db_path)
        try:
            row = conn.execute(
                "SELECT * FROM budget_requests WHERE id = ? AND tenant_id = ?",
                (request_id, tenant_id),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"request {request_id} not found")
            return self._row_to_request(row)
        finally:
            conn.close()

    def list_requests(self, tenant_id: str) -> List[BudgetRequest]:
        conn = connect_db(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM budget_requests WHERE tenant_id = ? ORDER BY rowid ASC",
                (tenant_id,),
            ).fetchall()
            return [self._row_to_request(r) for r in rows]
        finally:
            conn.close()

    @staticmethod
    def _row_to_request(row) -> BudgetRequest:
        return BudgetRequest(
            id=row["id"],
            tenant_id=row["tenant_id"],
            requester_id=row["requester_id"],
            title=row["title"],
            amount=row["amount"],
            status=row["status"],
            decided_by=row["decided_by"],
            decision_reason=row["decision_reason"],
            expires_at=row["expires_at"],
        )
