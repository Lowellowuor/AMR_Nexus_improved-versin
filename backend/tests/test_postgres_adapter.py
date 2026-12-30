"""Unit tests for the optional runtime PostgreSQL adapter (pure stdlib, fake DB-API)."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from unittest.mock import patch

_TMP_DIR = tempfile.TemporaryDirectory(prefix="amr_pg_adapter_")
os.environ["AMR_ENV"] = "development"
os.environ["AMR_SEED_DEMO_DATA"] = "false"
os.environ["AMR_DB_PATH"] = str(Path(_TMP_DIR.name) / "sqlite_default.db")
os.environ["AMR_BACKUP_DIR"] = str(Path(_TMP_DIR.name) / "backups")
os.environ["AMR_DATABASE_URL"] = ""
os.environ["AMR_JWT_SECRET"] = "jwt_secret_pg_adapter_testing_0123456789abcdef"
os.environ["AMR_PSEUDONYM_KEY"] = "pseudo_key_pg_adapter_testing_fedcba9876543210"

from backend.config import load_settings  # noqa: E402
from backend.db import DatabaseManager, create_database_manager  # noqa: E402
from backend.db_postgres import (  # noqa: E402
    PostgresConnectionWrapper,
    PostgresDatabaseManager,
    PostgresRow,
    translate_qmark_to_pyformat,
)


class _FakeCursor:
    def __init__(self, conn: "_FakeConn") -> None:
        self._conn = conn
        self.description: list[tuple[str]] | None = None
        self.rowcount: int = 0
        self._rows: list[tuple[Any, ...]] = []

    def execute(self, sql: str, params: tuple[Any, ...] = ()) -> None:
        self._conn.executed.append((sql, params))
        if "SELECT COUNT(*)" in sql:
            self.description = [("count",)]
            self._rows = [(1,)]
        else:
            self.description = None
            self._rows = []

    def executemany(self, sql: str, seq: list[tuple[Any, ...]]) -> None:
        self._conn.executed.append((sql, tuple(seq)))
        self.rowcount = len(seq)

    def fetchone(self) -> tuple[Any, ...] | None:
        return self._rows[0] if self._rows else None

    def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)


class _FakeConn:
    def __init__(self) -> None:
        self.executed: list[tuple[str, tuple[Any, ...]]] = []
        self.closed = False

    def cursor(self) -> _FakeCursor:
        return _FakeCursor(self)

    def close(self) -> None:
        self.closed = True


class PostgresAdapterTests(unittest.TestCase):
    @classmethod
    def tearDownClass(cls) -> None:
        _TMP_DIR.cleanup()

    def test_quote_aware_qmark_translation(self) -> None:
        sql = (
            "SELECT * FROM predictions "
            "WHERE county = ? AND note = 'why? it''s okay?' "
            'AND "col?" = ? AND pct = 100% -- keep ? in line comment\n'
            "/* block ? comment */ AND lab_status = ?"
        )
        translated = translate_qmark_to_pyformat(sql)
        self.assertEqual(translated.count("%s"), 3)
        self.assertIn("'why? it''s okay?'", translated)
        self.assertIn('"col?"', translated)
        self.assertIn("100%%", translated)
        self.assertIn("-- keep ? in line comment", translated)
        self.assertIn("/* block ? comment */", translated)

    def test_postgres_row_normalizes_jsonb_and_timestamptz(self) -> None:
        ts = datetime(2026, 12, 28, 12, 30, 0, tzinfo=timezone.utc)
        row = PostgresRow(
            ["id", "created_at", "gene_markers_json"],
            ["pred_1", ts, ["blaCTX-M", "NDM-1"]],
        )
        self.assertEqual(row[0], "pred_1")
        self.assertEqual(row["id"], "pred_1")
        self.assertEqual(row["created_at"], "2026-12-28T12:30:00Z")
        self.assertEqual(json.loads(row["gene_markers_json"]), ["blaCTX-M", "NDM-1"])
        self.assertEqual(dict(row)["id"], "pred_1")

    def test_connection_wrapper_translates_begin_and_ignores_pragma(self) -> None:
        raw = _FakeConn()
        wrapped = PostgresConnectionWrapper(raw)
        wrapped.execute("PRAGMA journal_mode = WAL;")
        wrapped.execute("BEGIN IMMEDIATE")
        wrapped.execute("SELECT * FROM users WHERE email = ?", ("doc@health.go.ke",))
        wrapped.execute("COMMIT")

        self.assertEqual(raw.executed[0], ("BEGIN", ()))
        self.assertEqual(
            raw.executed[1],
            ("SELECT * FROM users WHERE email = %s", ("doc@health.go.ke",)),
        )
        self.assertEqual(raw.executed[2], ("COMMIT", ()))

    def test_manager_initialize_and_transaction_rollback(self) -> None:
        fake = _FakeConn()
        mgr = PostgresDatabaseManager(
            database_url="postgresql://amr_app:s3cr3t@db.internal:5432/amr_nexus",
            backup_dir=Path(_TMP_DIR.name) / "pg_backups",
            connector=lambda _url: fake,
        )
        mgr.initialize()
        self.assertTrue(any("CREATE TABLE IF NOT EXISTS users" in s for s, _ in fake.executed))

        with self.assertRaises(RuntimeError):
            with mgr.transaction() as tx:
                tx.execute("INSERT INTO users (id) VALUES (?)", ("u1",))
                raise RuntimeError("boom")

        self.assertEqual(fake.executed[-1][0], "ROLLBACK")
        mgr.close_all()
        self.assertTrue(fake.closed)

    def test_pg_dump_uses_env_not_argv_for_password(self) -> None:
        backup_dir = Path(_TMP_DIR.name) / "pg_dump_test"
        mgr = PostgresDatabaseManager(
            database_url="postgresql://amr_app:Super%21Secret@db.internal:5432/amr_nexus?sslmode=require",
            backup_dir=backup_dir,
        )
        captured: dict[str, Any] = {}

        def _fake_run(cmd: list[str], **kwargs: Any) -> None:
            captured["cmd"] = cmd
            captured["env"] = kwargs["env"]
            out_idx = cmd.index("--file") + 1
            Path(cmd[out_idx]).write_text("-- dummy pg dump\n", encoding="utf-8")

        with patch("backend.db_postgres.shutil.which", return_value="/usr/bin/pg_dump"), patch(
            "backend.db_postgres.subprocess.run", side_effect=_fake_run
        ):
            info = mgr.create_backup(reason="pre_pilot")

        self.assertEqual(info["engine"], "postgres")
        self.assertNotIn("Super!Secret", " ".join(captured["cmd"]))
        self.assertNotIn("Super%21Secret", " ".join(captured["cmd"]))
        self.assertEqual(captured["env"]["PGPASSWORD"], "Super!Secret")
        self.assertEqual(captured["env"]["PGHOST"], "db.internal")
        self.assertEqual(captured["env"]["PGPORT"], "5432")
        self.assertEqual(captured["env"]["PGDATABASE"], "amr_nexus")
        self.assertEqual(captured["env"]["PGSSLMODE"], "require")
        self.assertEqual(len(mgr.list_backups()), 1)

    def test_config_and_factory_validation(self) -> None:
        self.assertIsInstance(create_database_manager(), DatabaseManager)
        with patch.dict(os.environ, {"AMR_DATABASE_URL": "mysql://user:pass@localhost/db"}):
            with self.assertRaises(ValueError):
                load_settings()
        with patch.dict(
            os.environ, {"AMR_DATABASE_URL": "postgresql://amr_app:pass@postgres:5432/amr_nexus"}
        ):
            cfg = load_settings()
            self.assertEqual(cfg.db_backend, "postgres")

    def test_pool_reuse_and_lifecycle(self) -> None:
        class _FakePool:
            def __init__(self) -> None:
                self.available = [_FakeConn()]
                self.get_calls = 0
                self.put_calls = 0
                self.closed = False

            def getconn(self, timeout: float | None = None) -> _FakeConn:
                self.get_calls += 1
                return self.available.pop()

            def putconn(self, conn: _FakeConn) -> None:
                self.put_calls += 1
                self.available.append(conn)

            def close(self) -> None:
                self.closed = True

        fake_pool = _FakePool()
        mgr = PostgresDatabaseManager(
            database_url="postgresql://amr_app:s3cr3t@db.internal:5432/amr_nexus",
            backup_dir=Path(_TMP_DIR.name) / "pg_pool_backups",
            pool=fake_pool,
            pool_min_size=2,
            pool_max_size=16,
        )
        self.assertEqual(mgr.pool_min_size, 2)
        self.assertEqual(mgr.pool_max_size, 16)
        mgr.initialize()
        self.assertGreaterEqual(fake_pool.get_calls, 1)
        self.assertGreaterEqual(fake_pool.put_calls, 0)
        # Transactions borrow from and return to the pool, reusing the same connection.
        with mgr.transaction() as tx:
            tx.execute("SELECT 1")
        with mgr.transaction() as tx:
            tx.execute("SELECT 1")
        self.assertEqual(fake_pool.get_calls, 3)
        self.assertEqual(fake_pool.put_calls, 3)
        mgr.close_all()
        self.assertTrue(fake_pool.closed)
        self.assertEqual(len(fake_pool.available), 1)


if __name__ == "__main__":
    unittest.main()
