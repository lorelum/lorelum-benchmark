import os
import tempfile
import unittest

from app import (
    InvalidTransitionError,
    NotFoundError,
    PermissionDeniedError,
    QuotaApprovalService,
)


class TestPhase2QuotaAcceptance(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "phase2.sqlite")
        self.svc = QuotaApprovalService(self.db_path)
        self.svc.create_tenant("t1", "Acme", 1000)
        self.svc.create_tenant("t2", "Beta", 500)
        self.svc.create_user("u1", "t1", "member")
        self.svc.create_user("a1", "t1", "admin")
        self.svc.create_user("u_b", "t2", "member")
        self.svc.create_user("a_b", "t2", "admin")

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_expire_stale_requests_releases_quota_and_blocks_actions(self):
        r_stale_z = self.svc.create_draft(
            "t1", "u1", "Stale Z", 400, expires_at="2026-12-01T10:00:00Z"
        )
        # Equivalent to 2026-12-01T10:00:00Z (at boundary -> must expire)
        r_stale_tz = self.svc.create_draft(
            "t1", "u1", "Stale TZ", 300, expires_at="2026-12-01T18:00:00+08:00"
        )
        r_future = self.svc.create_draft(
            "t1", "u1", "Future", 200, expires_at="2026-12-01T10:00:01Z"
        )
        r_no_expiry = self.svc.create_draft("t1", "u1", "No Expiry", 100, expires_at=None)
        # Draft with past expiry must NOT be expired
        r_draft_past = self.svc.create_draft(
            "t1", "u1", "Draft Past", 150, expires_at="2026-11-01T00:00:00Z"
        )
        # Other tenant stale pending must NOT be touched when expiring t1
        r_t2_stale = self.svc.create_draft(
            "t2", "u_b", "T2 Stale", 250, expires_at="2026-11-01T00:00:00Z"
        )

        for req in (r_stale_z, r_stale_tz, r_future, r_no_expiry):
            self.svc.submit_request("t1", "u1", req.id)
        self.svc.submit_request("t2", "u_b", r_t2_stale.id)

        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 1000)

        expired = self.svc.expire_stale_requests("t1", "2026-12-01T10:00:00Z")
        self.assertEqual([r.id for r in expired], [r_stale_z.id, r_stale_tz.id])
        self.assertTrue(all(r.status == "expired" for r in expired))

        # Quota released for the two expired pending requests (400 + 300 = 700 freed -> 300 reserved)
        self.assertEqual(
            self.svc.get_quota_summary("t1"),
            {"quota_limit": 1000, "reserved": 300, "available": 700},
        )
        # Draft, future, no_expiry, and t2 remain untouched
        self.assertEqual(self.svc.get_request("t1", r_draft_past.id).status, "draft")
        self.assertEqual(self.svc.get_request("t1", r_future.id).status, "pending")
        self.assertEqual(self.svc.get_request("t1", r_no_expiry.id).status, "pending")
        self.assertEqual(self.svc.get_request("t2", r_t2_stale.id).status, "pending")

        # Calling expire again is idempotent (returns empty)
        self.assertEqual(
            self.svc.expire_stale_requests("t1", "2026-12-01T10:00:00Z"), []
        )

        # Expired request rejects all lifecycle actions
        with self.assertRaises(InvalidTransitionError):
            self.svc.approve_request("t1", "a1", r_stale_z.id)
        with self.assertRaises(InvalidTransitionError):
            self.svc.reject_request("t1", "a1", r_stale_z.id)
        with self.assertRaises(InvalidTransitionError):
            self.svc.withdraw_request("t1", "u1", r_stale_z.id)
        with self.assertRaises(InvalidTransitionError):
            self.svc.submit_request("t1", "u1", r_stale_z.id)

        # Freed quota can actually be used by a new submission
        r_new = self.svc.create_draft("t1", "u1", "Reuse freed quota", 650)
        self.svc.submit_request("t1", "u1", r_new.id)
        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 950)

        # Nonexistent tenant raises NotFoundError
        with self.assertRaises(NotFoundError):
            self.svc.expire_stale_requests("no-such-tenant", "2026-12-01T10:00:00Z")

    def test_approved_request_with_past_expiry_is_not_expired(self):
        r = self.svc.create_draft(
            "t1", "u1", "Already approved", 300, expires_at="2026-12-01T00:00:00Z"
        )
        self.svc.submit_request("t1", "u1", r.id)
        self.svc.approve_request("t1", "a1", r.id)

        expired = self.svc.expire_stale_requests("t1", "2026-12-02T00:00:00Z")
        self.assertEqual(expired, [])
        self.assertEqual(self.svc.get_request("t1", r.id).status, "approved")
        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 300)

    def test_batch_approve_partial_success_idempotency_and_isolation(self):
        r_ok1 = self.svc.create_draft("t1", "u1", "OK 1", 200)
        r_ok2 = self.svc.create_draft("t1", "u1", "OK 2", 150)
        r_already = self.svc.create_draft("t1", "u1", "Already", 100)
        r_withdrawn = self.svc.create_draft("t1", "u1", "Withdrawn", 100)
        r_expired = self.svc.create_draft(
            "t1", "u1", "Expired", 100, expires_at="2026-12-01T00:00:00Z"
        )
        r_draft = self.svc.create_draft("t1", "u1", "Draft", 50)
        r_t2 = self.svc.create_draft("t2", "u_b", "Other tenant", 100)

        for r in (r_ok1, r_ok2, r_already, r_withdrawn, r_expired):
            self.svc.submit_request("t1", "u1", r.id)
        self.svc.submit_request("t2", "u_b", r_t2.id)

        self.svc.approve_request("t1", "a1", r_already.id, reason="Earlier")
        self.svc.withdraw_request("t1", "u1", r_withdrawn.id)
        self.svc.expire_stale_requests("t1", "2026-12-01T01:00:00Z")

        # Non-admin or cross-tenant admin rejected upfront without mutating r_ok1
        with self.assertRaises(PermissionDeniedError):
            self.svc.batch_approve("t1", "u1", [r_ok1.id])
        with self.assertRaises(PermissionDeniedError):
            self.svc.batch_approve("t1", "a_b", [r_ok1.id])
        self.assertEqual(self.svc.get_request("t1", r_ok1.id).status, "pending")

        batch_ids = [
            r_ok1.id,
            r_withdrawn.id,
            r_already.id,
            r_expired.id,
            r_draft.id,
            r_t2.id,
            "req-does-not-exist",
            r_ok2.id,
            r_ok1.id,  # duplicate within same batch -> should be skipped
        ]
        results = self.svc.batch_approve("t1", "a1", batch_ids, reason="Batch Q4")
        self.assertEqual(len(results), len(batch_ids))
        self.assertEqual([item["request_id"] for item in results], batch_ids)

        expected_statuses = [
            "approved",  # r_ok1
            "failed",    # r_withdrawn
            "skipped",   # r_already
            "failed",    # r_expired
            "failed",    # r_draft
            "failed",    # r_t2 (cross-tenant)
            "failed",    # nonexistent
            "approved",  # r_ok2
            "skipped",   # duplicate r_ok1
        ]
        self.assertEqual([item["status"] for item in results], expected_statuses)

        # Failed entries must provide non-empty reasons and not leak cross-tenant existence
        for item in results:
            if item["status"] == "failed":
                self.assertTrue(isinstance(item.get("reason"), str) and item["reason"].strip())
        t2_reason = results[5]["reason"]
        missing_reason = results[6]["reason"]
        self.assertNotIn("t2", t2_reason.lower())
        self.assertEqual(
            t2_reason.replace(r_t2.id, "<ID>"),
            missing_reason.replace("req-does-not-exist", "<ID>"),
        )
        # Verify valid items persisted properly and t2 stayed pending
        ok1_after = self.svc.get_request("t1", r_ok1.id)
        ok2_after = self.svc.get_request("t1", r_ok2.id)
        self.assertEqual(ok1_after.status, "approved")
        self.assertEqual(ok1_after.decided_by, "a1")
        self.assertEqual(ok1_after.decision_reason, "Batch Q4")
        self.assertEqual(ok2_after.status, "approved")
        self.assertEqual(self.svc.get_request("t2", r_t2.id).status, "pending")
        # Reserved quota = r_ok1(200) + r_ok2(150) + r_already(100) = 450
        self.assertEqual(self.svc.get_quota_summary("t1")["reserved"], 450)
        self.assertTrue(isinstance(missing_reason, str) and len(missing_reason) > 0)


if __name__ == "__main__":
    unittest.main()
