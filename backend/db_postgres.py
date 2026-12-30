"""
Optional runtime PostgreSQL adapter (`psycopg` v3) matching the SQLite
`DatabaseManager` contract used across `backend/main.py` and `backend/services/`.

Design guarantees:
- Lazy-imports `psycopg` only when `AMR_DATABASE_URL` is configured, keeping the
  default SQLite deployment zero-dependency.
- Quote-aware `?` -> `%s` parameter translation so literal `?` inside SQL
  strings, identifiers, or comments are never mutated.
- Normalizes `JSONB` values (`dict`/`list`) back to JSON strings and `TIMESTAMPTZ`
  values (`datetime`) back to UTC ISO-8601 `...Z` strings so all callers behave
  identically across SQLite and PostgreSQL.
- Applies `backend/migrations/postgres/001_initial_schema.sql` idempotently on
  first boot and reuses the same reference catalog / env-admin seeding logic.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Mapping, Sequence
from urllib.parse import parse_qs, unquote, urlparse

from backend.config import SETTINGS

PG_SCHEMA_PATH = (
    Path(__file__).resolve().parent / "migrations" / "postgres" / "001_initial_schema.sql"
)


def translate_qmark_to_pyformat(sql: str) -> str:
    """Translate SQLite `?` placeholders to PostgreSQL `%s` outside quotes and comments."""
    out: list[str] = []
    i = 0
    n = len(sql)
    in_single = False
    in_double = False
    in_line_comment = False
    in_block_comment = False

    while i < n:
        ch = sql[i]
        nxt = sql[i + 1] if i + 1 < n else ""

        if in_line_comment:
            out.append(ch)
            if ch == "\n":
                in_line_comment = False
            i += 1
            continue

        if in_block_comment:
            out.append(ch)
            if ch == "*" and nxt == "/":
                out.append("/")
                in_block_comment = False
                i += 2
                continue
            i += 1
            continue

        if in_single:
            out.append(ch)
            if ch == "'" and nxt == "'":
                out.append("'")
                i += 2
                continue
            if ch == "'":
                in_single = False
            i += 1
            continue

        if in_double:
            out.append(ch)
            if ch == '"' and nxt == '"':
                out.append('"')
                i += 2
                continue
            if ch == '"':
                in_double = False
            i += 1
            continue

        if ch == "-" and nxt == "-":
            out.append("--")
            in_line_comment = True
            i += 2
            continue

        if ch == "/" and nxt == "*":
            out.append("/*")
            in_block_comment = True
            i += 2
            continue

        if ch == "'":
            in_single = True
            out.append(ch)
            i += 1
            continue

        if ch == '"':
            in_double = True
            out.append(ch)
            i += 1
            continue

        if ch == "%":
            out.append("%%")
            i += 1
            continue

        if ch == "?":
            out.append("%s")
            i += 1
            continue

        out.append(ch)
        i += 1

    return "".join(out)


def _normalize_pg_value(value: Any) -> Any:
    if isinstance(value, datetime):
        dt = value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    if isinstance(value, (dict, list)):
        return json.dumps(value)
    return value


class PostgresRow(Mapping[str, Any]):
    """Drop-in equivalent of `sqlite3.Row` supporting both index and column-name access."""

    def __init__(self, columns: Sequence[str], values: Sequence[Any]) -> None:
        self._columns = tuple(columns)
        self._index = {col: idx for idx, col in enumerate(self._columns)}
        self._values = tuple(_normalize_pg_value(v) for v in values)

    def __getitem__(self, key: str | int) -> Any:
        if isinstance(key, int):
            return self._values[key]
        return self._values[self._index[key]]

    def __iter__(self) -> Iterator[str]:
        return iter(self._columns)

    def __len__(self) -> int:
        return len(self._columns)

    def keys(self) -> tuple[str, ...]:
        return self._columns


class PostgresCursorWrapper:
    def __init__(self, raw_cursor: Any) -> None:
        self._cursor = raw_cursor

    def _columns(self) -> list[str]:
        desc = getattr(self._cursor, "description", None)
        if not desc:
            return []
        return [col[0] for col in desc]

    def fetchone(self) -> PostgresRow | None:
        row = self._cursor.fetchone()
        if row is None:
            return None
        return PostgresRow(self._columns(), row)

    def fetchall(self) -> list[PostgresRow]:
        rows = self._cursor.fetchall()
        if not rows:
            return []
        cols = self._columns()
        return [PostgresRow(cols, r) for r in rows]

    @property
    def rowcount(self) -> int:
        return int(getattr(self._cursor, "rowcount", -1))


class PostgresConnectionWrapper:
    """Thin DB-API wrapper translating SQLite conventions used by callers to PostgreSQL."""

    def __init__(self, raw_conn: Any) -> None:
        self._conn = raw_conn

    def execute(self, sql: str, params: Sequence[Any] = ()) -> PostgresCursorWrapper:
        stripped = sql.strip().upper().rstrip(";")
        if stripped in {"BEGIN IMMEDIATE", "BEGIN EXCLUSIVE"}:
            cur = self._conn.cursor()
            cur.execute("BEGIN")
            return PostgresCursorWrapper(cur)
        if stripped in {"COMMIT", "ROLLBACK", "BEGIN"}:
            cur = self._conn.cursor()
            cur.execute(stripped)
            return PostgresCursorWrapper(cur)
        if stripped.startswith("PRAGMA "):
            # SQLite-only pragma statements are safely ignored on PostgreSQL.
            return PostgresCursorWrapper(_EmptyCursor())

        pg_sql = translate_qmark_to_pyformat(sql)
        cur = self._conn.cursor()
        if params:
            cur.execute(pg_sql, tuple(params))
        else:
            cur.execute(pg_sql)
        return PostgresCursorWrapper(cur)

    def executemany(self, sql: str, seq_of_params: Sequence[Sequence[Any]]) -> PostgresCursorWrapper:
        pg_sql = translate_qmark_to_pyformat(sql)
        cur = self._conn.cursor()
        cur.executemany(pg_sql, [tuple(p) for p in seq_of_params])
        return PostgresCursorWrapper(cur)

    def execute_script(self, script_sql: str) -> None:
        cur = self._conn.cursor()
        cur.execute(script_sql)

    def close(self) -> None:
        self._conn.close()


class _EmptyCursor:
    description: list[Any] = []
    rowcount: int = 0

    def fetchone(self) -> None:
        return None

    def fetchall(self) -> list[Any]:
        return []


class PostgresDatabaseManager:
    """Pooled PostgreSQL manager implementing the exact `DatabaseManager` interface (P0-9).

    Connection sizing (documented 4:1 HTTP-thread-to-connection ratio):
    - BoundedThreadingHTTPServer defaults to AMR_MAX_CONCURRENT_REQUESTS=64.
    - ConnectionPool defaults to min_size=2, max_size=16, timeout=10.0s.
    """

    backend_name = "postgres"

    def __init__(
        self,
        database_url: str | None = None,
        backup_dir: Path | None = None,
        connector: Any | None = None,
        pool: Any | None = None,
        pool_min_size: int | None = None,
        pool_max_size: int | None = None,
        pool_timeout: float | None = None,
    ) -> None:
        self.database_url = (database_url or SETTINGS.database_url).strip()
        self.backup_dir = backup_dir or SETTINGS.backup_dir
        self._connector = connector
        self._pool = pool
        self.pool_min_size = max(1, int(pool_min_size if pool_min_size is not None else (os.environ.get("AMR_PG_POOL_MIN_SIZE") or "2")))
        self.pool_max_size = max(self.pool_min_size, int(pool_max_size if pool_max_size is not None else (os.environ.get("AMR_PG_POOL_MAX_SIZE") or "16")))
        self.pool_timeout = max(1.0, float(pool_timeout if pool_timeout is not None else (os.environ.get("AMR_PG_POOL_TIMEOUT") or "10.0")))
        self._local = threading.local()
        self._init_lock = threading.RLock()
        self._connections: list[PostgresConnectionWrapper] = []
        self._initialized = False

    def _ensure_pool(self) -> Any:
        if self._pool is not None:
            return self._pool
        try:
            from psycopg_pool import ConnectionPool  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "AMR_DATABASE_URL is configured for PostgreSQL, but 'psycopg_pool' is not installed. "
                "Install optional dependencies with: pip install -r backend/requirements-postgres.txt"
            ) from exc
        with self._init_lock:
            if self._pool is None:
                self._pool = ConnectionPool(
                    conninfo=self.database_url,
                    min_size=self.pool_min_size,
                    max_size=self.pool_max_size,
                    timeout=self.pool_timeout,
                    kwargs={"autocommit": True},
                    open=True,
                )
        return self._pool

    def _open_connection(self) -> PostgresConnectionWrapper:
        if self._connector is not None:
            raw_conn = self._connector(self.database_url)
            wrapped = PostgresConnectionWrapper(raw_conn)
            with self._init_lock:
                self._connections.append(wrapped)
            return wrapped
        pool = self._ensure_pool()
        raw_conn = pool.getconn(timeout=self.pool_timeout)
        return PostgresConnectionWrapper(raw_conn)

    def _release_connection(self, conn: PostgresConnectionWrapper) -> None:
        if self._pool is not None and self._connector is None:
            self._pool.putconn(conn._conn)

    def get_connection(self) -> PostgresConnectionWrapper:
        if self._connector is not None:
            conn = getattr(self._local, "conn", None)
            if conn is None:
                conn = self._open_connection()
                self._local.conn = conn
            if not self._initialized:
                self.initialize()
            return conn

        if not self._initialized:
            self.initialize()
        pool = self._ensure_pool()
        # Borrow/return semantics happen inside transaction() or caller context; for read
        # convenience keep a pool-backed wrapper checked out per-thread until released/closed.
        conn = getattr(self._local, "conn", None)
        if conn is None:
            raw_conn = pool.getconn(timeout=self.pool_timeout)
            conn = PostgresConnectionWrapper(raw_conn)
            self._local.conn = conn
            with self._init_lock:
                self._connections.append(conn)
        return conn

    def initialize(self) -> None:
        from backend.db import bootstrap_admin_from_env, seed_demo_surveillance, seed_reference_data

        with self._init_lock:
            if self._initialized:
                return
            pooled_temp = self._connector is None
            if pooled_temp:
                pool = self._ensure_pool()
                raw_conn = pool.getconn(timeout=self.pool_timeout)
                conn = PostgresConnectionWrapper(raw_conn)
            else:
                conn = getattr(self._local, "conn", None)
                if conn is None:
                    conn = self._open_connection()
                    self._local.conn = conn
            try:
                schema_sql = PG_SCHEMA_PATH.read_text(encoding="utf-8")
                conn.execute_script(schema_sql)
                seed_reference_data(conn)  # type: ignore[arg-type]
                bootstrap_admin_from_env(conn)  # type: ignore[arg-type]
                if SETTINGS.seed_demo_data:
                    seed_demo_surveillance(conn)  # type: ignore[arg-type]
                self._initialized = True
            finally:
                if pooled_temp:
                    pool.putconn(raw_conn)

    @contextmanager
    def transaction(self) -> Iterator[PostgresConnectionWrapper]:
        if self._pool is not None and self._connector is None:
            pool = self._ensure_pool()
            raw_conn = pool.getconn(timeout=self.pool_timeout)
            conn = PostgresConnectionWrapper(raw_conn)
            conn.execute("BEGIN")
            try:
                yield conn
                conn.execute("COMMIT")
            except Exception:
                try:
                    conn.execute("ROLLBACK")
                except Exception:
                    pass
                raise
            finally:
                pool.putconn(raw_conn)
            return

        conn = self.get_connection()
        conn.execute("BEGIN")
        try:
            yield conn
            conn.execute("COMMIT")
        except Exception:
            try:
                conn.execute("ROLLBACK")
            except Exception:
                pass
            raise

    def create_backup(self, reason: str = "manual") -> dict[str, Any]:
        pg_dump_bin = shutil.which("pg_dump")
        if not pg_dump_bin:
            raise RuntimeError(
                "pg_dump is not available on this host. Configure managed PostgreSQL backups "
                "or install postgresql-client to create manual snapshots."
            )
        backup_root = self.backup_dir.resolve()
        backup_root.mkdir(parents=True, exist_ok=True)
        safe_reason = "".join(c if c.isalnum() or c in "-_" else "_" for c in reason)[:32] or "manual"
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        filename = f"amr_nexus_pg_{stamp}_{safe_reason}_{uuid.uuid4().hex[:6]}.sql"
        target_path = (backup_root / filename).resolve()
        if target_path.parent != backup_root:
            raise ValueError("Resolved backup path escapes backup directory.")

        parsed = urlparse(self.database_url)
        env = os.environ.copy()
        if parsed.hostname:
            env["PGHOST"] = parsed.hostname
        if parsed.port:
            env["PGPORT"] = str(parsed.port)
        if parsed.username:
            env["PGUSER"] = unquote(parsed.username)
        if parsed.password:
            env["PGPASSWORD"] = unquote(parsed.password)
        db_name = parsed.path.lstrip("/")
        if db_name:
            env["PGDATABASE"] = unquote(db_name)
        sslmode_vals = parse_qs(parsed.query).get("sslmode")
        if sslmode_vals:
            env["PGSSLMODE"] = sslmode_vals[0]

        subprocess.run(
            [pg_dump_bin, "--no-owner", "--no-privileges", "--file", str(target_path)],
            check=True,
            env=env,
            capture_output=True,
            text=True,
        )

        existing = sorted(
            backup_root.glob("amr_nexus_pg_*.sql"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for stale in existing[SETTINGS.db_backup_keep :]:
            try:
                stale.unlink()
            except OSError:
                pass

        stat = target_path.stat()
        return {
            "filename": filename,
            "size_bytes": stat.st_size,
            "created_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat().replace("+00:00", "Z"),
            "reason": safe_reason,
            "engine": "postgres",
        }

    def list_backups(self) -> list[dict[str, Any]]:
        backup_root = self.backup_dir.resolve()
        if not backup_root.exists():
            return []
        files = sorted(
            backup_root.glob("amr_nexus_pg_*.sql"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        items: list[dict[str, Any]] = []
        for path in files:
            stat = path.stat()
            items.append(
                {
                    "filename": path.name,
                    "size_bytes": stat.st_size,
                    "created_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat().replace("+00:00", "Z"),
                    "engine": "postgres",
                }
            )
        return items

    def wal_checkpoint(self) -> None:
        # No-op for PostgreSQL; MVCC WAL checkpointing is managed by the server.
        return

    def close_all(self) -> None:
        with self._init_lock:
            if self._pool is not None and self._connector is None:
                for conn in self._connections:
                    try:
                        self._pool.putconn(conn._conn)
                    except Exception:
                        pass
                self._connections.clear()
                try:
                    self._pool.close()
                except Exception:
                    pass
                self._pool = None
            else:
                for conn in self._connections:
                    try:
                        conn.close()
                    except Exception:
                        pass
                self._connections.clear()
            self._initialized = False
        if hasattr(self._local, "conn"):
            delattr(self._local, "conn")
