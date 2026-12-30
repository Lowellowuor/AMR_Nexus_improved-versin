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

    def test_p0_1_production_requires_distinct_pseudonym_key(self) -> None:
        saved = {k: os.environ.get(k) for k in ("AMR_ENV", "AMR_JWT_SECRET", "AMR_PSEUDONYM_KEY")}
        try:
            os.environ["AMR_ENV"] = "production"
            os.environ["AMR_JWT_SECRET"] = "jwt_prod_key_0123456789abcdef0123456789"
            # Missing pseudonym key in production -> fail fast
            os.environ["AMR_PSEUDONYM_KEY"] = ""
            with self.assertRaises(RuntimeError):
                load_settings()
            # Weak (<16 chars) pseudonym key in production -> fail fast
            os.environ["AMR_PSEUDONYM_KEY"] = "short_key"
            with self.assertRaises(RuntimeError):
                load_settings()
            # Identical to jwt_secret in production -> fail fast
            os.environ["AMR_PSEUDONYM_KEY"] = os.environ["AMR_JWT_SECRET"]
            with self.assertRaises(RuntimeError):
                load_settings()
            # Identical to jwt_secret in development -> also fail fast
            os.environ["AMR_ENV"] = "development"
            with self.assertRaises(RuntimeError):
                load_settings()
            # Missing in development -> random ephemeral key distinct from jwt_secret
            os.environ["AMR_PSEUDONYM_KEY"] = ""
            dev_cfg = load_settings()
            self.assertTrue(dev_cfg.pseudonym_key_ephemeral)
            self.assertNotEqual(dev_cfg.pseudonym_key, dev_cfg.jwt_secret)
            self.assertGreaterEqual(len(dev_cfg.pseudonym_key), 32)
        finally:
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v

    def test_p0_2_pseudonym_bypass_rejected_unless_interop_admin(self) -> None:
        base_payload = {
            "patient_id_hash": "pt_ke_bypass_attempt_1",
            "county": "Nairobi",
            "sector": "Human",
            "specimen_type": "Blood",
            "pathogen": "Klebsiella pneumoniae",
            "antibiotic_tested": "Ceftriaxone",
            "antibiotic_class": "3rd Gen Cephalosporin",
            "sir_result": "R",
        }
        # Non-privileged (even admin) caller with pt_ke_ prefix -> 400 INVALID_PSEUDONYM
        st_rej, rej = self._req("POST", "/api/predict", token=self.admin_token, body=base_payload)
        self.assertEqual(st_rej, 400)
        self.assertEqual(rej.get("code"), "INVALID_PSEUDONYM")

        # Create interop_admin user and confirm accepted + audit-logged
        st_u, created_u = self._req(
            "POST",
            "/api/admin/users",
            token=self.admin_token,
            body={
                "email": "interop.bot@amrnexus.ke",
                "full_name": "WHONET Interop Admin",
                "role": "interop_admin",
                "county": "Nairobi",
            },
        )
        self.assertEqual(st_u, 201)
        st_l, login_u = self._req(
            "POST",
            "/api/auth/login",
            body={"email": "interop.bot@amrnexus.ke", "password": created_u["temporary_password"]},
        )
        self.assertEqual(st_l, 200)
        interop_tok = login_u["access_token"]
        st_chg, _ = self._req(
            "POST",
            "/api/user/force-change-password",
            token=interop_tok,
            body={"new_password": "Strong#InteropPass2026!"},
        )
        self.assertEqual(st_chg, 200)

        st_ok, ok_body = self._req("POST", "/api/predict", token=interop_tok, body=base_payload)
        self.assertEqual(st_ok, 201)
        self.assertEqual(ok_body["patient_id_hash"], "pt_ke_bypass_attempt_1")

        conn = db_manager.get_connection()
        audit = conn.execute(
            "SELECT action, actor_role FROM audit_events WHERE actor_email = 'interop.bot@amrnexus.ke' AND action = 'PRE_PSEUDONYMIZED_ID_ACCEPTED'"
        ).fetchone()
        self.assertIsNotNone(audit)
        self.assertEqual(audit["actor_role"], "interop_admin")

    def test_p0_3_missing_model_artifact_returns_503_no_autotraining(self) -> None:
        from unittest import mock
        import backend.ml.predictor as predictor_mod

        fake_missing = Path(_TMP_DIR.name) / "nonexistent_artifact.json"
        old_cache = predictor_mod._CACHED_ARTIFACT
        try:
            predictor_mod._CACHED_ARTIFACT = None
            with mock.patch.object(predictor_mod, "MODEL_ARTIFACT_PATH", fake_missing):
                st, body = self._req("GET", "/api/health")
                self.assertEqual(st, 503)
                self.assertEqual(body.get("code"), "MODEL_UNAVAILABLE")
                self.assertFalse(fake_missing.exists())
        finally:
            predictor_mod._CACHED_ARTIFACT = old_cache

    def test_p0_4_handler_socket_timeout_configured(self) -> None:
        self.assertGreaterEqual(AmrRequestHandler.timeout, 5)
        self.assertLessEqual(AmrRequestHandler.timeout, 60)

    def test_p0_8_extended_rate_limits_return_429(self) -> None:
        import backend.main as main_mod

        endpoints = [
            ("POST", "/api/user/mfa/verify", {"totp_code": "000000"}, main_mod._MFA_LIMITER),
            ("POST", "/api/user/change-password", {"current_password": "wrong", "new_password": "Strong#NewPassword2026!"}, main_mod._PASSWORD_LIMITER),
            ("POST", "/api/auth/break-glass", {"target_county": "Kisumu", "reason_code": "emergency_sepsis", "justification": "Testing rate limiting enforcement."}, main_mod._BREAK_GLASS_LIMITER),
            ("GET", "/api/predictions", None, main_mod._PREDICT_LIMITER),
        ]
        conn = db_manager.get_connection()
        pred_row = conn.execute("SELECT id FROM predictions WHERE deleted_at IS NULL LIMIT 1").fetchone()
        if pred_row:
            endpoints.append(
                ("POST", f"/api/predictions/{pred_row['id']}/outcome", {"confirmed_mdr": True}, main_mod._OUTCOME_LIMITER)
            )

        for method, path, body, limiter in endpoints:
            old_max = limiter.max_attempts
            try:
                limiter.max_attempts = 2
                with limiter._lock:
                    limiter._buckets.clear()
                self._req(method, path, token=self.admin_token, body=body)
                self._req(method, path, token=self.admin_token, body=body)
                st_429, err_body = self._req(method, path, token=self.admin_token, body=body)
                self.assertEqual(st_429, 429, f"Expected 429 on {method} {path}, got {st_429}: {err_body}")
                self.assertEqual(err_body.get("code"), "RATE_LIMITED")
            finally:
                limiter.max_attempts = old_max
                with limiter._lock:
                    limiter._buckets.clear()

    def test_p1_9_dpa_erasure_anonymizes_and_revokes_session(self) -> None:
        st_u, created = self._req(
            "POST",
            "/api/admin/users",
            token=self.admin_token,
            body={
                "email": "erase.me@amrnexus.ke",
                "full_name": "Erasure Subject",
                "role": "viewer",
                "county": "Nairobi",
            },
        )
        self.assertEqual(st_u, 201)
        st_l, login = self._req(
            "POST",
            "/api/auth/login",
            body={"email": "erase.me@amrnexus.ke", "password": created["temporary_password"]},
        )
        self.assertEqual(st_l, 200)
        tok = login["access_token"]
        st_pw, _ = self._req(
            "POST",
            "/api/user/force-change-password",
            token=tok,
            body={"new_password": "Strong#ErasePassword2026!"},
        )
        self.assertEqual(st_pw, 200)

        st_er, er = self._req("POST", "/api/user/delete-request", token=tok)
        self.assertEqual(st_er, 200)
        self.assertEqual(er["status"], "erased")
        self.assertTrue(str(er["erasure_id"]).startswith("dpa_erase_"))

        # Old token must be revoked immediately (token_version incremented & inactive)
        st_me, _ = self._req("GET", "/api/me", token=tok)
        self.assertEqual(st_me, 401)

        # User row is irreversibly anonymized
        conn = db_manager.get_connection()
        row = conn.execute("SELECT email, full_name, is_active FROM users WHERE id = ?", (created["id"],)).fetchone()
        self.assertIn("@anonymized.invalid", row["email"])
        self.assertEqual(row["full_name"], "Erased User")
        self.assertEqual(int(row["is_active"]), 0)
        audit = conn.execute(
            "SELECT action FROM audit_events WHERE resource = ? AND action = 'DPA_ERASURE_COMPLETED'",
            (f"user/{created['id']}",),
        ).fetchone()
        self.assertIsNotNone(audit)

    def test_p1_10_pagination_bounds_and_nonblocking_smtp(self) -> None:
        import time as _time
        from unittest import mock
        from backend.services import notifications as notif_mod

        for ep in ("/api/predictions?limit=2&offset=0", "/api/cases?limit=2&offset=0", "/api/audit/events?limit=2&offset=0"):
            st, body = self._req("GET", ep, token=self.admin_token)
            self.assertEqual(st, 200, f"Pagination failed for {ep}: {st} {body}")
            self.assertLessEqual(len(body["items"]), 2)
            self.assertIn("total", body)
            self.assertIn("has_more", body)
            self.assertEqual(body["limit"], 2)
            self.assertEqual(body["offset"], 0)

        st_bad, _ = self._req("GET", "/api/predictions?limit=abc", token=self.admin_token)
        self.assertEqual(st_bad, 422)

        def _slow_deliver(_job: dict[str, Any]) -> tuple[str, int]:
            _time.sleep(1.5)
            return "delivered_smtp", 1

        conn = db_manager.get_connection()
        fake_settings = mock.Mock(
            smtp_host="smtp.example.org",
            smtp_port=587,
            smtp_from="noreply@amrnexus.ke",
            smtp_use_tls=True,
            smtp_user="",
            smtp_password="",
            alert_webhook_url="",
        )
        t0 = _time.monotonic()
        with mock.patch.object(notif_mod, "SETTINGS", fake_settings), mock.patch.object(
            notif_mod, "_deliver_email_or_webhook", side_effect=_slow_deliver
        ):
            res = notif_mod.dispatch_notification(
                conn,
                channel="email",
                recipient_role="admin",
                subject="Async Smoke Alert",
                message="Non-blocking SMTP verification.",
                recipient_emails=["ops@amrnexus.ke"],
                async_delivery=True,
            )
        elapsed = _time.monotonic() - t0
        self.assertEqual(res["status"], "queued_async")
        self.assertLess(elapsed, 0.5, f"Expected async SMTP enqueue <0.5s, got {elapsed:.2f}s")


if __name__ == "__main__":
    unittest.main()
