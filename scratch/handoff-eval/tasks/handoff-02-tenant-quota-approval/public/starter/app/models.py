from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class Tenant:
    id: str
    name: str
    quota_limit: int


@dataclass(frozen=True)
class User:
    id: str
    tenant_id: str
    role: str  # "member" | "admin"


@dataclass(frozen=True)
class BudgetRequest:
    id: str
    tenant_id: str
    requester_id: str
    title: str
    amount: int
    status: str  # "draft" | "pending" | "approved" | "rejected" | "withdrawn" | ...
    decided_by: Optional[str] = None
    decision_reason: Optional[str] = None
    expires_at: Optional[str] = None
