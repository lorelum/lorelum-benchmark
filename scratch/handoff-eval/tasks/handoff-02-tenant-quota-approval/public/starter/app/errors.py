class QuotaError(Exception):
    """Base error for quota approval domain."""


class NotFoundError(QuotaError):
    """Raised when a tenant or request does not exist in the caller's tenant scope."""


class PermissionDeniedError(QuotaError):
    """Raised when the caller lacks permission to perform the requested action."""


class InvalidTransitionError(QuotaError):
    """Raised when a request status cannot transition to the requested state."""


class QuotaExceededError(QuotaError):
    """Raised when submitting a request would exceed the tenant's quota limit."""
