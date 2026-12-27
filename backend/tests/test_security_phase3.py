"""Phase 3 security and clinical-continuity unit tests (pure stdlib)."""

from __future__ import annotations

import json
import math
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Any

_TMP_DIR = tempfile.TemporaryDirectory(prefix="amr_sec_p3_")
_DB_PATH = Path(_TMP_DIR.name) / "sec_p3.db"
_BACKUP_DIR = Path(_TMP_DIR.name) / "backups"

os.environ["AMR_ENV"] = "development"
os.environ["AMR_SEED_DEMO_DATA"] = "true"
os.environ["AMR_DB_PATH"] = str(_DB_PATH)
os.environ["AMR_BACKUP_DIR"] = str(_BACKUP_DIR)
os.environ["AMR_JWT_SECRET"] = "jwt_secret_phase3_testing_only_0123456789abcdef"
os.environ["AMR_PSEUDONYM_KEY"] = "pseudo_key_phase3_testing_only_fedcba9876543210"
os.environ["AMR_NCBI_SHADOW_MODE"] = "false"

from backend.db import db_manager  # noqa: E402
from backend.main import AmrRequestHandler  # noqa: E402
from backend.ml.ncbi_shadow import _encode_features  # noqa: E402


class TestPhase3SafeEncoder(unittest.TestCase):
    def test_safe_json_27_column_encoding_and_nan_median_fallback(self) -> None:
        categories = [
            [
                "Acinetobacter baumannii",
                "E.coli and Shigella",
                "Klebsiella pneumoniae",
                "Pseudomonas aeruginosa",
                "Salmonella enterica",
                "Staphylococcus aureus",
            ],  # 6
            ["Animal", "Environment", "Human"],  # 3
            ["clinical", "environmental/other", "unknown"],  # 3
            [
                "blood",
                "dairy",
                "environment",
                "meat_poultry",
                "other",
                "respiratory",
                "stool_gut",
                "urine",
                "wound_swab",
            ],  # 9
            ["cattle", "human", "other_or_unknown", "poultry", "swine"],  # 5
        ]
        col_medians = [0.0] * 26 + [2018.0]
        pre_bundle = {
            "safe_json": {
                "cat_cols": ["taxgroup", "sector", "epi_type", "spec_grp", "host_grp"],
                "categories": categories,
                "col_medians": col_medians,
            }
        }
        features = {
            "taxgroup": "Klebsiella pneumoniae",
            "sector": "Human",
            "epi_type": "clinical",
            "spec_grp": "blood",
            "host_grp": "human",
            "collection_year": 2024.0,
        }
        mat = _encode_features(pre_bundle, None, features)
        self.assertEqual(len(mat), 1)
        row = mat[0]
        self.assertEqual(len(row), 27)
        self.assertEqual(row[2], 1.0)  # Klebsiella pneumoniae
        self.assertEqual(row[8], 1.0)  # Human
        self.assertEqual(row[9], 1.0)  # clinical
        self.assertEqual(row[12], 1.0)  # blood
        self.assertEqual(row[22], 1.0)  # human
        self.assertEqual(row[26], 2024.0)  # collection_year last
        self.assertEqual(sum(row[:26]), 5.0)

        nan_features = dict(features, collection_year=math.nan)
        mat_nan = _encode_features(pre_bundle, None, nan_features)
        self.assertEqual(mat_nan[0][26], 2018.0)


class TestPhase3OptimisticConcurrency(unittest.TestCase):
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
                "email": "p3.admin@amrnexus.ke",
                "full_name": "Phase3 Admin",
                "password": "Strong#Phase3Password2026!",
            },
        )
        assert st == 201, f"Bootstrap failed: {st} {created}"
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

    def test_outcome_optimistic_concurrency_and_soft_delete(self) -> None:
        conn = db_manager.get_connection()
        rows = conn.execute(
            "SELECT id, lab_status FROM predictions WHERE deleted_at IS NULL AND lab_status != 'confirmed' LIMIT 2"
        ).fetchall()
        self.assertGreaterEqual(len(rows), 2)
        active_id, initial_status = str(rows[0]["id"]), str(rows[0]["lab_status"])
        del_id = str(rows[1]["id"])

        # Soft-delete the second prediction via admin API
        st_del, _ = self._req("DELETE", f"/api/predictions/{del_id}", token=self.admin_token)
        self.assertEqual(st_del, 204)

        # Soft-deleted prediction must return 404 on outcome confirmation
        st_404, _ = self._req(
            "POST",
            f"/api/predictions/{del_id}/outcome",
            token=self.admin_token,
            body={"confirmed_mdr": True},
        )
        self.assertEqual(st_404, 404)

        # First confirmation succeeds with matching expected_lab_status
        st_ok, first = self._req(
            "POST",
            f"/api/predictions/{active_id}/outcome",
            token=self.admin_token,
            body={
                "confirmed_mdr": True,
                "outcome_notes": "ESBL confirmed",
                "expected_lab_status": initial_status,
            },
        )
        self.assertEqual(st_ok, 200)
        self.assertEqual(first["lab_status"], "confirmed")
        self.assertTrue(bool(first["confirmed_at"]))

        # Stale confirmation attempt using previous lab_status must return 409 CONFLICT_STALE_RECORD
        st_stale, stale = self._req(
            "POST",
            f"/api/predictions/{active_id}/outcome",
            token=self.admin_token,
            body={
                "confirmed_mdr": False,
                "outcome_notes": "Stale overwrite attempt",
                "expected_lab_status": initial_status,
            },
        )
        self.assertEqual(st_stale, 409)
        self.assertEqual(stale.get("code"), "CONFLICT_STALE_RECORD")
        self.assertEqual(stale.get("current_lab_status"), "confirmed")

        # Stale expected_confirmed_at also returns 409 CONFLICT_STALE_RECORD
        st_ts, stale_ts = self._req(
            "POST",
            f"/api/predictions/{active_id}/outcome",
            token=self.admin_token,
            body={
                "confirmed_mdr": False,
                "expected_confirmed_at": "1999-01-01T00:00:00Z",
            },
        )
        self.assertEqual(st_ts, 409)
        self.assertEqual(stale_ts.get("code"), "CONFLICT_STALE_RECORD")


if __name__ == "__main__":
    unittest.main()
