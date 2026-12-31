-- AMR Nexus Production PostgreSQL Schema (Phase 4 Migration Readiness)
-- Compatible with PostgreSQL 15+ / 16+.
-- Mirrors SQLite migrations 001-003 plus additive security, AST, MFA, and break-glass columns.

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'analyst', 'clinician', 'viewer', 'interop_admin')),
    county TEXT,
    password_hash TEXT NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    token_version INTEGER NOT NULL DEFAULT 1,
    mfa_enabled INTEGER NOT NULL DEFAULT 0 CHECK (mfa_enabled IN (0, 1)),
    mfa_secret TEXT,
    mfa_recovery_hashes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL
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
    created_at TIMESTAMPTZ NOT NULL,
    zone_diameter_mm DOUBLE PRECISION,
    mic_value DOUBLE PRECISION,
    esbl_flag TEXT,
    carbapenemase_flag TEXT,
    gene_markers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    age_years INTEGER,
    sex TEXT,
    ward_type TEXT,
    infection_origin TEXT,
    recent_hospitalisation_12m TEXT,
    prior_antibiotic_exposure TEXT,
    prior_antibiotic_drug TEXT,
    prior_antibiotic_days INTEGER,
    mdr_probability DOUBLE PRECISION NOT NULL,
    mdr_flag INTEGER NOT NULL CHECK (mdr_flag IN (0, 1)),
    confidence_tier TEXT NOT NULL,
    shap_top_feature TEXT NOT NULL,
    shap_value DOUBLE PRECISION NOT NULL,
    shap_summary TEXT NOT NULL,
    shap_contributions_json JSONB NOT NULL,
    source TEXT NOT NULL,
    fallback_used INTEGER NOT NULL DEFAULT 0 CHECK (fallback_used IN (0, 1)),
    anomaly_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    lab_status TEXT NOT NULL DEFAULT 'pending',
    confirmed_mdr INTEGER CHECK (confirmed_mdr IS NULL OR confirmed_mdr IN (0, 1)),
    outcome_notes TEXT,
    confirmed_at TIMESTAMPTZ,
    confirmed_by TEXT,
    data_quality_score INTEGER NOT NULL DEFAULT 90,
    ast_flags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    breakpoint_standard TEXT,
    breakpoint_version TEXT,
    interpreted_at TIMESTAMPTZ,
    admission_date TEXT,
    isolate_eligibility TEXT NOT NULL DEFAULT 'diagnostic',
    resistance_profile TEXT,
    priority_phenotypes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    idempotency_key TEXT,
    ast_panel_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ml_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    deleted_at TIMESTAMPTZ,
    deleted_by TEXT,
    delete_reason TEXT,
    prior_otc_exposure TEXT NOT NULL DEFAULT 'unknown',
    prior_abx_source TEXT
);

CREATE TABLE IF NOT EXISTS cases (
    id TEXT PRIMARY KEY,
    patient_id_hash TEXT NOT NULL,
    county TEXT NOT NULL,
    facility_name TEXT NOT NULL,
    primary_pathogen TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
    clinical_summary TEXT NOT NULL,
    ipc_bundle_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    deleted_at TIMESTAMPTZ,
    deleted_by TEXT,
    delete_reason TEXT
);

