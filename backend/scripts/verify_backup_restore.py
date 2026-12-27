"""
Verify SQLite backup integrity, foreign-key validity, append-only audit triggers,
and isolated restore drill row counts (pure stdlib).
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import tempfile
from pathlib import Path
from typing import Any

CRITICAL_TABLES: tuple[str, ...] = (
    "users",
    "predictions",
    "cases",
    "lab_queue",
    "alerts",
    "audit_events",
    "break_glass_sessions",
)
REQUIRED_TRIGGERS: frozenset[str] = frozenset(
    {
        "trg_audit_events_no_update",
        "trg_audit_events_no_delete",
    }
)


def verify_backup(backup_path: Path, source_path: Path | None = None) -> dict[str, Any]:
    if not backup_path.exists():
        raise FileNotFoundError(f"Backup file not found: {backup_path}")

    with tempfile.TemporaryDirectory(prefix="amr_restore_drill_") as tmp_dir:
        restore_path = Path(tmp_dir) / "restored.db"
        src = sqlite3.connect(f"file:{backup_path.resolve().as_posix()}?mode=ro", uri=True)
        dst = sqlite3.connect(str(restore_path))
        try:
            src.backup(dst)
        finally:
            src.close()
            dst.close()

        conn = sqlite3.connect(str(restore_path))
        try:
            conn.execute("PRAGMA foreign_keys = ON;")
            integrity = conn.execute("PRAGMA integrity_check;").fetchone()[0]
            fk_issues = [list(r) for r in conn.execute("PRAGMA foreign_key_check;").fetchall()]
            triggers = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='trigger'"
                ).fetchall()
            }
            missing_triggers = sorted(REQUIRED_TRIGGERS - triggers)
            present_tables = {
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            restored_counts: dict[str, int] = {}
            for table in CRITICAL_TABLES:
                if table in present_tables:
                    restored_counts[table] = int(
                        conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                    )

            # Confirm append-only trigger actively blocks mutation if any audit row exists
            audit_trigger_enforced = False
            if "audit_events" in present_tables and restored_counts.get("audit_events", 0) > 0:
                try:
                    conn.execute("DELETE FROM audit_events WHERE 1=1")
                    conn.rollback()
                except sqlite3.IntegrityError:
                    audit_trigger_enforced = True
            else:
                audit_trigger_enforced = len(missing_triggers) == 0

            source_mismatches: dict[str, dict[str, int]] = {}
            if source_path is not None and source_path.exists():
                src_ro = sqlite3.connect(
                    f"file:{source_path.resolve().as_posix()}?mode=ro", uri=True
                )
                try:
                    for table, restored_n in restored_counts.items():
                        src_n = int(
                            src_ro.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                        )
                        if src_n != restored_n:
                            source_mismatches[table] = {
                                "source": src_n,
                                "restored": restored_n,
                            }
                finally:
                    src_ro.close()

            ok = (
                integrity == "ok"
                and not fk_issues
                and not missing_triggers
                and audit_trigger_enforced
                and not source_mismatches
            )
            return {
                "ok": ok,
                "backup_file": backup_path.name,
                "integrity_check": integrity,
                "foreign_key_issues": fk_issues,
                "missing_triggers": missing_triggers,
                "audit_trigger_enforced": audit_trigger_enforced,
                "restored_counts": restored_counts,
                "source_mismatches": source_mismatches,
            }
        finally:
            conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run isolated restore drill and verify integrity of an AMR Nexus SQLite backup."
    )
    parser.add_argument("--backup-path", type=Path, required=True)
    parser.add_argument("--source-path", type=Path, default=None)
    args = parser.parse_args()

    result = verify_backup(args.backup_path, args.source_path)
    print(json.dumps(result, indent=2))
    if not result["ok"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
