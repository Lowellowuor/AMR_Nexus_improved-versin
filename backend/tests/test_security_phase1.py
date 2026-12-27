"""Phase 1 security & integrity hardening tests for AMR Nexus."""

from __future__ import annotations

import json
import os
import sqlite3
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Any

_TMP_DIR = tempfile.TemporaryDirectory(prefix="amr_sec_p1_")
_DB_PATH = Path(_TMP_DIR.name) / "sec_p1.db"
_BACKUP_DIR = Path(_TMP_DIR.name) / "backups"

os.environ["AMR_ENV"] = "development"
os.environ["AMR_SEED_DEMO_DATA"] = "true"
os.environ["AMR_DB_PATH"] = str(_DB_PATH)
os.environ["AMR_BACKUP_DIR"] = str(_BACKUP_DIR)
os.environ["AMR_JWT_SECRET"] = "jwt_secret_phase1_testing_only_0123456789abcdef"
os.environ["AMR_PSEUDONYM_KEY"] = "pseudo_key_phase1_testing_only_fedcba9876543210"
os.environ["AMR_TRUSTED_PROXIES"] = ""

from backend.config import load_settings  # noqa: E402
from backend.db import db_manager  # noqa: E402
from backend.main import AmrRequestHandler  # noqa: E402
from backend.security import pseudonymize_patient_id  # noqa: E402
from backend.services.interop import parse_fhir_bundle, parse_whonet_text  # noqa: E402


class Phase1SecurityTests(unittest.TestCase):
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
                "email": "sec.admin@amrnexus.ke",
                "full_name": "Security Admin",
                "password": "Strong#SecPassword2026!",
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
        headers: dict[str, str] | None = None,
    ) -> tuple[int, Any]:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(f"{cls.base_url}{path}", data=data, method=method)
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        for k, v in (headers or {}).items():
            req.add_header(k, v)
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, json.loads(raw) if raw else None
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8")
            return err.code, json.loads(raw) if raw else None

    def test_production_requires_jwt_secret(self) -> None:
        old_env = os.environ.get("AMR_ENV")
        old_secret = os.environ.get("AMR_JWT_SECRET")
        try:
            os.environ["AMR_ENV"] = "production"
            os.environ["AMR_JWT_SECRET"] = ""
            with self.assertRaises(RuntimeError):
                load_settings()
        finally:
            if old_env is not None:
                os.environ["AMR_ENV"] = old_env
            if old_secret is not None:
                os.environ["AMR_JWT_SECRET"] = old_secret

    def test_pseudonym_id_128bit_and_interop_rejects_missing_identity_or_county(self) -> None:
        pid = pseudonymize_patient_id("KE-MRN-123456")
        self.assertTrue(pid.startswith("pt_hmac_"))
        self.assertEqual(len(pid), len("pt_hmac_") + 32)
        self.assertEqual(pid, pseudonymize_patient_id(pid))

        conn = db_manager.get_connection()
        with self.assertRaises(ValueError):
            parse_whonet_text(conn, "PATIENT_ID,ORGANISM,SPEC_TYPE\npt_1,kpn,bl")

        with self.assertRaises(ValueError):
            parse_fhir_bundle(
                {"resourceType": "DiagnosticReport", "county": "Nairobi", "contained": []},
                conn,
            )

        with self.assertRaises(ValueError):
            parse_fhir_bundle(
                {"resourceType": "DiagnosticReport", "subject": {"reference": "Patient/abc"}},
                conn,
            )

    def test_audit_events_are_append_only(self) -> None:
        conn = db_manager.get_connection()
        row = conn.execute("SELECT id FROM audit_events LIMIT 1").fetchone()
        self.assertIsNotNone(row)
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute("UPDATE audit_events SET result = 'tampered' WHERE id = ?", (row["id"],))
        with self.assertRaises(sqlite3.IntegrityError):
            conn.execute("DELETE FROM audit_events WHERE id = ?", (row["id"],))

    def test_must_change_password_enforced_server_side(self) -> None:
        st_u, created = self._req(
            "POST",
            "/api/admin/users",
            token=self.admin_token,
            body={
                "email": "temp.user@amrnexus.ke",
                "full_name": "Temp Nurse",
                "role": "clinician",
                "county": "Nairobi",
            },
        )
        self.assertEqual(st_u, 201)
        temp_pw = created["temporary_password"]

        st_l, login = self._req(
            "POST",
            "/api/auth/login",
            body={"email": "temp.user@amrnexus.ke", "password": temp_pw},
        )
        self.assertEqual(st_l, 200)
        self.assertTrue(login["must_change_password"])
        tok = login["access_token"]

        st_blocked, blk = self._req("GET", "/api/predictions", token=tok)
        self.assertEqual(st_blocked, 403)
        self.assertEqual(blk["code"], "PASSWORD_CHANGE_REQUIRED")

        st_chg, _ = self._req(
            "POST",
            "/api/user/force-change-password",
            token=tok,
            body={"new_password": "Updated#NursePassword2026!"},
        )
        self.assertEqual(st_chg, 200)

        st_ok, _ = self._req("GET", "/api/predictions", token=tok)
        self.assertEqual(st_ok, 200)

    def test_soft_delete_preserves_row_and_hides_from_reads(self) -> None:
        conn = db_manager.get_connection()
        row = conn.execute("SELECT id FROM predictions LIMIT 1").fetchone()
        self.assertIsNotNone(row)
        pid = row["id"]

        st_del, _ = self._req("DELETE", f"/api/predictions/{pid}", token=self.admin_token)
        self.assertEqual(st_del, 204)

        st_get, _ = self._req("GET", f"/api/predictions/{pid}", token=self.admin_token)
        self.assertEqual(st_get, 404)

        preserved = conn.execute("SELECT deleted_at, deleted_by FROM predictions WHERE id = ?", (pid,)).fetchone()
        self.assertIsNotNone(preserved["deleted_at"])
        self.assertEqual(preserved["deleted_by"], "sec.admin@amrnexus.ke")

    def test_untrusted_xff_ignored_in_audit_log(self) -> None:
        self._req(
            "POST",
            "/api/auth/login",
            body={"email": "spoof.test@amrnexus.ke", "password": "WrongPassword#123"},
            headers={"X-Forwarded-For": "203.0.113.99"},
        )
        conn = db_manager.get_connection()
        row = conn.execute(
            "SELECT ip_address FROM audit_events WHERE actor_email = 'spoof.test@amrnexus.ke' ORDER BY timestamp DESC LIMIT 1"
        ).fetchone()
        self.assertIsNotNone(row)
        self.assertEqual(row["ip_address"], "127.0.0.1")


if __name__ == "__main__":
    unittest.main()