CREATE TABLE IF NOT EXISTS case_notes (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    author_email TEXT NOT NULL,
    author_role TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS case_events (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    actor TEXT NOT NULL,
    summary TEXT NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL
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
    escalated INTEGER NOT NULL DEFAULT 0 CHECK (escalated IN (0, 1)),
    submitted_at TIMESTAMPTZ NOT NULL,
    due_at TIMESTAMPTZ NOT NULL,
    predicted_mdr INTEGER NOT NULL CHECK (predicted_mdr IN (0, 1)),
    lab_confirmed_mdr INTEGER CHECK (lab_confirmed_mdr IS NULL OR lab_confirmed_mdr IN (0, 1)),
    discrepancy_flag INTEGER CHECK (discrepancy_flag IS NULL OR discrepancy_flag IN (0, 1)),
    discrepancy_reason TEXT,
    drugs_tested_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    technician TEXT,
    rejection_reason TEXT,
    queue_reason TEXT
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
    escalated INTEGER NOT NULL DEFAULT 0 CHECK (escalated IN (0, 1)),
    assigned_to TEXT,
    root_cause_hint TEXT NOT NULL,
    case_id TEXT,
    action_id TEXT,
    resolution_notes TEXT,
    closure_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    acknowledged_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ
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
    playbook_steps_json JSONB NOT NULL,
    completed_steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    blocker_note TEXT,
    linked_alert_id TEXT
);

CREATE TABLE IF NOT EXISTS county_metrics (
    county TEXT PRIMARY KEY,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    isolates_n INTEGER NOT NULL,
    mdr_count INTEGER NOT NULL,
    hotspot_class TEXT NOT NULL,
    completeness_rate DOUBLE PRECISION NOT NULL,
    sector_split_json JSONB NOT NULL,
    top_pathogens_json JSONB NOT NULL,
    sub_counties_json JSONB NOT NULL,
    monthly_rates_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS pathogen_profiles (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    who_priority TEXT NOT NULL,
    isolates_n INTEGER NOT NULL,
    mdr_count INTEGER NOT NULL,
    key_mechanisms_json JSONB NOT NULL,
    resistance_by_antibiotic_json JSONB NOT NULL,
    top_counties_json JSONB NOT NULL,
    monthly_trend_json JSONB NOT NULL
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
    driver_id TEXT NOT NULL REFERENCES root_cause_drivers(id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS sampling_sites (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    site_type TEXT NOT NULL,
    county TEXT NOT NULL,
    sector TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    isolates_90d INTEGER NOT NULL DEFAULT 0,
    last_submission_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS glass_mappings (
    id TEXT PRIMARY KEY,
    source_field TEXT NOT NULL,
    local_value TEXT NOT NULL,
    glass_code TEXT,
    glass_label TEXT,
    mapped INTEGER NOT NULL DEFAULT 0 CHECK (mapped IN (0, 1)),
    terminology_system TEXT,
    version TEXT,
    approved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    ip_address TEXT NOT NULL,
    action TEXT NOT NULL,
    resource TEXT NOT NULL,
    result TEXT NOT NULL,
    details_json JSONB,
    timestamp TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_preferences (
    role TEXT PRIMARY KEY,
    email_enabled INTEGER NOT NULL DEFAULT 1 CHECK (email_enabled IN (0, 1)),
    sms_enabled INTEGER NOT NULL DEFAULT 0 CHECK (sms_enabled IN (0, 1)),
    in_app_enabled INTEGER NOT NULL DEFAULT 1 CHECK (in_app_enabled IN (0, 1)),
    desktop_enabled INTEGER NOT NULL DEFAULT 1 CHECK (desktop_enabled IN (0, 1)),
    min_in_app_severity TEXT NOT NULL DEFAULT 'Low+',
    min_email_severity TEXT NOT NULL DEFAULT 'High+',
    min_sms_severity TEXT NOT NULL DEFAULT 'Critical',
    min_desktop_severity TEXT NOT NULL DEFAULT 'High+',
    quiet_hours TEXT NOT NULL DEFAULT '22:00-06:00 EAT (Critical bypasses quiet hours)',
    escalation_hours INTEGER NOT NULL DEFAULT 4,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_log (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL,
    recipient_role TEXT NOT NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS lab_readiness (
    id TEXT PRIMARY KEY,
    county TEXT NOT NULL,
    facility_name TEXT NOT NULL,
    reporting_month TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('operational', 'low_stock', 'stockout')),
    culture_media_ok INTEGER NOT NULL DEFAULT 1 CHECK (culture_media_ok IN (0, 1)),
    missing_agents_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS interop_sync_log (
    id TEXT PRIMARY KEY,
    system TEXT NOT NULL,
    period TEXT,
    records_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS report_archive (
    id TEXT PRIMARY KEY,
    template_id TEXT NOT NULL,
    title TEXT NOT NULL,
    scope TEXT NOT NULL,
    format TEXT NOT NULL,
    period TEXT NOT NULL,
    created_by TEXT NOT NULL,
    summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS break_glass_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    target_county TEXT NOT NULL,
    resource TEXT,
    reason_code TEXT NOT NULL,
    justification TEXT NOT NULL,
    granted_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    review_note TEXT
);

-- Indexes mirroring SQLite runtime plus partial soft-delete & idempotency constraints
CREATE INDEX IF NOT EXISTS idx_predictions_county_created ON predictions(county, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_predictions_patient_hash ON predictions(patient_id_hash);
CREATE INDEX IF NOT EXISTS idx_predictions_case_id ON predictions(case_id);
CREATE INDEX IF NOT EXISTS idx_predictions_lab_status ON predictions(lab_status) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_predictions_idempotency ON predictions(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_alerts_status_county ON alerts(status, county, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lab_queue_status_county ON lab_queue(status, county, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_events(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_email, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_lab_readiness_county ON lab_readiness(county, reporting_month DESC);
CREATE INDEX IF NOT EXISTS idx_report_archive_created ON report_archive(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_break_glass_user_exp ON break_glass_sessions(user_id, target_county, expires_at DESC);

-- Append-only immutability enforcement for audit_events (no UPDATE, no DELETE)
CREATE OR REPLACE FUNCTION fn_audit_events_immutable()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_events is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_events_no_update ON audit_events;
CREATE TRIGGER trg_audit_events_no_update
    BEFORE UPDATE ON audit_events
    FOR EACH ROW EXECUTE FUNCTION fn_audit_events_immutable();

DROP TRIGGER IF EXISTS trg_audit_events_no_delete ON audit_events;
CREATE TRIGGER trg_audit_events_no_delete
    BEFORE DELETE ON audit_events
    FOR EACH ROW EXECUTE FUNCTION fn_audit_events_immutable();

-- Prevent deletion of break-glass records (admin review updates remain permitted once)
CREATE OR REPLACE FUNCTION fn_break_glass_no_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'break_glass_sessions cannot be deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_break_glass_no_delete ON break_glass_sessions;
CREATE TRIGGER trg_break_glass_no_delete
    BEFORE DELETE ON break_glass_sessions
    FOR EACH ROW EXECUTE FUNCTION fn_break_glass_no_delete();

INSERT INTO schema_migrations (version)
VALUES ('004_postgres_production_baseline')
ON CONFLICT (version) DO NOTHING;

COMMIT;
