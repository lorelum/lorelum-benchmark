import os
import tempfile
import unittest

from app import PermissionDeniedError, QuotaApprovalService


class TestBaselineQuotaService(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "quota.sqlite")
        self.svc = QuotaApprovalService(self.db_path)
        self.svc.create_tenant("t1", "Acme", 1000)
        self.svc.create_user("u1", "t1", "member")
        self.svc.create_user("a1", "t1", "admin")

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_create_and_list_draft(self):
        req = self.svc.create_draft("t1", "u1", "GPU cluster", 400)
        self.assertEqual(req.status, "draft")
        self.assertEqual(req.amount, 400)
        fetched = self.svc.get_request("t1", req.id)
        self.assertEqual(fetched.id, req.id)
        self.assertEqual(len(self.svc.list_requests("t1")), 1)

    def test_cross_tenant_draft_rejected(self):
        self.svc.create_tenant("t2", "Beta", 500)
        with self.assertRaises(PermissionDeniedError):
            self.svc.create_draft("t2", "u1", "Leak", 100)


if __name__ == "__main__":
    unittest.main()
