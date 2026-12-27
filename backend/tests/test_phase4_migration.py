"""Phase 4 tests: PostgreSQL schema parity, SQLite export manifest, and backup restore drill."""

from __future__ import annotations

import json
import os
import re
import sqlite3
import tempfile
import unittest
from pathlib import Path

_TMP_DIR = tempfile.TemporaryDirectory(prefix="amr_p4_")
_DB_PATH = Path(_TMP_DIR.name) / "phase4.db"
_BACKUP_DIR = Path(_TMP_DIR.name) / "backups"

os.environ["AMR_ENV"] = "development"
os.environ["AMR_SEED_DEMO_DATA"] = "true"
os.environ["AMR_DB_PATH"] = str(_DB_PATH)
os.environ["AMR_BACKUP_DIR"] = str(_BACKUP_DIR)
os.environ["AMR_JWT_SECRET"] = "jwt_secret_phase4_testing_only_0123456789abcdef"
os.environ["AMR_PSEUDONYM_KEY"] = "pseudo_key_phase4_testing_only_fedcba9876543210"

from backend.db import db_manager  # noqa: E402
from backend.scripts.export_sqlite_to_postgres import (  # noqa: E402
    TABLE_ORDER,
    export_sqlite_to_postgres,
)
from backend.scripts.verify_backup_restore import verify_backup  # noqa: E402

PG_SCHEMA_PATH = (
    Path(__file__).resolve().parent.parent
    / "migrations"
    / "postgres"
    / "001_initial_schema.sql"
)


def _parse_pg_tables_and_columns(sql_text: str) -> dict[str, set[str]]:
    tables: dict[str, set[str]] = {}
    pattern = re.compile(
        r"CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([a-z_]+)\s*\((.*?)\);\s*",
        re.DOTALL | re.IGNORECASE,
    )
    for match in pattern.finditer(sql_text):
        table_name = match.group(1)
        body = match.group(2)
        cols: set[str] = set()
        for raw_line in body.splitlines():
            line = raw_line.strip().rstrip(",")
            if not line or line.startswith("--"):
                continue
            head = line.split()[0].upper()
            if head in {"CONSTRAINT", "PRIMARY", "FOREIGN", "UNIQUE", "CHECK"}:
                continue
            cols.add(line.split()[0])
        tables[table_name] = cols
    return tables


class Phase4MigrationReadinessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        db_manager.initialize()
        with db_manager.transaction() as conn:
            # Insert a row containing a single quote and soft-delete marker to test escaping
            conn.execute(
                """
                INSERT INTO audit_events (
                    id, actor_email, actor_role, ip_address, action, resource,
                    result, details_json, timestamp
                ) VALUES (?, ?, 'admin', '127.0.0.1', 'PHASE4_TEST', ?, 'success', ?, ?)
                """,
                (
                    "aud_p4_quote",
                    "o'brien@amrnexus.ke",
                    "prediction/test",
                    json.dumps({"note": "St. Mary's Hospital"}),
                    "2026-12-27T12:00:00Z",
                ),
            )

    @classmethod
    def tearDownClass(cls) -> None:
        db_manager.close_all()
        _TMP_DIR.cleanup()

    def test_postgres_schema_parity_with_live_sqlite(self) -> None:
        pg_sql = PG_SCHEMA_PATH.read_text(encoding="utf-8")
        pg_tables = _parse_pg_tables_and_columns(pg_sql)

        conn = db_manager.get_connection()
        sqlite_tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            ).fetchall()
        }

        missing_tables = sqlite_tables - set(pg_tables.keys())
        self.assertEqual(missing_tables, set(), f"Missing PG tables: {missing_tables}")

        missing_order = sqlite_tables - set(TABLE_ORDER)
        self.assertEqual(missing_order, set(), f"Tables missing from export TABLE_ORDER: {missing_order}")

        for table in sorted(sqlite_tables):
            sqlite_cols = {
                row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()
            }
            missing_cols = sqlite_cols - pg_tables[table]
            self.assertEqual(
                missing_cols,
                set(),
                f"PostgreSQL table '{table}' missing columns: {missing_cols}",
            )

        self.assertIn("trg_audit_events_no_update", pg_sql)
        self.assertIn("trg_audit_events_no_delete", pg_sql)
        self.assertIn("trg_break_glass_no_delete", pg_sql)

    def test_sqlite_to_postgres_export_and_manifest(self) -> None:
        sql_out = Path(_TMP_DIR.name) / "export.sql"
        manifest_out = Path(_TMP_DIR.name) / "manifest.json"
        manifest = export_sqlite_to_postgres(_DB_PATH, sql_out, manifest_out)

        self.assertEqual(manifest["integrity_check"], "ok")
        self.assertGreater(manifest["total_rows"], 0)
        self.assertTrue(sql_out.exists())
        self.assertTrue(manifest_out.exists())

        exported_sql = sql_out.read_text(encoding="utf-8")
        self.assertIn("BEGIN;", exported_sql)
        self.assertIn("COMMIT;", exported_sql)
        self.assertIn("o''brien@amrnexus.ke", exported_sql)
        self.assertIn("St. Mary''s Hospital", exported_sql)
        self.assertIn("ON CONFLICT DO NOTHING;", exported_sql)

        conn = db_manager.get_connection()
        live_audit_count = conn.execute("SELECT COUNT(*) FROM audit_events").fetchone()[0]
        self.assertEqual(manifest["tables"]["audit_events"]["row_count"], live_audit_count)

    def test_backup_restore_drill_verifies_integrity_and_triggers(self) -> None:
        info = db_manager.create_backup(reason="phase4_drill")
        backup_path = _BACKUP_DIR / info["filename"]
        result = verify_backup(backup_path, source_path=_DB_PATH)

        self.assertTrue(result["ok"], f"Restore drill failed: {result}")
        self.assertEqual(result["integrity_check"], "ok")
        self.assertEqual(result["foreign_key_issues"], [])
        self.assertEqual(result["missing_triggers"], [])
        self.assertTrue(result["audit_trigger_enforced"])
        self.assertEqual(result["source_mismatches"], {})

        # Negative test: dropping an audit trigger in a copied backup must fail verification
        tampered = Path(_TMP_DIR.name) / "tampered.db"
        src = sqlite3.connect(str(backup_path))
        dst = sqlite3.connect(str(tampered))
        try:
            src.backup(dst)
            dst.execute("DROP TRIGGER IF EXISTS trg_audit_events_no_delete;")
            dst.commit()
        finally:
            src.close()
            dst.close()

        bad = verify_backup(tampered)
        self.assertFalse(bad["ok"])
        self.assertIn("trg_audit_events_no_delete", bad["missing_triggers"])


if __name__ == "__main__":
    unittest.main()
