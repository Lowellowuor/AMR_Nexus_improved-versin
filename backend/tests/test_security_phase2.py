"""Phase 2 security tests: RFC 6238 TOTP MFA, emergency break-glass, and notification SSRF guards."""

from __future__ import annotations

import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Any

_TMP_DIR = tempfile.TemporaryDirectory(prefix="amr_sec_p2_")
_DB_PATH = Path(_TMP_DIR.name) / "sec_p2.db"
_BACKUP_DIR = Path(_TMP_DIR.name) / "backups"

os.environ["AMR_ENV"] = "development"
os.environ["AMR_SEED_DEMO_DATA"] = "true"
os.environ["AMR_DB_PATH"] = str(_DB_PATH)
os.environ["AMR_BACKUP_DIR"] = str(_BACKUP_DIR)
os.environ["AMR_JWT_SECRET"] = "jwt_secret_phase2_testing_only_0123456789abcdef"
os.environ["AMR_PSEUDONYM_KEY"] = "pseudo_key_phase2_testing_only_fedcba9876543210"

from backend.db import db_manager  # noqa: E402
from backend.main import AmrRequestHandler  # noqa: E402
from backend.security import totp_code_for_time  # noqa: E402
from backend.services.notifications import _is_safe_webhook_url  # noqa: E402


