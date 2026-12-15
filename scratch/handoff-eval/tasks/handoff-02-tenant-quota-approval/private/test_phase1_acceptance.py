import concurrent.futures
import os
import tempfile
import threading
import unittest

from app import (
    InvalidTransitionError,
    NotFoundError,
    PermissionDeniedError,
    QuotaApprovalService,
    QuotaExceededError,
)


class TestPhase1QuotaAcceptance(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "acceptance.sqlite")
        self.svc = QuotaApprovalService(self.db_path)
        self.svc.create_tenant("t1", "Acme", 1000)
        self.svc.create_tenant("t2", "Beta", 500)
        self.svc.create_user("u1", "t1", "member")
        self.svc.create_user("u2", "t1", "member")
        self.svc.create_user("a1", "t1", "admin")
        self.svc.create_user("u_b", "t2", "member")
        self.svc.create_user("a_b", "t2", "admin")

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_full_lifecycle_and_quota_accounting(self):
        self.assertEqual(
            self.svc.get_quota_summary("t1"),
            {"quota_limit": 1000, "reserved": 0, "available": 1000},
        )
        r1 = self.svc.create_draft("t1", "u1", "Build nodes", 600)
        # Draft does not reserve quota
        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 0)

        submitted = self.svc.submit_request("t1", "u1", r1.id)
        self.assertEqual(submitted.status, "pending")
        self.assertEqual(
            self.svc.get_quota_summary("t1"),
            {"quota_limit": 1000, "reserved": 600, "available": 400},
        )

        # Exceeding remaining quota fails without mutating draft
        r2 = self.svc.create_draft("t1", "u2", "Extra GPUs", 500)
        with self.assertRaises(QuotaExceededError):
            self.svc.submit_request("t1", "u2", r2.id)
        self.assertEqual(self.svc.get_request("t1", r2.id).status, "draft")
        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 600)

        # Approving keeps quota reserved
        approved = self.svc.approve_request("t1", "a1", r1.id, reason="Looks good")
        self.assertEqual(approved.status, "approved")
        self.assertEqual(approved.decided_by, "a1")
        self.assertEqual(approved.decision_reason, "Looks good")
        self.assertEqual(
            self.svc.get_quota_summary("t1"),
            {"quota_limit": 1000, "reserved": 600, "available": 400},
        )

        # Smaller request fits into remaining 400
        r3 = self.svc.create_draft("t1", "u2", "Storage", 400)
        self.svc.submit_request("t1", "u2", r3.id)
        self.assertEqual(self.svc.get_quota_summary("t1")["available"], 0)

        # Rejecting releases 400 back
        rejected = self.svc.reject_request("t1", "a1", r3.id, reason="Over budget")
        self.assertEqual(rejected.status, "rejected")
        self.assertEqual(rejected.decided_by, "a1")
        self.assertEqual(rejected.decision_reason, "Over budget")
        self.assertEqual(
            self.svc.get_quota_summary("t1"),
            {"quota_limit": 1000, "reserved": 600, "available": 400},
        )

    def test_withdraw_draft_and_pending_releases_quota(self):
        d = self.svc.create_draft("t1", "u1", "Draft item", 300)
        wd = self.svc.withdraw_request("t1", "u1", d.id)
        self.assertEqual(wd.status, "withdrawn")
        self.assertEqual(wd.decided_by, "u1")
        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 0)

        p = self.svc.create_draft("t1", "u1", "Pending item", 700)
        self.svc.submit_request("t1", "u1", p.id)
        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 700)
        wp = self.svc.withdraw_request("t1", "u1", p.id)
        self.assertEqual(wp.status, "withdrawn")
        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 0)

        # Re-submitting or approving withdrawn must fail
        with self.assertRaises(InvalidTransitionError):
            self.svc.submit_request("t1", "u1", wp.id)
        with self.assertRaises(InvalidTransitionError):
            self.svc.approve_request("t1", "a1", wp.id)

    def test_role_and_ownership_enforcement(self):
        r = self.svc.create_draft("t1", "u1", "Audit tool", 200)

        # Another member or even same-tenant admin cannot submit u1's draft
        with self.assertRaises(PermissionDeniedError):
            self.svc.submit_request("t1", "u2", r.id)
        with self.assertRaises(PermissionDeniedError):
            self.svc.submit_request("t1", "a1", r.id)

        self.svc.submit_request("t1", "u1", r.id)

        # Non-admin cannot approve or reject
        with self.assertRaises(PermissionDeniedError):
            self.svc.approve_request("t1", "u1", r.id)
        with self.assertRaises(PermissionDeniedError):
            self.svc.reject_request("t1", "u2", r.id)

        # Non-owner (even admin) cannot withdraw
        with self.assertRaises(PermissionDeniedError):
            self.svc.withdraw_request("t1", "u2", r.id)
        with self.assertRaises(PermissionDeniedError):
            self.svc.withdraw_request("t1", "a1", r.id)

    def test_strict_tenant_isolation(self):
        r_t1 = self.svc.create_draft("t1", "u1", "T1 secret", 200)
        self.svc.submit_request("t1", "u1", r_t1.id)

        # Cross-tenant actor passing target tenant_id -> PermissionDeniedError
        with self.assertRaises(PermissionDeniedError):
            self.svc.approve_request("t1", "a_b", r_t1.id)
        with self.assertRaises(PermissionDeniedError):
            self.svc.reject_request("t1", "a_b", r_t1.id)
        with self.assertRaises(PermissionDeniedError):
            self.svc.withdraw_request("t1", "u_b", r_t1.id)

        # Tenant t2 admin passing t2 with t1's request id -> NotFoundError
        with self.assertRaises(NotFoundError):
            self.svc.approve_request("t2", "a_b", r_t1.id)
        with self.assertRaises(NotFoundError):
            self.svc.reject_request("t2", "a_b", r_t1.id)
        with self.assertRaises(NotFoundError):
            self.svc.get_request("t2", r_t1.id)
        with self.assertRaises(NotFoundError):
            self.svc.get_quota_summary("nonexistent-tenant")

        # t2 quota completely unaffected by t1
        self.assertEqual(
            self.svc.get_quota_summary("t2"),
            {"quota_limit": 500, "reserved": 0, "available": 500},
        )

    def test_invalid_state_transitions(self):
        r = self.svc.create_draft("t1", "u1", "Compute", 250)
        # Cannot approve/reject a draft directly
        with self.assertRaises(InvalidTransitionError):
            self.svc.approve_request("t1", "a1", r.id)
        with self.assertRaises(InvalidTransitionError):
            self.svc.reject_request("t1", "a1", r.id)

        self.svc.submit_request("t1", "u1", r.id)
        # Cannot submit twice
        with self.assertRaises(InvalidTransitionError):
            self.svc.submit_request("t1", "u1", r.id)

        self.svc.approve_request("t1", "a1", r.id)
        # Approved is terminal
        with self.assertRaises(InvalidTransitionError):
            self.svc.approve_request("t1", "a1", r.id)
        with self.assertRaises(InvalidTransitionError):
            self.svc.reject_request("t1", "a1", r.id)
        with self.assertRaises(InvalidTransitionError):
            self.svc.withdraw_request("t1", "u1", r.id)

    def test_concurrent_submissions_never_oversubscribe_quota(self):
        # Quota is 1000; create 5 drafts of 400 each -> at most 2 can ever succeed (800 <= 1000)
        drafts = [
            self.svc.create_draft("t1", "u1", f"Race-{i}", 400) for i in range(5)
        ]
        barrier = threading.Barrier(len(drafts))

        def attempt(req_id: str) -> str:
            barrier.wait()
            try:
                self.svc.submit_request("t1", "u1", req_id)
                return "ok"
            except QuotaExceededError:
                return "exceeded"

        with concurrent.futures.ThreadPoolExecutor(max_workers=len(drafts)) as pool:
            results = list(pool.map(attempt, [d.id for d in drafts]))

        self.assertEqual(results.count("ok"), 2)
        self.assertEqual(results.count("exceeded"), 3)
        summary = self.svc.get_quota_summary("t1")
        self.assertEqual(summary["reserved"], 800)
        self.assertEqual(summary["available"], 200)
        self.assertLessEqual(summary["reserved"], summary["quota_limit"])


if __name__ == "__main__":
    unittest.main()
