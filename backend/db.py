"""
Thread-safe SQLite DatabaseManager with WAL mode, versioned schema migrations,
atomic BEGIN IMMEDIATE transactions, online backups, and strict separation between
reference catalogs and optional development surveillance demo seeding.
"""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from backend.config import SETTINGS
from backend.security import hash_password, validate_password_strength

INITIAL_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'analyst', 'clinician', 'viewer', 'interop_admin')),
    county TEXT,
    password_hash TEXT NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    token_version INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS predictions (
    id TEXT PRIMARY KEY,
    patient_id_hash TEXT NOT NULL,
    case_id TEXT,
    county TEXT NOT NULL,
    sub_county TEXT NOT NULL,
    facility_name TEXT NOT NULL,
    facility_type TEXT NOT NULL,
    sector TEXT NOT NULL,
    sub_sector TEXT,
    specimen_type TEXT NOT NULL,
    pathogen TEXT NOT NULL,
    pathogen_code TEXT NOT NULL,
    test_method TEXT NOT NULL,
    antibiotic_tested TEXT NOT NULL,
    antibiotic_class TEXT NOT NULL,
    aware_class TEXT NOT NULL,
    sir_result TEXT NOT NULL,
    collection_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    zone_diameter_mm REAL,
    mic_value REAL,
    esbl_flag TEXT,
    carbapenemase_flag TEXT,
    gene_markers_json TEXT NOT NULL DEFAULT '[]',
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    age_years INTEGER,
    sex TEXT,
    ward_type TEXT,
    infection_origin TEXT,
    recent_hospitalisation_12m TEXT,
    prior_antibiotic_exposure TEXT,
    prior_antibiotic_drug TEXT,
    prior_antibiotic_days INTEGER,
    mdr_probability REAL NOT NULL,
    mdr_flag INTEGER NOT NULL,
    confidence_tier TEXT NOT NULL,
    shap_top_feature TEXT NOT NULL,
    shap_value REAL NOT NULL,
    shap_summary TEXT NOT NULL,
    shap_contributions_json TEXT NOT NULL,
    source TEXT NOT NULL,
    fallback_used INTEGER NOT NULL DEFAULT 0,
    anomaly_score REAL NOT NULL DEFAULT 0,
    lab_status TEXT NOT NULL DEFAULT 'pending',
    confirmed_mdr INTEGER,
    outcome_notes TEXT,
    confirmed_at TEXT,
    confirmed_by TEXT,
    data_quality_score INTEGER NOT NULL DEFAULT 90
);

CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    patient_id_hash TEXT NOT NULL,
    county TEXT NOT NULL,
    facility_name TEXT NOT NULL,
    primary_pathogen TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('open', 'closed')),
    clinical_summary TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS case_notes (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    author_email TEXT NOT NULL,
    author_role TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS case_events (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    actor TEXT NOT NULL,
    summary TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS lab_queue (
    id TEXT PRIMARY KEY,
    prediction_id TEXT NOT NULL,
    patient_id_hash TEXT NOT NULL,
    county TEXT NOT NULL,
    facility_name TEXT NOT NULL,
    pathogen TEXT NOT NULL,
    specimen_type TEXT NOT NULL,
    priority TEXT NOT NULL,
    sla_status TEXT NOT NULL,
    status TEXT NOT NULL,
    assigned_to TEXT,
    escalated INTEGER NOT NULL DEFAULT 0,
    submitted_at TEXT NOT NULL,
    due_at TEXT NOT NULL,
    predicted_mdr INTEGER NOT NULL,
    lab_confirmed_mdr INTEGER,
    discrepancy_flag INTEGER,
    discrepancy_reason TEXT,
    drugs_tested_json TEXT NOT NULL DEFAULT '[]',
    technician TEXT,
    rejection_reason TEXT
);

CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    severity TEXT NOT NULL,
    status TEXT NOT NULL,
    sla_status TEXT NOT NULL,
    county TEXT NOT NULL,
    pathogen TEXT NOT NULL,
    sector TEXT NOT NULL,
    age_hours INTEGER NOT NULL DEFAULT 0,
    escalated INTEGER NOT NULL DEFAULT 0,
    assigned_to TEXT,
    root_cause_hint TEXT NOT NULL,
    case_id TEXT,
    action_id TEXT,
    resolution_notes TEXT,
    created_at TEXT NOT NULL,
    acknowledged_at TEXT,
    resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS actions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    alert_class TEXT NOT NULL,
    assignee TEXT NOT NULL,
    county TEXT NOT NULL,
    due_date TEXT NOT NULL,
    sla_status TEXT NOT NULL,
    status TEXT NOT NULL,
    playbook_steps_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS county_metrics (
    county TEXT PRIMARY KEY,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    isolates_n INTEGER NOT NULL,
    mdr_count INTEGER NOT NULL,
    hotspot_class TEXT NOT NULL,
    completeness_rate REAL NOT NULL,
    sector_split_json TEXT NOT NULL,
    top_pathogens_json TEXT NOT NULL,
    sub_counties_json TEXT NOT NULL,
    monthly_rates_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pathogen_profiles (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    who_priority TEXT NOT NULL,
    isolates_n INTEGER NOT NULL,
    mdr_count INTEGER NOT NULL,
    key_mechanisms_json TEXT NOT NULL,
    resistance_by_antibiotic_json TEXT NOT NULL,
    top_counties_json TEXT NOT NULL,
    monthly_trend_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS root_cause_drivers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    mdr_with_count INTEGER NOT NULL,
    total_with INTEGER NOT NULL,
    mdr_without_count INTEGER NOT NULL,
    total_without INTEGER NOT NULL,
    missing_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS driver_annotations (
    id TEXT PRIMARY KEY,
    driver_id TEXT NOT NULL,
    author TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (driver_id) REFERENCES root_cause_drivers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sampling_sites (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    site_type TEXT NOT NULL,
    county TEXT NOT NULL,
    sector TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    isolates_90d INTEGER NOT NULL DEFAULT 0,
    last_submission_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS glass_mappings (
    id TEXT PRIMARY KEY,
    source_field TEXT NOT NULL,
    local_value TEXT NOT NULL,
    glass_code TEXT,
    glass_label TEXT,
    mapped INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    ip_address TEXT NOT NULL,
    action TEXT NOT NULL,
    resource TEXT NOT NULL,
    result TEXT NOT NULL,
    details_json TEXT,
    timestamp TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_preferences (
    role TEXT PRIMARY KEY,
    email_enabled INTEGER NOT NULL DEFAULT 1,
    sms_enabled INTEGER NOT NULL DEFAULT 0,
    in_app_enabled INTEGER NOT NULL DEFAULT 1,
    desktop_enabled INTEGER NOT NULL DEFAULT 1,
    min_in_app_severity TEXT NOT NULL DEFAULT 'Low+',
    min_email_severity TEXT NOT NULL DEFAULT 'High+',
    min_sms_severity TEXT NOT NULL DEFAULT 'Critical',
    min_desktop_severity TEXT NOT NULL DEFAULT 'High+',
    quiet_hours TEXT NOT NULL DEFAULT '22:00–06:00 EAT (Critical bypasses quiet hours)',
    escalation_hours INTEGER NOT NULL DEFAULT 4,
    updated_by TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_log (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL,
    recipient_role TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL,
    sent_at TEXT NOT NULL
);
"""

INDEXES_SQL = """
CREATE INDEX IF NOT EXISTS idx_predictions_county_created ON predictions(county, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_predictions_patient_hash ON predictions(patient_id_hash);
CREATE INDEX IF NOT EXISTS idx_predictions_case_id ON predictions(case_id);
CREATE INDEX IF NOT EXISTS idx_predictions_lab_status ON predictions(lab_status);
CREATE INDEX IF NOT EXISTS idx_alerts_status_county ON alerts(status, county, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lab_queue_status_county ON lab_queue(status, county, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_events(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_email, timestamp DESC);
"""

STANDOUT_AMR_SQL = """
CREATE TABLE IF NOT EXISTS lab_readiness (
    id TEXT PRIMARY KEY,
    county TEXT NOT NULL,
    facility_name TEXT NOT NULL,
    reporting_month TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('operational', 'low_stock', 'stockout')),
    culture_media_ok INTEGER NOT NULL DEFAULT 1,
    missing_agents_json TEXT NOT NULL DEFAULT '[]',
    notes TEXT,
    updated_by TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interop_sync_log (
    id TEXT PRIMARY KEY,
    system TEXT NOT NULL,
    period TEXT,
    records_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS report_archive (
    id TEXT PRIMARY KEY,
    template_id TEXT NOT NULL,
    title TEXT NOT NULL,
    scope TEXT NOT NULL,
    format TEXT NOT NULL,
    period TEXT NOT NULL,
    created_by TEXT NOT NULL,
    summary_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lab_readiness_county ON lab_readiness(county, reporting_month DESC);
CREATE INDEX IF NOT EXISTS idx_report_archive_created ON report_archive(created_at DESC);
"""

MIGRATIONS: list[tuple[str, str]] = [
    ("001_initial_schema", INITIAL_SCHEMA_SQL),
    ("002_performance_indexes", INDEXES_SQL),
    ("003_standout_amr_features", STANDOUT_AMR_SQL),
]


class DatabaseManager:
    """Thread-local WAL SQLite manager with serialized write transactions & online backups."""

    def __init__(self, db_path: Path | None = None, backup_dir: Path | None = None) -> None:
        self.db_path = db_path or SETTINGS.db_path
        self.backup_dir = backup_dir or SETTINGS.backup_dir
        self._local = threading.local()
        self._write_lock = threading.RLock()
        self._init_lock = threading.RLock()
        self._connections: list[sqlite3.Connection] = []
        self._initialized = False

    def _open_connection(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(
            str(self.db_path),
            timeout=15.0,
            isolation_level=None,
            check_same_thread=False,
        )
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA busy_timeout = 5000;")
        with self._init_lock:
            self._connections.append(conn)
        return conn

    def get_connection(self) -> sqlite3.Connection:
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = self._open_connection()
            self._local.conn = conn
        if not self._initialized:
            self.initialize()
        return conn

    def initialize(self) -> None:
        with self._init_lock:
            if self._initialized:
                return
            conn = getattr(self._local, "conn", None)
            if conn is None:
                conn = self._open_connection()
                self._local.conn = conn
            with self._write_lock:
                run_migrations(conn)
                seed_reference_data(conn)
                bootstrap_admin_from_env(conn)
                if SETTINGS.seed_demo_data:
                    seed_demo_surveillance(conn)
            self._initialized = True

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        conn = self.get_connection()
        with self._write_lock:
            conn.execute("BEGIN IMMEDIATE")
            try:
                yield conn
                conn.execute("COMMIT")
            except Exception:
                try:
                    conn.execute("ROLLBACK")
                except sqlite3.Error:
                    pass
                raise

    def create_backup(self, reason: str = "manual") -> dict[str, Any]:
        conn = self.get_connection()
        backup_root = self.backup_dir.resolve()
        backup_root.mkdir(parents=True, exist_ok=True)
        safe_reason = "".join(c if c.isalnum() or c in "-_" else "_" for c in reason)[:32] or "manual"
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        filename = f"amr_nexus_{stamp}_{safe_reason}_{uuid.uuid4().hex[:6]}.db"
        target_path = (backup_root / filename).resolve()
        if target_path.parent != backup_root:
            raise ValueError("Resolved backup path escapes backup directory.")

        with self._write_lock:
            dest = sqlite3.connect(str(target_path))
            try:
                conn.backup(dest)
            finally:
                dest.close()

        # Enforce retention cap
        existing = sorted(backup_root.glob("amr_nexus_*.db"), key=lambda p: p.stat().st_mtime, reverse=True)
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
        }

    def list_backups(self) -> list[dict[str, Any]]:
        backup_root = self.backup_dir.resolve()
        if not backup_root.exists():
            return []
        files = sorted(backup_root.glob("amr_nexus_*.db"), key=lambda p: p.stat().st_mtime, reverse=True)
        items: list[dict[str, Any]] = []
        for path in files:
            stat = path.stat()
            items.append(
                {
                    "filename": path.name,
                    "size_bytes": stat.st_size,
                    "created_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat().replace("+00:00", "Z"),
                }
            )
        return items

    def wal_checkpoint(self) -> None:
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            try:
                with self._write_lock:
                    conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
            except sqlite3.Error:
                pass

    def close_all(self) -> None:
        self.wal_checkpoint()
        with self._init_lock:
            for conn in self._connections:
                try:
                    conn.close()
                except sqlite3.Error:
                    pass
            self._connections.clear()
            self._initialized = False
        if hasattr(self._local, "conn"):
            delattr(self._local, "conn")


def create_database_manager() -> Any:
    if SETTINGS.db_backend == "postgres":
        from backend.db_postgres import PostgresDatabaseManager

        return PostgresDatabaseManager(
            database_url=SETTINGS.database_url,
            backup_dir=SETTINGS.backup_dir,
        )
    return DatabaseManager()


db_manager = create_database_manager()


def get_connection() -> sqlite3.Connection:
    return db_manager.get_connection()


def run_migrations(conn: sqlite3.Connection) -> None:
    conn.execute("BEGIN IMMEDIATE")
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version TEXT PRIMARY KEY,
                applied_at TEXT NOT NULL
            )
            """
        )
        applied = {
            row[0] for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
        }
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        for version, sql in MIGRATIONS:
            if version in applied:
                continue
            for stmt in [s.strip() for s in sql.split(";") if s.strip()]:
                conn.execute(stmt)
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
                (version, now),
            )
        # Ensure additive AST, Magiorakos/BPPL 2024, origin, eligibility & idempotency columns exist
        pred_cols = {row[1] for row in conn.execute("PRAGMA table_info(predictions)").fetchall()}
        additive_pred_cols = [
            ("ast_flags_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("breakpoint_standard", "TEXT"),
            ("breakpoint_version", "TEXT"),
            ("interpreted_at", "TEXT"),
            ("admission_date", "TEXT"),
            ("isolate_eligibility", "TEXT NOT NULL DEFAULT 'diagnostic'"),
            ("resistance_profile", "TEXT"),
            ("priority_phenotypes_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("idempotency_key", "TEXT"),
            ("ast_panel_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("ml_meta_json", "TEXT NOT NULL DEFAULT '{}'"),
            ("deleted_at", "TEXT"),
            ("deleted_by", "TEXT"),
            ("delete_reason", "TEXT"),
            ("prior_otc_exposure", "TEXT NOT NULL DEFAULT 'unknown'"),
            ("prior_abx_source", "TEXT"),
        ]
        for col_name, col_def in additive_pred_cols:
            if col_name not in pred_cols:
                conn.execute(f"ALTER TABLE predictions ADD COLUMN {col_name} {col_def}")
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_predictions_idempotency ON predictions(idempotency_key) WHERE idempotency_key IS NOT NULL"
        )

        # Enforce append-only audit_events trail at the database layer
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_update
            BEFORE UPDATE ON audit_events
            BEGIN
                SELECT RAISE(ABORT, 'audit_events is append-only');
            END;
            """
        )
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_delete
            BEFORE DELETE ON audit_events
            BEGIN
                SELECT RAISE(ABORT, 'audit_events is append-only');
            END;
            """
        )

        lq_cols = {row[1] for row in conn.execute("PRAGMA table_info(lab_queue)").fetchall()}
        if "queue_reason" not in lq_cols:
            conn.execute("ALTER TABLE lab_queue ADD COLUMN queue_reason TEXT")
            conn.execute(
                """
                UPDATE lab_queue
                SET queue_reason = CASE
                    WHEN discrepancy_flag = 1 THEN 'Impossible Phenotype Hold'
                    WHEN priority IN ('Critical', 'Urgent') THEN 'High MDR Escalation'
                    ELSE 'Borderline ML Risk'
                END
                WHERE queue_reason IS NULL
                """
            )

        case_cols = {row[1] for row in conn.execute("PRAGMA table_info(cases)").fetchall()}
        for col_name, col_def in [
            ("ipc_bundle_json", "TEXT NOT NULL DEFAULT '{}'"),
            ("deleted_at", "TEXT"),
            ("deleted_by", "TEXT"),
            ("delete_reason", "TEXT"),
        ]:
            if col_name not in case_cols:
                conn.execute(f"ALTER TABLE cases ADD COLUMN {col_name} {col_def}")

        action_cols = {row[1] for row in conn.execute("PRAGMA table_info(actions)").fetchall()}
        for col_name, col_def in [
            ("completed_steps_json", "TEXT NOT NULL DEFAULT '[]'"),
            ("blocker_note", "TEXT"),
            ("linked_alert_id", "TEXT"),
        ]:
            if col_name not in action_cols:
                conn.execute(f"ALTER TABLE actions ADD COLUMN {col_name} {col_def}")

        alert_cols = {row[1] for row in conn.execute("PRAGMA table_info(alerts)").fetchall()}
        if "closure_reason" not in alert_cols:
            conn.execute("ALTER TABLE alerts ADD COLUMN closure_reason TEXT")

        glass_cols = {row[1] for row in conn.execute("PRAGMA table_info(glass_mappings)").fetchall()}
        for col_name, col_def in [
            ("terminology_system", "TEXT"),
            ("version", "TEXT"),
            ("approved_at", "TEXT"),
        ]:
            if col_name not in glass_cols:
                conn.execute(f"ALTER TABLE glass_mappings ADD COLUMN {col_name} {col_def}")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS report_archive (
                id TEXT PRIMARY KEY,
                template_id TEXT NOT NULL,
                title TEXT NOT NULL,
                scope TEXT NOT NULL,
                format TEXT NOT NULL,
                period TEXT NOT NULL,
                created_by TEXT NOT NULL,
                summary_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL
            )
            """
        )

        # Phase 2 security schema: TOTP MFA columns & audited emergency break-glass sessions
        user_cols = {row[1] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        for col_name, col_def in [
            ("mfa_enabled", "INTEGER NOT NULL DEFAULT 0"),
            ("mfa_secret", "TEXT"),
            ("mfa_recovery_hashes_json", "TEXT NOT NULL DEFAULT '[]'"),
        ]:
            if col_name not in user_cols:
                conn.execute(f"ALTER TABLE users ADD COLUMN {col_name} {col_def}")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS break_glass_sessions (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                actor_email TEXT NOT NULL,
                actor_role TEXT NOT NULL,
                target_county TEXT NOT NULL,
                resource TEXT,
                reason_code TEXT NOT NULL,
                justification TEXT NOT NULL,
                granted_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                reviewed_by TEXT,
                reviewed_at TEXT,
                review_note TEXT
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_break_glass_user_exp ON break_glass_sessions(user_id, target_county, expires_at DESC)"
        )
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def init_schema(conn: sqlite3.Connection) -> None:
    run_migrations(conn)


def bootstrap_admin_from_env(conn: sqlite3.Connection) -> None:
    """Optional headless first-run bootstrap strictly from server env var (never hardcoded)."""
    if not SETTINGS.bootstrap_admin_password:
        return
    existing = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    if existing > 0:
        return
    pw_err = validate_password_strength(
        SETTINGS.bootstrap_admin_password,
        SETTINGS.bootstrap_admin_email,
    )
    if pw_err:
        raise ValueError(f"AMR_BOOTSTRAP_ADMIN_PASSWORD rejected: {pw_err}")

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    uid = f"usr_{uuid.uuid4().hex[:8]}"
    conn.execute("BEGIN IMMEDIATE")
    try:
        conn.execute(
            """
            INSERT INTO users (
                id, email, full_name, role, county, password_hash,
                must_change_password, is_active, token_version, last_login_at, created_at
            ) VALUES (?, ?, ?, 'admin', NULL, ?, 0, 1, 1, NULL, ?)
            """,
            (
                uid,
                SETTINGS.bootstrap_admin_email,
                "System Administrator",
                hash_password(SETTINGS.bootstrap_admin_password),
                now,
            ),
        )
        conn.execute(
            """
            INSERT INTO audit_events (
                id, actor_email, actor_role, ip_address, action, resource, result, details_json, timestamp
            ) VALUES (?, ?, 'admin', '127.0.0.1', 'ADMIN_BOOTSTRAP_ENV', ?, 'success', NULL, ?)
            """,
            (f"aud_{uuid.uuid4().hex[:8]}", SETTINGS.bootstrap_admin_email, f"user/{uid}", now),
        )
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def _base_counties_catalog() -> list[dict[str, Any]]:
    return [
        {
            "county": "Nairobi", "lat": -1.2921, "lng": 36.8219, "n": 486, "mdr": 238,
            "hotspot": "Persistent", "completeness": 94.2,
            "top": [
                {"pathogen": "Klebsiella pneumoniae", "n": 158, "mdr_count": 96},
                {"pathogen": "Escherichia coli", "n": 142, "mdr_count": 68},
                {"pathogen": "Staphylococcus aureus", "n": 98, "mdr_count": 42},
            ],
            "sub": [
                {"sub_county": "Westlands", "n": 142, "mdr_count": 74},
                {"sub_county": "Langata", "n": 118, "mdr_count": 61},
                {"sub_county": "Embakasi South", "n": 126, "mdr_count": 63},
                {"sub_county": "Kasarani", "n": 100, "mdr_count": 40},
            ],
        },
        {
            "county": "Mombasa", "lat": -4.0435, "lng": 39.6682, "n": 312, "mdr": 140,
            "hotspot": "Persistent", "completeness": 91.5,
            "top": [
                {"pathogen": "Escherichia coli", "n": 112, "mdr_count": 54},
                {"pathogen": "Klebsiella pneumoniae", "n": 84, "mdr_count": 46},
                {"pathogen": "Pseudomonas aeruginosa", "n": 62, "mdr_count": 25},
            ],
            "sub": [
                {"sub_county": "Mvita", "n": 128, "mdr_count": 62},
                {"sub_county": "Kisauni", "n": 96, "mdr_count": 41},
                {"sub_county": "Likoni", "n": 88, "mdr_count": 37},
            ],
        },
        {
            "county": "Kisumu", "lat": -0.0917, "lng": 34.768, "n": 264, "mdr": 129,
            "hotspot": "Emerging", "completeness": 90.8,
            "top": [
                {"pathogen": "Acinetobacter baumannii", "n": 68, "mdr_count": 46},
                {"pathogen": "Klebsiella pneumoniae", "n": 82, "mdr_count": 43},
                {"pathogen": "Escherichia coli", "n": 74, "mdr_count": 26},
            ],
            "sub": [
                {"sub_county": "Kisumu Central", "n": 124, "mdr_count": 68},
                {"sub_county": "Kisumu East", "n": 78, "mdr_count": 35},
                {"sub_county": "Nyakach", "n": 62, "mdr_count": 26},
            ],
        },
        {
            "county": "Nakuru", "lat": -0.3031, "lng": 36.08, "n": 248, "mdr": 97,
            "hotspot": "Episodic", "completeness": 89.4,
            "top": [
                {"pathogen": "Staphylococcus aureus", "n": 88, "mdr_count": 38},
                {"pathogen": "Escherichia coli", "n": 92, "mdr_count": 34},
                {"pathogen": "Salmonella enterica", "n": 41, "mdr_count": 15},
            ],
            "sub": [
                {"sub_county": "Nakuru Town East", "n": 110, "mdr_count": 46},
                {"sub_county": "Naivasha", "n": 82, "mdr_count": 31},
                {"sub_county": "Gilgil", "n": 56, "mdr_count": 20},
            ],
        },
        {
            "county": "Uasin Gishu", "lat": 0.5143, "lng": 35.2698, "n": 215, "mdr": 73,
            "hotspot": "Baseline", "completeness": 93.1,
            "top": [
                {"pathogen": "Escherichia coli", "n": 89, "mdr_count": 31},
                {"pathogen": "Klebsiella pneumoniae", "n": 64, "mdr_count": 24},
                {"pathogen": "Staphylococcus aureus", "n": 42, "mdr_count": 12},
            ],
            "sub": [
                {"sub_county": "Ainabkoi", "n": 98, "mdr_count": 35},
                {"sub_county": "Kapseret", "n": 68, "mdr_count": 22},
                {"sub_county": "Soy", "n": 49, "mdr_count": 16},
            ],
        },
        {
            "county": "Kiambu", "lat": -1.1714, "lng": 36.8356, "n": 196, "mdr": 82,
            "hotspot": "Emerging", "completeness": 88.6,
            "top": [
                {"pathogen": "Escherichia coli", "n": 78, "mdr_count": 34},
                {"pathogen": "Staphylococcus aureus", "n": 66, "mdr_count": 27},
                {"pathogen": "Klebsiella pneumoniae", "n": 38, "mdr_count": 16},
            ],
            "sub": [
                {"sub_county": "Thika Town", "n": 84, "mdr_count": 38},
                {"sub_county": "Ruiru", "n": 62, "mdr_count": 26},
                {"sub_county": "Kikuyu", "n": 50, "mdr_count": 18},
            ],
        },
        {
            "county": "Kilifi", "lat": -3.6305, "lng": 39.8499, "n": 154, "mdr": 52,
            "hotspot": "Baseline", "completeness": 92.4,
            "top": [
                {"pathogen": "Salmonella enterica", "n": 48, "mdr_count": 19},
                {"pathogen": "Escherichia coli", "n": 62, "mdr_count": 20},
                {"pathogen": "Staphylococcus aureus", "n": 30, "mdr_count": 9},
            ],
            "sub": [
                {"sub_county": "Kilifi North", "n": 82, "mdr_count": 28},
                {"sub_county": "Malindi", "n": 72, "mdr_count": 24},
            ],
        },
        {
            "county": "Machakos", "lat": -1.5177, "lng": 37.2634, "n": 128, "mdr": 49,
            "hotspot": "Episodic", "completeness": 87.2,
            "top": [
                {"pathogen": "Escherichia coli", "n": 54, "mdr_count": 22},
                {"pathogen": "Klebsiella pneumoniae", "n": 36, "mdr_count": 16},
                {"pathogen": "Staphylococcus aureus", "n": 26, "mdr_count": 8},
            ],
            "sub": [
                {"sub_county": "Machakos Town", "n": 74, "mdr_count": 29},
                {"sub_county": "Mavoko", "n": 54, "mdr_count": 20},
            ],
        },
        {
            "county": "Kakamega", "lat": 0.2827, "lng": 34.7519, "n": 118, "mdr": 41,
            "hotspot": "Baseline", "completeness": 86.9,
            "top": [
                {"pathogen": "Escherichia coli", "n": 51, "mdr_count": 18},
                {"pathogen": "Klebsiella pneumoniae", "n": 33, "mdr_count": 13},
                {"pathogen": "Staphylococcus aureus", "n": 24, "mdr_count": 7},
            ],
            "sub": [
                {"sub_county": "Lurambi", "n": 72, "mdr_count": 26},
                {"sub_county": "Mumias West", "n": 46, "mdr_count": 15},
            ],
        },
        {
            "county": "Garissa", "lat": -0.4532, "lng": 39.646, "n": 76, "mdr": 30,
            "hotspot": "Emerging", "completeness": 82.4,
            "top": [
                {"pathogen": "Salmonella enterica", "n": 30, "mdr_count": 14},
                {"pathogen": "Escherichia coli", "n": 28, "mdr_count": 10},
            ],
            "sub": [
                {"sub_county": "Garissa Township", "n": 48, "mdr_count": 20},
                {"sub_county": "Dadaab", "n": 28, "mdr_count": 10},
            ],
        },
        {
            "county": "Nyeri", "lat": -0.4197, "lng": 36.951, "n": 82, "mdr": 25,
            "hotspot": "Baseline", "completeness": 91.0,
            "top": [
                {"pathogen": "Escherichia coli", "n": 39, "mdr_count": 12},
                {"pathogen": "Staphylococcus aureus", "n": 29, "mdr_count": 9},
            ],
            "sub": [
                {"sub_county": "Nyeri Central", "n": 50, "mdr_count": 16},
                {"sub_county": "Mathira", "n": 32, "mdr_count": 9},
            ],
        },
        {
            "county": "Meru", "lat": 0.0463, "lng": 37.6559, "n": 72, "mdr": 24,
            "hotspot": "Baseline", "completeness": 85.8,
            "top": [
                {"pathogen": "Escherichia coli", "n": 32, "mdr_count": 11},
                {"pathogen": "Klebsiella pneumoniae", "n": 22, "mdr_count": 8},
            ],
            "sub": [
                {"sub_county": "Imenti North", "n": 46, "mdr_count": 16},
                {"sub_county": "Tigania West", "n": 26, "mdr_count": 8},
            ],
        },
    ]


def seed_reference_data(conn: sqlite3.Connection) -> None:
    """Idempotent seeding of Kenyan reference catalogs (counties, WHO GLASS mappings, notification policies)."""
    existing_counties = conn.execute("SELECT COUNT(*) FROM county_metrics").fetchone()[0]
    if existing_counties > 0:
        return

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]
    use_demo_counts = SETTINGS.seed_demo_data

    conn.execute("BEGIN IMMEDIATE")
    try:
        for c in _base_counties_catalog():
            if use_demo_counts:
                n_val = c["n"]
                mdr_val = c["mdr"]
                rate = round((mdr_val / n_val) * 100.0, 1)
                human_n = round(n_val * 0.72)
                animal_n = round(n_val * 0.18)
                env_n = n_val - human_n - animal_n
                human_mdr = round(mdr_val * 0.78)
                animal_mdr = round(mdr_val * 0.14)
                env_mdr = mdr_val - human_mdr - animal_mdr
                sector_split = [
                    {"sector": "Human", "n": human_n, "mdr_count": human_mdr},
                    {"sector": "Animal", "n": animal_n, "mdr_count": animal_mdr},
                    {"sector": "Environment", "n": env_n, "mdr_count": env_mdr},
                ]
                monthly_rates = [
                    {
                        "month": m,
                        "county_rate": round(max(15.0, min(68.0, rate - 2.4 + idx * 0.9)), 1),
                        "national_rate": round(38.4 + idx * 0.85, 1),
                        "n": round(n_val / 6),
                    }
                    for idx, m in enumerate(months)
                ]
                hotspot = c["hotspot"]
                completeness = c["completeness"]
                top = c["top"]
                sub = c["sub"]
            else:
                n_val = 0
                mdr_val = 0
                hotspot = "Baseline"
                completeness = 0.0
                sector_split = [
                    {"sector": "Human", "n": 0, "mdr_count": 0},
                    {"sector": "Animal", "n": 0, "mdr_count": 0},
                    {"sector": "Environment", "n": 0, "mdr_count": 0},
                ]
                monthly_rates = [
                    {"month": m, "county_rate": 0.0, "national_rate": 0.0, "n": 0}
                    for m in months
                ]
                top = []
                sub = [{"sub_county": s["sub_county"], "n": 0, "mdr_count": 0} for s in c["sub"]]

            conn.execute(
                """
                INSERT INTO county_metrics (
                    county, latitude, longitude, isolates_n, mdr_count, hotspot_class,
                    completeness_rate, sector_split_json, top_pathogens_json, sub_counties_json, monthly_rates_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    c["county"], c["lat"], c["lng"], n_val, mdr_val, hotspot, completeness,
                    json.dumps(sector_split), json.dumps(top), json.dumps(sub), json.dumps(monthly_rates),
                ),
            )

        if use_demo_counts:
            pathogens = [
                (
                    "KPN", "Klebsiella pneumoniae", "Critical", 512, 286,
                    json.dumps(["ESBL (blaCTX-M-15)", "NDM-1 Carbapenemase", "KPC"]),
                    json.dumps([
                        {"antibiotic": "Ceftriaxone", "aware_class": "Watch", "resistant_n": 318, "tested_n": 490},
                        {"antibiotic": "Ciprofloxacin", "aware_class": "Watch", "resistant_n": 244, "tested_n": 468},
                        {"antibiotic": "Gentamicin", "aware_class": "Access", "resistant_n": 212, "tested_n": 452},
                        {"antibiotic": "Meropenem", "aware_class": "Watch", "resistant_n": 74, "tested_n": 410},
                        {"antibiotic": "Amikacin", "aware_class": "Access", "resistant_n": 58, "tested_n": 390},
                    ]),
                    json.dumps([{"county": "Nairobi", "n": 158, "mdr_count": 96}, {"county": "Mombasa", "n": 84, "mdr_count": 46}, {"county": "Kisumu", "n": 82, "mdr_count": 43}]),
                    json.dumps([{"month": m, "mdr_rate": round(51.2 + i * 1.1, 1), "n": 85} for i, m in enumerate(months)]),
                ),
                (
                    "ECO", "Escherichia coli", "Critical", 748, 298,
                    json.dumps(["ESBL (blaCTX-M)", "Fluoroquinolone gyrA", "blaNDM"]),
                    json.dumps([
                        {"antibiotic": "Ampicillin", "aware_class": "Access", "resistant_n": 584, "tested_n": 710},
                        {"antibiotic": "Ceftriaxone", "aware_class": "Watch", "resistant_n": 312, "tested_n": 702},
                        {"antibiotic": "Ciprofloxacin", "aware_class": "Watch", "resistant_n": 338, "tested_n": 698},
                        {"antibiotic": "Nitrofurantoin", "aware_class": "Access", "resistant_n": 68, "tested_n": 510},
                        {"antibiotic": "Meropenem", "aware_class": "Watch", "resistant_n": 34, "tested_n": 580},
                    ]),
                    json.dumps([{"county": "Nairobi", "n": 142, "mdr_count": 68}, {"county": "Mombasa", "n": 112, "mdr_count": 54}, {"county": "Nakuru", "n": 92, "mdr_count": 34}]),
                    json.dumps([{"month": m, "mdr_rate": round(36.5 + i * 0.8, 1), "n": 124} for i, m in enumerate(months)]),
                ),
                (
                    "SAU", "Staphylococcus aureus", "High", 418, 159,
                    json.dumps(["MRSA (mecA)", "MLS-B Inducible"]),
                    json.dumps([
                        {"antibiotic": "Oxacillin", "aware_class": "Access", "resistant_n": 154, "tested_n": 405},
                        {"antibiotic": "Erythromycin", "aware_class": "Watch", "resistant_n": 188, "tested_n": 398},
                        {"antibiotic": "Clindamycin", "aware_class": "Access", "resistant_n": 92, "tested_n": 384},
                        {"antibiotic": "Vancomycin", "aware_class": "Watch", "resistant_n": 4, "tested_n": 360},
                    ]),
                    json.dumps([{"county": "Nairobi", "n": 98, "mdr_count": 42}, {"county": "Nakuru", "n": 88, "mdr_count": 38}, {"county": "Kiambu", "n": 66, "mdr_count": 27}]),
                    json.dumps([{"month": m, "mdr_rate": round(34.8 + i * 0.7, 1), "n": 70} for i, m in enumerate(months)]),
                ),
                (
                    "ABA", "Acinetobacter baumannii", "Critical", 164, 112,
                    json.dumps(["OXA-23 Carbapenemase", "NDM-1", "Efflux AdeABC"]),
                    json.dumps([
                        {"antibiotic": "Meropenem", "aware_class": "Watch", "resistant_n": 106, "tested_n": 160},
                        {"antibiotic": "Ceftazidime", "aware_class": "Watch", "resistant_n": 128, "tested_n": 162},
                        {"antibiotic": "Amikacin", "aware_class": "Access", "resistant_n": 84, "tested_n": 156},
                        {"antibiotic": "Colistin", "aware_class": "Reserve", "resistant_n": 6, "tested_n": 140},
                    ]),
                    json.dumps([{"county": "Kisumu", "n": 68, "mdr_count": 46}, {"county": "Nairobi", "n": 52, "mdr_count": 38}, {"county": "Mombasa", "n": 44, "mdr_count": 28}]),
                    json.dumps([{"month": m, "mdr_rate": round(62.0 + i * 1.4, 1), "n": 27} for i, m in enumerate(months)]),
                ),
            ]
            drivers = [
                ("drv_prior_abx", "Prior antimicrobial exposure (last 90 days)", "Any recorded systemic or veterinary antimicrobial exposure prior to isolate collection.", 492, 840, 214, 910, 481),
                ("drv_hosp_12m", "Hospitalisation within past 12 months", "Inpatient admission >= 48 hours at any Kenyan Level 4-6 facility in the preceding year.", 418, 760, 298, 1080, 391),
                ("drv_devices", "Invasive medical devices (catheter / central line / vent)", "Presence of indwelling urinary catheter, central venous line, or mechanical ventilation.", 286, 470, 382, 1210, 551),
                ("drv_icu", "High-dependency / ICU / NICU admission", "Isolate collected while patient resided in an intensive care or neonatal intensive care unit.", 264, 390, 446, 1460, 381),
                ("drv_sector_effluent", "Downstream healthcare / agricultural runoff exposure", "Environmental or livestock sampling sites located downstream of referral hospital or abattoir drains.", 142, 274, 118, 368, 189),
            ]
        else:
            pathogens = [
                ("KPN", "Klebsiella pneumoniae", "Critical", 0, 0, json.dumps(["ESBL (blaCTX-M-15)", "NDM-1 Carbapenemase", "KPC"]), "[]", "[]", "[]"),
                ("ECO", "Escherichia coli", "Critical", 0, 0, json.dumps(["ESBL (blaCTX-M)", "Fluoroquinolone gyrA", "blaNDM"]), "[]", "[]", "[]"),
                ("SAU", "Staphylococcus aureus", "High", 0, 0, json.dumps(["MRSA (mecA)", "MLS-B Inducible"]), "[]", "[]", "[]"),
                ("ABA", "Acinetobacter baumannii", "Critical", 0, 0, json.dumps(["OXA-23 Carbapenemase", "NDM-1", "Efflux AdeABC"]), "[]", "[]", "[]"),
            ]
            drivers = [
                ("drv_prior_abx", "Prior antimicrobial exposure (last 90 days)", "Any recorded systemic or veterinary antimicrobial exposure prior to isolate collection.", 0, 0, 0, 0, 0),
                ("drv_hosp_12m", "Hospitalisation within past 12 months", "Inpatient admission >= 48 hours at any Kenyan Level 4-6 facility in the preceding year.", 0, 0, 0, 0, 0),
                ("drv_devices", "Invasive medical devices (catheter / central line / vent)", "Presence of indwelling urinary catheter, central venous line, or mechanical ventilation.", 0, 0, 0, 0, 0),
                ("drv_icu", "High-dependency / ICU / NICU admission", "Isolate collected while patient resided in an intensive care or neonatal intensive care unit.", 0, 0, 0, 0, 0),
                ("drv_sector_effluent", "Downstream healthcare / agricultural runoff exposure", "Environmental or livestock sampling sites located downstream of referral hospital or abattoir drains.", 0, 0, 0, 0, 0),
            ]

        conn.executemany(
            """
            INSERT INTO pathogen_profiles (
                code, name, who_priority, isolates_n, mdr_count, key_mechanisms_json,
                resistance_by_antibiotic_json, top_counties_json, monthly_trend_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            pathogens,
        )
        conn.executemany(
            """
            INSERT INTO root_cause_drivers (
                id, name, description, mdr_with_count, total_with,
                mdr_without_count, total_without, missing_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            drivers,
        )

        glass = [
            ("gm_1", "pathogen", "Klebsiella pneumoniae", "KPN", "Klebsiella pneumoniae (GLASS-BLOOD/URINE)", 1, "SNOMED CT", "2026.1", now),
            ("gm_2", "pathogen", "Escherichia coli", "ECO", "Escherichia coli (GLASS-BLOOD/URINE)", 1, "SNOMED CT", "2026.1", now),
            ("gm_3", "pathogen", "Staphylococcus aureus", "SAU", "Staphylococcus aureus (GLASS-BLOOD)", 1, "SNOMED CT", "2026.1", now),
            ("gm_4", "antibiotic", "Ceftriaxone", "CRO", "Ceftriaxone (WHO Watch)", 1, "WHO ATC / LOINC", "2026.1", now),
            ("gm_5", "antibiotic", "Meropenem", "MEM", "Meropenem (WHO Watch)", 1, "WHO ATC / LOINC", "2026.1", now),
            ("gm_6", "specimen", "Milk (Mastitis)", None, None, 0, "SNOMED CT", "2026.1", None),
        ]
        conn.executemany(
            """
            INSERT INTO glass_mappings (
                id, source_field, local_value, glass_code, glass_label, mapped,
                terminology_system, version, approved_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            glass,
        )

        quiet = "22:00–06:00 EAT (Critical bypasses quiet hours)"
        notif_prefs = [
            ("admin", 1, 1, 1, 1, "Low+", "High+", "Critical", "High+", quiet, 2, "system", now),
            ("analyst", 1, 0, 1, 1, "Low+", "Medium+", "Critical", "High+", quiet, 4, "system", now),
            ("clinician", 1, 1, 1, 1, "Medium+", "High+", "Critical", "High+", quiet, 2, "system", now),
            ("viewer", 0, 0, 1, 0, "High+", "Critical", "Off", "Off", quiet, 24, "system", now),
        ]
        conn.executemany(
            """
            INSERT INTO notification_preferences (
                role, email_enabled, sms_enabled, in_app_enabled, desktop_enabled,
                min_in_app_severity, min_email_severity, min_sms_severity, min_desktop_severity,
                quiet_hours, escalation_hours, updated_by, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            notif_prefs,
        )
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise

    # Seed baseline lab_readiness separately so existing DBs upgrading to migration 003 receive rows
    if conn.execute("SELECT COUNT(*) FROM lab_readiness").fetchone()[0] == 0:
        month = datetime.now(timezone.utc).strftime("%Y-%m")
        demo = SETTINGS.seed_demo_data
        readiness_rows = [
            ("lr_nrb", "Nairobi", "Kenyatta National Hospital Micro Lab", month, "operational", 1, json.dumps([]), "Full VITEK 2 & disk panel operational.", "system", now),
            ("lr_mba", "Mombasa", "Coast General Teaching & Referral", month, "operational", 1, json.dumps([]), "Routine blood & urine AST operational.", "system", now),
            ("lr_ksm", "Kisumu", "Jaramogi Oginga Odinga TRH", month, "low_stock" if demo else "operational", 1, json.dumps(["Meropenem"] if demo else []), "Low Meropenem 10ug disk reserve; replenishment requested." if demo else "Operational.", "system", now),
            ("lr_grs", "Garissa", "Garissa County Referral Lab", month, "stockout" if demo else "operational", 0 if demo else 1, json.dumps(["Meropenem", "Ceftriaxone"] if demo else []), "Cephalosporin & carbapenem disk stockout. 0% resistance reflects an untested blind spot." if demo else "Operational.", "system", now),
            ("lr_nyr", "Nyeri", "Nyeri County Referral Lab", month, "operational", 1, json.dumps([]), "Routine AST panel active.", "system", now),
        ]
        conn.execute("BEGIN IMMEDIATE")
        try:
            conn.executemany(
                """
                INSERT INTO lab_readiness (
                    id, county, facility_name, reporting_month, status, culture_media_ok,
                    missing_agents_json, notes, updated_by, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                readiness_rows,
            )
            conn.execute("COMMIT")
        except Exception:
            try:
                conn.execute("ROLLBACK")
            except sqlite3.Error:
                pass
            raise


def seed_demo_surveillance(conn: sqlite3.Connection) -> None:
    """Seeds Kenyan demonstration surveillance isolates, cases, alerts & sites in development mode only."""
    existing_preds = conn.execute("SELECT COUNT(*) FROM predictions").fetchone()[0]
    if existing_preds > 0:
        return

    predictions = [
        (
            "pred_ke_001", "pt_8f3a91c2", "CASE-KE-2026-0142", "Nairobi", "Westlands",
            "Kenyatta National Hospital", "National Referral Hospital", "Human", "Inpatient Acute",
            "Blood", "Klebsiella pneumoniae", "KPN", "Vitek 2 Automated MIC", "Ceftriaxone",
            "3rd Gen Cephalosporin", "Watch", "R", "2026-11-27", "2026-11-27T09:14:00Z",
            None, 32.0, "yes", "no", json.dumps(["blaCTX-M-15"]), -1.3013, 36.807,
            61, "female", "ICU", "hospital", "yes", "yes", "Ceftriaxone", 7,
            0.89, 1, "High", "prior_antibiotic_exposure", 0.24,
            "Prior 3rd-generation cephalosporin exposure (+0.24) and ICU admission (+0.18) strongly drive MDR probability.",
            json.dumps([
                {"feature": "prior_antibiotic_exposure", "label": "Prior antibiotic exposure (7d)", "value": 0.24, "direction": "increases_risk"},
                {"feature": "ward_type_icu", "label": "ICU ward setting", "value": 0.18, "direction": "increases_risk"},
                {"feature": "esbl_flag", "label": "ESBL screen positive", "value": 0.16, "direction": "increases_risk"},
            ]),
            "ml", 0, 0.14, "confirmed", 1, "Confirmed ESBL-producing K. pneumoniae resistant to 4 classes.",
            "2026-11-28T11:20:00Z", "lab.nairobi@health.go.ke", 96,
        ),
        (
            "pred_ke_002", "pt_4c19e0b7", "CASE-KE-2026-0145", "Mombasa", "Mvita",
            "Coast General Teaching & Referral Hospital", "County Referral Hospital", "Human", "Inpatient Acute",
            "Urine", "Escherichia coli", "ECO", "Kirby-Bauer Disk Diffusion", "Ciprofloxacin",
            "Fluoroquinolone", "Watch", "R", "2026-11-26", "2026-11-26T14:40:00Z",
            13.0, None, "yes", "unknown", json.dumps(["blaTEM"]), -4.0435, 39.6682,
            38, "female", "Medical", "community", "no", "yes", "Ciprofloxacin", 5,
            0.54, 1, "Borderline", "sir_result_r", 0.14,
            "Fluoroquinolone resistance (+0.14) and prior outpatient quinolone use (+0.11) place isolate in borderline MDR range.",
            json.dumps([
                {"feature": "sir_result_r", "label": "Ciprofloxacin R phenotype", "value": 0.14, "direction": "increases_risk"},
                {"feature": "prior_antibiotic_exposure", "label": "Prior Ciprofloxacin (5d)", "value": 0.11, "direction": "increases_risk"},
                {"feature": "infection_origin_community", "label": "Community-onset episode", "value": -0.09, "direction": "decreases_risk"},
            ]),
            "ml", 0, 0.19, "in_queue", None, None, None, None, 91,
        ),
        (
            "pred_ke_003", "pt_7d22a51e", "CASE-KE-2026-0148", "Kisumu", "Kisumu Central",
            "Jaramogi Oginga Odinga Teaching & Referral Hospital", "County Referral Hospital", "Human", "Inpatient Acute",
            "Blood", "Acinetobacter baumannii", "ABA", "Vitek 2 Automated MIC", "Meropenem",
            "Carbapenem", "Watch", "R", "2026-11-28", "2026-11-28T06:55:00Z",
            None, 16.0, "no", "yes", json.dumps(["blaOXA-23", "blaNDM-1"]), -0.0917, 34.768,
            4, "male", "NICU", "hospital", "yes", "yes", "Meropenem", 9,
            0.94, 1, "High", "carbapenemase_flag", 0.31,
            "Carbapenemase detection (+0.31) and NICU bloodstream source (+0.21) indicate critical MDR risk.",
            json.dumps([
                {"feature": "carbapenemase_flag", "label": "Carbapenemase positive", "value": 0.31, "direction": "increases_risk"},
                {"feature": "ward_type_nicu", "label": "NICU ward setting", "value": 0.21, "direction": "increases_risk"},
                {"feature": "pathogen_aba", "label": "Acinetobacter baumannii", "value": 0.17, "direction": "increases_risk"},
            ]),
            "ml", 0, 0.87, "in_queue", None, None, None, None, 98,
        ),
        (
            "pred_ke_004", "pt_9a04c812", None, "Nakuru", "Nakuru Town East",
            "Nakuru County Dairy Sentinel Coop", "Veterinary Sentinel", "Animal", "Livestock (Dairy)",
            "Milk (Mastitis)", "Staphylococcus aureus", "SAU", "Kirby-Bauer Disk Diffusion", "Oxacillin",
            "Penicillinase-stable Penicillin", "Access", "R", "2026-11-25", "2026-11-25T11:30:00Z",
            10.0, None, "no", "no", json.dumps(["mecA"]), -0.3031, 36.08,
            None, "unknown", None, "community", "unknown", "yes", "Oxytetracycline", 4,
            0.68, 1, "Moderate", "sir_result_r", 0.22,
            "Oxacillin resistance (+0.22) and dry-cow tetracycline exposure (+0.15) suggest MRSA-associated bovine mastitis.",
            json.dumps([
                {"feature": "sir_result_r", "label": "Oxacillin R phenotype", "value": 0.22, "direction": "increases_risk"},
                {"feature": "prior_antibiotic_exposure", "label": "Tetracycline herd exposure", "value": 0.15, "direction": "increases_risk"},
            ]),
            "fallback", 1, 0.42, "confirmed", 1, "Confirmed mecA-positive livestock S. aureus.",
            "2026-11-26T16:10:00Z", "dvs.nakuru@kilimo.go.ke", 88,
        ),
        (
            "pred_ke_005", "pt_1b55d940", None, "Uasin Gishu", "Ainabkoi",
            "Moi Teaching and Referral Hospital", "National Referral Hospital", "Human", "Outpatient",
            "Wound / Pus", "Staphylococcus aureus", "SAU", "Kirby-Bauer Disk Diffusion", "Gentamicin",
            "Aminoglycoside", "Access", "S", "2026-11-24", "2026-11-24T13:15:00Z",
            22.0, None, "no", "no", json.dumps([]), 0.5143, 35.2698,
            27, "male", "Outpatient", "community", "no", "no", None, None,
            0.16, 0, "High", "sir_result_s", -0.21,
            "Aminoglycoside susceptibility (-0.21) and absence of prior antibiotic exposure (-0.12) indicate low MDR likelihood.",
            json.dumps([
                {"feature": "sir_result_s", "label": "Gentamicin S phenotype", "value": -0.21, "direction": "decreases_risk"},
                {"feature": "prior_antibiotic_no", "label": "No prior antibiotic exposure", "value": -0.12, "direction": "decreases_risk"},
            ]),
            "ml", 0, 0.08, "confirmed", 0, "Confirmed MSSA susceptible to first-line agents.",
            "2026-11-25T09:45:00Z", "lab.mtrh@health.go.ke", 94,
        ),
        (
            "pred_ke_006", "pt_2e88f310", None, "Nairobi", "Embakasi South",
            "Dandora Wastewater Sentinel Station", "Environmental Sentinel", "Environment", "Wastewater Effluent",
            "Wastewater", "Escherichia coli", "ECO", "Broth Microdilution", "Meropenem",
            "Carbapenem", "Watch", "R", "2026-11-23", "2026-11-23T15:50:00Z",
            None, 16.0, "yes", "yes", json.dumps(["blaNDM"]), -1.249, 36.898,
            None, "unknown", None, "unknown", "unknown", "unknown", None, None,
            0.86, 1, "High", "carbapenemase_flag", 0.28,
            "Carbapenemase positivity (+0.28) in municipal wastewater sentinel sample flags environmental reservoir.",
            json.dumps([
                {"feature": "carbapenemase_flag", "label": "Carbapenemase positive", "value": 0.28, "direction": "increases_risk"},
                {"feature": "esbl_flag", "label": "ESBL screen positive", "value": 0.16, "direction": "increases_risk"},
            ]),
            "ml", 0, 0.79, "pending", None, None, None, None, 85,
        ),
        (
            "pred_ke_007", "pt_6a41b709", None, "Kilifi", "Kilifi North",
            "Kilifi County Referral Hospital", "County Referral Hospital", "Human", "Outpatient",
            "Stool", "Salmonella enterica", "SEN", "Kirby-Bauer Disk Diffusion", "Azithromycin",
            "Macrolide", "Watch", "S", "2026-11-22", "2026-11-22T10:05:00Z",
            24.0, None, "no", "no", json.dumps([]), -3.6305, 39.8499,
            19, "female", "Outpatient", "community", "no", "no", None, None,
            0.22, 0, "High", "sir_result_s", -0.18,
            "Azithromycin susceptibility (-0.18) supports low multidrug resistance likelihood.",
            json.dumps([
                {"feature": "sir_result_s", "label": "Azithromycin S phenotype", "value": -0.18, "direction": "decreases_risk"},
            ]),
            "fallback", 1, 0.11, "pending", None, None, None, None, 89,
        ),
        (
            "pred_ke_008", "pt_8f3a91c2", "CASE-KE-2026-0142", "Nairobi", "Westlands",
            "Kenyatta National Hospital", "National Referral Hospital", "Human", "Inpatient Acute",
            "Wound / Pus", "Klebsiella pneumoniae", "KPN", "Vitek 2 Automated MIC", "Amikacin",
            "Aminoglycoside", "Access", "S", "2026-11-23", "2026-11-23T08:30:00Z",
            None, 4.0, "yes", "no", json.dumps(["blaCTX-M-15"]), -1.3013, 36.807,
            61, "female", "Surgical", "hospital", "yes", "yes", "Ceftriaxone", 4,
            0.73, 1, "Moderate", "esbl_flag", 0.2,
            "ESBL phenotype (+0.20) and hospital-acquired surgical wound (+0.15) keep MDR probability elevated despite Amikacin S.",
            json.dumps([
                {"feature": "esbl_flag", "label": "ESBL screen positive", "value": 0.2, "direction": "increases_risk"},
                {"feature": "infection_origin_hospital", "label": "Hospital-acquired episode", "value": 0.15, "direction": "increases_risk"},
                {"feature": "amikacin_s", "label": "Amikacin susceptible", "value": -0.1, "direction": "decreases_risk"},
            ]),
            "ml", 0, 0.15, "confirmed", 1, "Same patient episode; switched to targeted aminoglycoside therapy.",
            "2026-11-24T12:00:00Z", "lab.nairobi@health.go.ke", 95,
        ),
    ]

    conn.execute("BEGIN IMMEDIATE")
    try:
        conn.executemany(
            """
            INSERT INTO predictions (
                id, patient_id_hash, case_id, county, sub_county, facility_name, facility_type,
                sector, sub_sector, specimen_type, pathogen, pathogen_code, test_method,
                antibiotic_tested, antibiotic_class, aware_class, sir_result, collection_date,
                created_at, zone_diameter_mm, mic_value, esbl_flag, carbapenemase_flag,
                gene_markers_json, latitude, longitude, age_years, sex, ward_type,
                infection_origin, recent_hospitalisation_12m, prior_antibiotic_exposure,
                prior_antibiotic_drug, prior_antibiotic_days, mdr_probability, mdr_flag,
                confidence_tier, shap_top_feature, shap_value, shap_summary,
                shap_contributions_json, source, fallback_used, anomaly_score, lab_status,
                confirmed_mdr, outcome_notes, confirmed_at, confirmed_by, data_quality_score
            ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )
            """,
            predictions,
        )

        cases = [
            (
                "CASE-KE-2026-0142", "pt_8f3a91c2", "Nairobi", "Kenyatta National Hospital",
                "Klebsiella pneumoniae", "open",
                "61F ICU/Surgical patient with recurrent blaCTX-M-15 K. pneumoniae bacteraemia and wound isolate.",
                "2026-11-23T08:30:00Z", "2026-11-28T11:20:00Z",
            ),
            (
                "CASE-KE-2026-0145", "pt_4c19e0b7", "Mombasa", "Coast General Teaching & Referral Hospital",
                "Escherichia coli", "open",
                "38F community-onset ciprofloxacin-resistant UTI pending confirmatory ESBL/MDR panel.",
                "2026-11-26T14:40:00Z", "2026-11-26T15:00:00Z",
            ),
            (
                "CASE-KE-2026-0148", "pt_7d22a51e", "Kisumu", "Jaramogi Oginga Odinga Teaching & Referral Hospital",
                "Acinetobacter baumannii", "open",
                "NICU bloodstream carbapenem-resistant A. baumannii (blaNDM-1) requiring urgent IPC escalation.",
                "2026-11-28T06:55:00Z", "2026-11-28T09:10:00Z",
            ),
        ]
        conn.executemany(
            """
            INSERT INTO cases (id, patient_id_hash, county, facility_name, primary_pathogen, status, clinical_summary, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            cases,
        )

        case_notes = [
            ("cn_1", "CASE-KE-2026-0142", "lab.nairobi@health.go.ke", "clinician", "Escalated from ceftriaxone to amikacin after surgical wound culture confirmation.", "2026-11-27T10:15:00Z"),
            ("cn_2", "CASE-KE-2026-0148", "county.kisumu@health.go.ke", "analyst", "NICU cohorting initiated; awaiting repeat blood culture clearance.", "2026-11-28T10:05:00Z"),
        ]
        conn.executemany(
            "INSERT INTO case_notes (id, case_id, author_email, author_role, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            case_notes,
        )

        case_events = [
            ("ev_1", "CASE-KE-2026-0142", "created", "system", "Case created and linked from KNH isolate pred_ke_008.", "2026-11-23T08:30:00Z"),
            ("ev_2", "CASE-KE-2026-0142", "linked", "lab.nairobi@health.go.ke", "Linked bloodstream isolate pred_ke_001 (K. pneumoniae).", "2026-11-27T09:14:00Z"),
            ("ev_3", "CASE-KE-2026-0145", "created", "system", "Case created from Coast General UTI isolate pred_ke_002.", "2026-11-26T14:40:00Z"),
            ("ev_4", "CASE-KE-2026-0148", "created", "system", "Critical NICU case opened from Kisumu isolate pred_ke_003.", "2026-11-28T06:55:00Z"),
        ]
        conn.executemany(
            "INSERT INTO case_events (id, case_id, event_type, actor, summary, timestamp) VALUES (?, ?, ?, ?, ?, ?)",
            case_events,
        )

        lab_queue = [
            ("lq_001", "pred_ke_003", "pt_7d22a51e", "Kisumu", "Jaramogi Oginga Odinga TRH", "Acinetobacter baumannii", "Blood", "Urgent", "breached", "acknowledged", "Dr. Grace Ochieng", 1, "2026-11-28T07:05:00Z", "2026-11-28T19:05:00Z", 1, None, None, None, json.dumps(["Meropenem:R"]), None, None),
            ("lq_002", "pred_ke_002", "pt_4c19e0b7", "Mombasa", "Coast General TRH", "Escherichia coli", "Urine", "High", "at_risk", "queued", "Lab Tech Omar", 0, "2026-11-26T15:00:00Z", "2026-11-29T15:00:00Z", 1, None, None, None, json.dumps(["Ciprofloxacin:R"]), None, None),
            ("lq_003", "pred_ke_001", "pt_8f3a91c2", "Nairobi", "Kenyatta National Hospital", "Klebsiella pneumoniae", "Blood", "Urgent", "met", "completed", "lab.nairobi@health.go.ke", 0, "2026-11-27T09:20:00Z", "2026-11-28T09:20:00Z", 1, 1, 0, None, json.dumps(["Ceftriaxone:R", "Amikacin:S"]), "lab.nairobi@health.go.ke", None),
        ]
        conn.executemany(
            """
            INSERT INTO lab_queue (
                id, prediction_id, patient_id_hash, county, facility_name, pathogen, specimen_type,
                priority, sla_status, status, assigned_to, escalated, submitted_at, due_at,
                predicted_mdr, lab_confirmed_mdr, discrepancy_flag, discrepancy_reason, drugs_tested_json, technician, rejection_reason
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            lab_queue,
        )

        alerts = [
            ("alt_001", "Carbapenem-resistant Acinetobacter cluster in Kisumu NICU", "3 isolates with blaNDM-1/OXA-23 detected at Jaramogi Oginga Odinga TRH within 72h.", "Critical", "open", "breached", "Kisumu", "Acinetobacter baumannii", "Human", 29, 1, "Dr. Grace Ochieng", "NICU carbapenem exposure + shared ventilator circuit", "CASE-KE-2026-0148", "act_001", None, "2026-11-28T07:15:00Z", None, None),
            ("alt_002", "Nairobi ESBL Klebsiella exceedance above 95th percentile", "Weekly MDR prevalence in Nairobi inpatient blood/wound isolates reached 49.0% vs 40.7% baseline.", "High", "acknowledged", "at_risk", "Nairobi", "Klebsiella pneumoniae", "Human", 18, 0, "Dr. Kamau Mwangi", "Empirical 3rd-gen cephalosporin overuse in acute wards", "CASE-KE-2026-0142", "act_002", None, "2026-11-28T18:30:00Z", "2026-11-28T20:00:00Z", None),
            ("alt_003", "Environmental NDM E. coli detection at Dandora Wastewater", "Carbapenem-resistant E. coli (MIC 16 mg/L) recovered from municipal effluent sentinel.", "High", "open", "on_track", "Nairobi", "Escherichia coli", "Environment", 9, 0, None, "Downstream hospital & urban effluent convergence", None, None, None, "2026-11-29T03:00:00Z", None, None),
            ("alt_004", "Nakuru dairy mastitis MRSA anomaly", "mecA-positive S. aureus isolated from cooperative bulk milk surveillance sample.", "Medium", "resolved", "met", "Nakuru", "Staphylococcus aureus", "Animal", 52, 0, "Dr. Peter Kiprop", "Dry-cow oxytetracycline misuse on 2 farms", None, "act_003", "Farm-level mastitis protocol and milk withdrawal enforced.", "2026-11-26T10:00:00Z", "2026-11-26T12:00:00Z", "2026-11-27T14:00:00Z"),
        ]
        conn.executemany(
            """
            INSERT INTO alerts (
                id, title, description, severity, status, sla_status, county, pathogen, sector,
                age_hours, escalated, assigned_to, root_cause_hint, case_id, action_id,
                resolution_notes, created_at, acknowledged_at, resolved_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            alerts,
        )

        actions = [
            ("act_001", "NICU environmental swabbing & contact precautions audit", "Carbapenem-Resistant Organism Cluster", "Dr. Grace Ochieng", "Kisumu", "2026-11-29", "breached", "in_progress", json.dumps(["Isolate index and contact neonates in cohort bay", "Collect sink drain and incubator surface swabs", "Audit meropenem prescribing justification with neonatology lead"])),
            ("act_002", "ICU empirical ceftriaxone stewardship review", "Persistent ESBL Excess", "Dr. Kamau Mwangi", "Nairobi", "2026-12-01", "at_risk", "open", json.dumps(["Review 14-day Watch-class antimicrobial consumption in ICU", "Enforce 48-hour culture de-escalation review"])),
            ("act_003", "Dairy herd mastitis withdrawal & hygiene extension visit", "One Health Zoonotic AMR Signal", "Dr. Peter Kiprop (DVS)", "Nakuru", "2026-12-04", "on_track", "open", json.dumps(["Verify milk withdrawal compliance on affected farms", "Replace routine oxytetracycline dry-cow therapy with targeted culture"])),
        ]
        conn.executemany(
            "INSERT INTO actions (id, title, alert_class, assignee, county, due_date, sla_status, status, playbook_steps_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            actions,
        )

        conn.execute(
            "INSERT INTO driver_annotations (id, driver_id, author, text, created_at) VALUES (?, ?, ?, ?, ?)",
            ("ann_1", "drv_prior_abx", "MoH Surveillance Epidemiology Unit", "Strongest modifiable driver across both ICU and outpatient urinary cohorts; Watch-class dispensing audits underway.", "2026-11-24T10:00:00Z"),
        )

        sites = [
            ("site_knh", "Kenyatta National Hospital Micro Lab", "Referral Hospital", "Nairobi", "Human", -1.3013, 36.807, 1, 312, "2026-11-28T14:20:00Z"),
            ("site_cgtrh", "Coast General Teaching & Referral Hospital", "Referral Hospital", "Mombasa", "Human", -4.0512, 39.6712, 1, 214, "2026-11-28T09:15:00Z"),
            ("site_jootrh", "Jaramogi Oginga Odinga TRH", "Referral Hospital", "Kisumu", "Human", -0.0888, 34.7715, 1, 188, "2026-11-28T07:05:00Z"),
            ("site_nakuru_dairy", "Nakuru County Dairy Sentinel Coop", "Dairy Cooperative", "Nakuru", "Animal", -0.296, 36.071, 1, 94, "2026-11-26T12:10:00Z"),
            ("site_dandora_ww", "Dandora Wastewater Sentinel Station", "Wastewater Sentinel", "Nairobi", "Environment", -1.249, 36.898, 1, 68, "2026-11-23T16:12:00Z"),
            ("site_kiambu_ab", "Thika Livestock Abattoir Sentinel", "Livestock Abattoir", "Kiambu", "Animal", -1.0332, 37.0693, 1, 76, "2026-11-25T15:40:00Z"),
        ]
        conn.executemany(
            """
            INSERT INTO sampling_sites (
                id, name, site_type, county, sector, latitude, longitude, active, isolates_90d, last_submission_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            sites,
        )

        conn.execute(
            """
            INSERT INTO notification_log (
                id, channel, recipient_role, subject, message, status, sent_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            ("nlog_1", "in_app", "analyst", "Kisumu NICU Critical Cluster", "Carbapenem-resistant A. baumannii alert alt_001 escalated.", "delivered", "2026-11-28T07:15:00Z"),
        )
        conn.execute("COMMIT")
    except Exception:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        raise


def seed_initial_data(conn: sqlite3.Connection) -> None:
    seed_reference_data(conn)
    bootstrap_admin_from_env(conn)
    if SETTINGS.seed_demo_data:
        seed_demo_surveillance(conn)