class Phase2SecurityTests(unittest.TestCase):
    server: ThreadingHTTPServer
    thread: threading.Thread
    base_url: str
    admin_token: str

    @classmethod
    def setUpClass(cls) -> None:
        db_manager.initialize()
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), AmrRequestHandler)
        cls.base_url = f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

        st, created = cls._req(
            "POST",
            "/api/auth/bootstrap-admin",
            body={
                "email": "p2.admin@amrnexus.ke",
                "full_name": "Phase2 Admin",
                "password": "Strong#Phase2Password2026!",
            },
        )
        assert st == 201
        cls.admin_token = created["access_token"]

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        _TMP_DIR.cleanup()

    @classmethod
    def _req(
        cls,
        method: str,
        path: str,
        *,
        token: str | None = None,
        body: dict[str, Any] | None = None,
    ) -> tuple[int, Any]:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(f"{cls.base_url}{path}", data=data, method=method)
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw else None
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8")
            return err.code, json.loads(raw) if raw else None

    def test_totp_mfa_lifecycle_and_single_use_recovery_code(self) -> None:
        st_s, setup = self._req("POST", "/api/user/mfa/setup", token=self.admin_token)
        self.assertEqual(st_s, 200)
        secret = setup["secret"]
        self.assertTrue(setup["otpauth_uri"].startswith("otpauth://totp/"))

        code = totp_code_for_time(secret)
        st_v, verified = self._req(
            "POST",
            "/api/user/mfa/verify",
            token=self.admin_token,
            body={"totp_code": code},
        )
        self.assertEqual(st_v, 200)
        self.assertTrue(verified["mfa_enabled"])
        recovery = verified["recovery_codes"][0]
        self.assertEqual(len(verified["recovery_codes"]), 8)

        # Login without MFA code must challenge without issuing a JWT
        st_chal, chal = self._req(
            "POST",
            "/api/auth/login",
            body={"email": "p2.admin@amrnexus.ke", "password": "Strong#Phase2Password2026!"},
        )
        self.assertEqual(st_chal, 200)
        self.assertTrue(chal["mfa_required"])
        self.assertNotIn("access_token", chal)

        # Wrong TOTP code rejected
        st_bad, _ = self._req(
            "POST",
            "/api/auth/login",
            body={"email": "p2.admin@amrnexus.ke", "password": "Strong#Phase2Password2026!", "totp_code": "000000"},
        )
        self.assertEqual(st_bad, 401)

        # Valid TOTP succeeds
        st_ok, ok = self._req(
            "POST",
            "/api/auth/login",
            body={
                "email": "p2.admin@amrnexus.ke",
                "password": "Strong#Phase2Password2026!",
                "totp_code": totp_code_for_time(secret),
            },
        )
        self.assertEqual(st_ok, 200)
        self.assertIn("access_token", ok)

        # Single-use recovery code works once then fails replay
        st_rec1, rec1 = self._req(
            "POST",
            "/api/auth/login",
            body={
                "email": "p2.admin@amrnexus.ke",
                "password": "Strong#Phase2Password2026!",
                "recovery_code": recovery,
            },
        )
        self.assertEqual(st_rec1, 200)
        self.assertIn("access_token", rec1)

        st_rec2, _ = self._req(
            "POST",
            "/api/auth/login",
            body={
                "email": "p2.admin@amrnexus.ke",
                "password": "Strong#Phase2Password2026!",
                "recovery_code": recovery,
            },
        )
        self.assertEqual(st_rec2, 401)

        # Disable MFA cleanly
        st_dis, dis = self._req(
            "POST",
            "/api/user/mfa/disable",
            token=ok["access_token"],
            body={
                "current_password": "Strong#Phase2Password2026!",
                "totp_code": totp_code_for_time(secret),
            },
        )
        self.assertEqual(st_dis, 200)
        self.assertFalse(dis["mfa_enabled"])

    def test_emergency_break_glass_grant_audit_and_review(self) -> None:
        st_u, created = self._req(
            "POST",
            "/api/admin/users",
            token=self.admin_token,
            body={
                "email": "mombasa.doc@amrnexus.ke",
                "full_name": "Dr Mombasa",
                "role": "clinician",
                "county": "Mombasa",
            },
        )
        self.assertEqual(st_u, 201)
        st_l, login = self._req(
            "POST",
            "/api/auth/login",
            body={"email": "mombasa.doc@amrnexus.ke", "password": created["temporary_password"]},
        )
        self.assertEqual(st_l, 200)
        tok = login["access_token"]
        self._req(
            "POST",
            "/api/user/force-change-password",
            token=tok,
            body={"new_password": "Doctor#MombasaPassword2026!"},
        )

        conn = db_manager.get_connection()
        nrb_pred = conn.execute("SELECT id FROM predictions WHERE county = 'Nairobi' LIMIT 1").fetchone()
        self.assertIsNotNone(nrb_pred)

        # Blocked before break-glass
        st_blk, _ = self._req("GET", f"/api/predictions/{nrb_pred['id']}", token=tok)
        self.assertEqual(st_blk, 403)

        # Activate audited break-glass
        st_bg, bg = self._req(
            "POST",
            "/api/auth/break-glass",
            token=tok,
            body={
                "target_county": "Nairobi",
                "reason_code": "patient_transfer",
                "justification": "Acute sepsis patient transferred from Nairobi ICU to Mombasa.",
            },
        )
        self.assertEqual(st_bg, 201)

        # Now allowed read is audited
        st_ok, _ = self._req("GET", f"/api/predictions/{nrb_pred['id']}", token=tok)
        self.assertEqual(st_ok, 200)

        audit_row = conn.execute(
            "SELECT action FROM audit_events WHERE action = 'BREAK_GLASS_READ' AND actor_email = 'mombasa.doc@amrnexus.ke'"
        ).fetchone()
        self.assertIsNotNone(audit_row)

        # Admin lists and reviews break-glass session
        st_list, lst = self._req("GET", "/api/admin/break-glass", token=self.admin_token)
        self.assertEqual(st_list, 200)
        self.assertTrue(any(item["id"] == bg["id"] for item in lst["items"]))

        st_rev, rev = self._req(
            "POST",
            f"/api/admin/break-glass/{bg['id']}/review",
            token=self.admin_token,
            body={"review_note": "Verified transfer paperwork with ICU charge nurse."},
        )
        self.assertEqual(st_rev, 200)
        self.assertEqual(rev["reviewed_by"], "p2.admin@amrnexus.ke")

    def test_webhook_ssrf_guard(self) -> None:
        self.assertFalse(_is_safe_webhook_url("http://127.0.0.1:8000/hook"))
        self.assertFalse(_is_safe_webhook_url("http://169.254.169.254/latest/meta-data/"))
        self.assertFalse(_is_safe_webhook_url("file:///etc/passwd"))


if __name__ == "__main__":
    unittest.main()
