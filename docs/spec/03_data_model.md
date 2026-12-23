# 03 — Data Model, ERD & Migration Plan

> **Authority Trace:** `[GLASS]` specimen-level + 12-month specimen-first dedup + `infection_origin` rule · `[WHONET]` standard organism/specimen/antimicrobial coding · `[CLSI/EUCAST]` versioned breakpoints, `human_clinical`/`vet_clinical`/`ecoff` scope isolation, M39 first-isolate dedup · `[AWaRe]` explicit `Unclassified` category · `[OHAMRS]` Kenya MFL/DHIS2 orgUnit linkage & One Health sectors · `[CSDB]` facility scoping & immutable audit.

## 1. Edge vs Central Database Architecture

| Tier | Engine | Rationale |
|---|---|---|
| **Central System of Record** | **PostgreSQL 16** (HA primary + replica, WAL PITR) | Concurrent multi-facility writes without global lock, strict `TIMESTAMPTZ`, JSONB indexing, monthly partitioning (`audit_logs`, `ast_results`), DB-enforced append-only audit grants, optional RLS defense-in-depth by `county_code`/`facility_id`. `[CSDB]` |
| **Browser Edge (PWA)** | **IndexedDB** (`amr_nexus_offline_v2`, AES-256-GCM encrypted) | Holds unsynced outbox + signed read-only reference cache only. Never treated as authoritative master DB. |
| **Optional Facility LAN Gateway** | **SQLite 3 + SQLCipher (WAL mode)** | Same SQLAlchemy UUID-string & ISO-8601 UTC text column contract for intermittent-connectivity referral labs (confirm requirement in `11_open_questions.md` **OQ-1**). |

## 2. Entity-Relationship Diagram

```text
[users] N──M [user_roles] M──1 [roles] M──M [role_permissions] M──1 [permissions]
   │ 1  (scoped: county_code, facility_id, expires_at)
   ├──N [refresh_tokens] / [mfa_factors]
   └──N [audit_logs] (append-only, monthly partition, SHA-256 prev_hash -> entry_hash)

[sampling_sites] 1──N [site_readiness_reports]
       │ 1 (mfl_code, dhis2_org_unit_uid)
       └──N [samples] ──N──1 [anonymised_subjects (hmac_v{k}_{hex})]
               │ 1  (explicit sector, specimen_type_code, collection_date, admission_date)
               └──N [isolates] ──N──1 [organisms (whonet/glass/snomed)]
                       │ 1
                       ├──N [ast_results] ──N──1 [antimicrobials (whonet/glass/atc/loinc/aware)]
                       │          └──N──1 [breakpoint_versions] 1──N [breakpoint_entries]
                       │                                         └──N [clsi_rules]
                       ├──N [lab_queue_items]
                       ├──N [predictions] ──N──1 [model_versions]
                       ├──N [clinical_overrides] ──N──1 [users]
                       └──M──N [cluster_alerts] (via cluster_alert_isolates)

[antibiogram_snapshots] (dedup_profile: CLSI_M39_FIRST_ISOLATE | WHO_GLASS_SPECIMEN_FIRST)
[sync_batches] 1──N [offline_queue_items (UNIQUE idempotency_key)]
[external_mappings (versioned)] 1──N [interop_exports (remote_ack_id)]
```

## 3. Standard Audit & Lifecycle Columns

Mutable domain tables include:
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `created_by UUID NULL REFERENCES users(id)`
- `updated_by UUID NULL REFERENCES users(id)`
- `record_version INT NOT NULL DEFAULT 1` *(optimistic concurrency control for `If-Match` / offline conflict detection)*
- `deleted_at TIMESTAMPTZ NULL` *(soft delete — clinical/audit records are never hard-deleted prior to approved retention expiry)*
- `retention_until DATE NULL` *(retention policy TBD per **OQ-6**)*

## 4. Complete Entity Specification

| Entity / Table | PK | Key Columns, FKs & Constraints | Indexes | Versioning / Retention / Notes |
|---|---|---|---|---|
| `users` | `id UUID` | `email CITEXT UNIQUE NOT NULL`, `oidc_subject TEXT UNIQUE`, `password_hash TEXT`, `full_name TEXT NOT NULL`, `county_code TEXT`, `facility_id UUID FK`, `is_active BOOL NOT NULL`, `mfa_enabled BOOL NOT NULL`, `token_version INT NOT NULL DEFAULT 1`, `must_change_password BOOL`, `last_login_at TIMESTAMPTZ` | `(county_code, is_active)`, `(facility_id)` | Disable instead of delete to preserve audit FKs. |
| `roles` | `id UUID` | `code TEXT UNIQUE CHECK (code IN ('field_worker','lab_technician','clinician','surveillance_analyst','interop_admin','system_admin'))`, `description TEXT`, `is_system BOOL` | `code` | Seeded via Alembic reference migration. |
| `permissions` | `id UUID` | `code TEXT UNIQUE NOT NULL` (`domain:action`), `category TEXT` | `code` | Includes distinct `micro_approver`, `ams_approver`, `ml_clinical_approver`. |
| `user_roles` | `(user_id, role_id, scope_county_code, scope_facility_id)` | FKs to `users`, `roles`, `sampling_sites`; `granted_by UUID`, `granted_at TIMESTAMPTZ`, `expires_at TIMESTAMPTZ NULL` | `(role_id)`, `(scope_facility_id)` | Time-bounded admin grants supported. |
| `role_permissions` | `(role_id, permission_id)` | FKs to `roles`, `permissions` | `(permission_id)` | Central RBAC authority. |
| `refresh_tokens` | `id UUID` | `user_id FK`, `family_id UUID`, `token_sha256 UNIQUE`, `device_id TEXT`, `expires_at TIMESTAMPTZ`, `revoked_at TIMESTAMPTZ NULL` | `(user_id, revoked_at)`, `(family_id)` | Reuse of revoked token revokes entire `family_id` & bumps `token_version`. |
| `mfa_factors` | `id UUID` | `user_id FK`, `factor_type` (`totp`/`webauthn`), `secret_encrypted BYTEA`, `credential_id TEXT`, `verified_at TIMESTAMPTZ`, `last_used_at TIMESTAMPTZ` | `(user_id)` | Encrypted with KMS master key. |
| `audit_logs` | `(id UUID, occurred_at)` | `seq BIGSERIAL`, `actor_user_id UUID`, `actor_role TEXT`, `ip_address INET`, `action TEXT NOT NULL`, `resource_type TEXT`, `resource_id TEXT`, `result TEXT CHECK IN ('success','denied','failure')`, `reason_code TEXT`, `before_json JSONB`, `after_json JSONB`, `request_id TEXT`, `prev_hash CHAR(64)`, `entry_hash CHAR(64)` | `(occurred_at DESC)`, `(resource_type, resource_id)`, `(actor_user_id, occurred_at DESC)`, `(action, occurred_at DESC)` | **Append-only** (DB role lacks `UPDATE`/`DELETE`; trigger blocks mutation). Monthly range partition. Retention: **OQ-6**. |
| `sampling_sites` | `id UUID` | `mfl_code TEXT UNIQUE NULL`, `dhis2_org_unit_uid TEXT UNIQUE NULL`, `name TEXT NOT NULL`, `site_type TEXT`, `county_code TEXT NOT NULL`, `sub_county TEXT`, `sector TEXT NOT NULL CHECK (sector IN ('Human','Animal','Environment'))`, `latitude NUMERIC(9,6)`, `longitude NUMERIC(9,6)`, `geomasked_lat NUMERIC(9,6)`, `geomasked_lon NUMERIC(9,6)`, `eqa_status TEXT`, `active BOOL DEFAULT TRUE` | `(county_code, sector, active)`, `(mfl_code)`, `(dhis2_org_unit_uid)` | Cached read-only on edge. Soft delete + `record_version`. `[OHAMRS]` |
| `site_readiness_reports` | `id UUID` | `site_id FK`, `reporting_month CHAR(7) NOT NULL`, `status CHECK IN ('operational','low_stock','stockout')`, `culture_media_ok BOOL`, `missing_agent_ids UUID[]`, `notes TEXT` | `UNIQUE(site_id, reporting_month)` | Syncable from edge with `If-Match`. Prevents blind-spot misreading (`0%` untested). |
| `anonymised_subjects` | `id UUID` | `subject_token TEXT UNIQUE NOT NULL` (`hmac_v{k}_{hex}`), `hmac_key_version INT NOT NULL`, `sector TEXT NOT NULL`, `sex CHECK IN ('F','M','U','O')`, `age_band TEXT`, `birth_year INT NULL`, `origin_facility_id FK`. **Zero PII columns.** | `(subject_token)`, `(hmac_key_version)` | Dedicated KMS HMAC key (never JWT secret). `[GLASS]` `[OHAMRS]` |
| `samples` | `id UUID` | `subject_id FK`, `site_id FK`, `sector TEXT NOT NULL CHECK (sector IN ('Human','Animal','Environment'))`, `external_lab_ref TEXT`, `specimen_type_code TEXT NOT NULL`, `collection_date DATE NOT NULL`, `admission_date DATE NULL`, `ward_type TEXT`, `infection_origin CHECK IN ('community','hospital','unknown')`, `isolate_eligibility CHECK IN ('diagnostic','screening','environmental','empiric')`, `submission_mode CHECK IN ('empiric','post_ast')`, `prior_abx_90d`, `prior_abx_days INT`, `recent_hosp_12m`, `client_idempotency_key TEXT UNIQUE NULL`, `sync_batch_id FK NULL`, `device_captured_at TIMESTAMPTZ`, `clock_skew_ms INT` | `(subject_id, specimen_type_code, collection_date DESC)`, `(site_id, collection_date DESC)`, `(sector, collection_date DESC)`, `(client_idempotency_key)` | `infection_origin` derived from `collection_date - admission_date > 2` days when both present `[GLASS]`. Explicit `sector` prevents species-based misrouting. |
| `organisms` | `id UUID` | `whonet_code TEXT UNIQUE NULL`, `glass_code TEXT NULL`, `snomed_code TEXT UNIQUE NULL`, `scientific_name TEXT NOT NULL`, `taxonomic_group TEXT`, `who_bppl_2024_tier TEXT`, `valid_from DATE`, `valid_to DATE NULL` | `(whonet_code)`, `(glass_code)`, `(snomed_code)`, `(scientific_name)` | Versioned reference catalog cached on edge. `[WHONET]` `[GLASS]` |
| `antimicrobials` | `id UUID` | `whonet_code TEXT UNIQUE NULL`, `glass_code TEXT NULL`, `atc_code TEXT`, `loinc_code TEXT`, `name TEXT NOT NULL`, `drug_class TEXT NOT NULL`, `aware_class TEXT NOT NULL CHECK (aware_class IN ('Access','Watch','Reserve','Unclassified'))`, `urinary_only BOOL DEFAULT FALSE`, `valid_from DATE`, `valid_to DATE NULL` | `(whonet_code)`, `(atc_code)`, `(aware_class)` | Never default missing AWaRe class to `Watch` — use `Unclassified`. `[AWaRe]` |
| `isolates` | `id UUID` | `sample_id FK`, `organism_id FK`, `isolate_number INT DEFAULT 1`, `esbl_flag TEXT`, `carbapenemase_flag TEXT`, `gene_markers JSONB`, `resistance_profile TEXT`, `priority_phenotypes JSONB`, `phenotype_rule_version TEXT`, `lab_status CHECK IN ('empiric','pending_review','quarantined','confirmed','rejected')`, `device_rule_version TEXT`, `active_rule_version TEXT`, `rule_drift_flagged BOOL DEFAULT FALSE`, `confirmed_by UUID FK`, `confirmed_at TIMESTAMPTZ`, `data_quality_score INT` | `(sample_id)`, `(organism_id, lab_status)`, `(lab_status, rule_drift_flagged)`, `(resistance_profile, created_at DESC)` | Specimen-level record retained permanently for repeat-isolate analysis & cluster scans. |
| `ast_results` | `(id UUID, created_at)` | `isolate_id FK`, `antimicrobial_id FK`, `test_method CHECK IN ('MIC','DISK','ETEST','AUTOMATED')`, `mic_mg_l NUMERIC(10,4) NULL CHECK (mic_mg_l > 0)`, `mic_operator CHECK IN ('<','<=','=','>=','>')`, `zone_mm NUMERIC(5,2) NULL CHECK (zone_mm BETWEEN 6 AND 60)`, `submitted_sir CHECK IN ('S','I','R','SDD','SIE')`, `interpreted_sir CHECK IN ('S','I','R','SDD','SIE','WT','NWT')`, `breakpoint_version_id FK`, `interpretation_scope CHECK IN ('human_clinical','vet_clinical','ecoff')`, `rule_flags JSONB`, `status CHECK IN ('interpreted','unmapped_quarantined','pending_verification','verified','amended')`, `revision_of_id UUID NULL`, `verified_by UUID`, `verified_at TIMESTAMPTZ` | `UNIQUE(isolate_id, antimicrobial_id, test_method)` WHERE `status != 'amended'`, `(breakpoint_version_id)`, `(status)` | Monthly partitioned. **Immutable once `verified`** — corrections insert revision row pointing to `revision_of_id`. Never defaults invalid input to `R`/`I`/`S`. |
| `breakpoint_versions` | `id UUID` | `standard CHECK IN ('CLSI_M100','EUCAST','CLSI_VET01','EUCAST_ECOFF')`, `edition TEXT NOT NULL`, `bundle_version TEXT UNIQUE NOT NULL`, `scope CHECK IN ('human_clinical','vet_clinical','ecoff')`, `status CHECK IN ('draft','under_review','approved','retired')`, `sha256_checksum CHAR(64)`, `ed25519_signature TEXT`, `authored_by UUID`, `approved_by_micro UUID`, `approved_by_ams UUID`, `effective_from DATE`, `effective_to DATE NULL` | `(standard, scope, status, effective_from DESC)` | Immutable signed snapshot once `approved`. Distributed read-only to edge PWA. |
| `breakpoint_entries` | `id UUID` | `breakpoint_version_id FK`, `organism_id FK`, `antimicrobial_id FK`, `scope CHECK IN ('human_clinical','vet_clinical','ecoff')`, `specimen_context TEXT DEFAULT 'ALL'`, `mic_s_le`, `mic_r_ge`, `mic_sdd_low`, `mic_sdd_high`, `zone_s_ge`, `zone_r_le`, `category_semantics CHECK IN ('SIR','SSIER','WT_NWT')`, `no_susceptible_category BOOL DEFAULT FALSE`, `clinical_notes TEXT`, `source_citation TEXT NOT NULL` | `UNIQUE(breakpoint_version_id, organism_id, antimicrobial_id, scope, specimen_context)` | **Zero invented values** — populated strictly from licensed standards (**OQ-3**). |
| `clsi_rules` | `id UUID` | `breakpoint_version_id FK`, `rule_code TEXT NOT NULL`, `rule_type CHECK IN ('intrinsic_resistance','rare_phenotype','mechanism_discordance','specimen_exclusion','cascade_reporting')`, `severity CHECK IN ('critical','warning','info')`, `condition_ast JSONB NOT NULL`, `message_template TEXT`, `status`, `source_citation TEXT NOT NULL`, `approved_by_micro UUID`, `approved_by_ams UUID` | `(breakpoint_version_id, rule_type, status)` | Golden-fixture tested prior to dual approval. |
| `model_versions` | `id UUID` | `model_id TEXT UNIQUE NOT NULL`, `model_scope TEXT NOT NULL`, `artifact_uri TEXT NOT NULL`, `artifact_sha256 CHAR(64) NOT NULL`, `feature_schema_version TEXT NOT NULL`, `training_lineage_hash CHAR(64) NOT NULL`, `synthetic_weight NUMERIC(4,3) NOT NULL`, `training_cutoff_date DATE`, `validation_metrics JSONB NOT NULL`, `conformal_cfg JSONB`, `status CHECK IN ('training','challenger','shadow','active','archived','rolled_back')`, `approved_by_admin UUID`, `approved_by_clinical UUID`, `promoted_at TIMESTAMPTZ` | `(status, promoted_at DESC)` | Replaces `backend/ml/registry.json`. `[FAIR/AI]` |
| `predictions` | `id UUID` | `sample_id FK`, `isolate_id FK NULL`, `model_version_id FK NULL`, `syndrome_profile TEXT`, `cost_threshold NUMERIC(4,3)`, `mdr_probability NUMERIC(5,4)`, `mdr_flag BOOL`, `conformal_set JSONB`, `conformal_abstain BOOL`, `anomaly_score NUMERIC(5,4)`, `confidence_tier TEXT`, `shap_contributions JSONB`, `agent_susceptibilities JSONB`, `source CHECK IN ('ml','fallback')`, `fallback_reason TEXT`, `human_review_required BOOL NOT NULL DEFAULT TRUE` | `(sample_id, created_at DESC)`, `(model_version_id, source)` | Append-only history. Never overwritten on model promotion. |
| `clinical_overrides` | `id UUID` | `target_type CHECK IN ('ast_interpretation','guidance','prediction','lab_queue')`, `target_id UUID NOT NULL`, `original_value JSONB NOT NULL`, `override_value JSONB NOT NULL`, `reason_code TEXT NOT NULL`, `rationale TEXT NOT NULL`, `reviewer_user_id FK`, `reviewer_role TEXT`, `reviewed_at TIMESTAMPTZ NOT NULL` | `(target_type, target_id)`, `(reviewer_user_id, reviewed_at DESC)` | **Immutable** medicolegal record. |
| `cluster_alerts` | `id UUID` | `cluster_fingerprint CHAR(64) UNIQUE`, `site_id FK`, `ward_type TEXT`, `organism_id FK`, `mechanism TEXT`, `severity`, `status CHECK IN ('open','acknowledged','investigating','resolved')`, `sla_due_at TIMESTAMPTZ`, `patient_count INT`, `isolate_count INT`, `window_start DATE`, `window_end DATE`, `assigned_to UUID`, `case_id UUID`, `closure_reason TEXT`, `acknowledged_at`, `resolved_at` | `(status, severity, window_end DESC)`, `(site_id, status)` | Join table `cluster_alert_isolates(alert_id, isolate_id)`. `[CSDB]` |
| `antibiogram_snapshots` | `id UUID` | `dedup_profile CHECK IN ('CLSI_M39_FIRST_ISOLATE','WHO_GLASS_SPECIMEN_FIRST')`, `scope_type CHECK IN ('national','county','facility','ward')`, `scope_ref TEXT`, `sector TEXT`, `specimen_type TEXT`, `period_start DATE`, `period_end DATE`, `breakpoint_version_id FK`, `matrix_json JSONB`, `raw_isolate_count INT`, `dedup_isolate_count INT`, `duplicates_removed INT`, `unlinkable_count INT`, `status CHECK IN ('current','archived')`, `generated_at TIMESTAMPTZ` | `(dedup_profile, scope_type, scope_ref, period_end DESC)` | Immutable snapshot guaranteeing reproducible reports & GLASS exports. |
| `sync_batches` | `id UUID` | `device_id TEXT`, `user_id FK`, `client_app_version TEXT`, `client_rule_version TEXT`, `client_model_version TEXT`, `counts_json JSONB`, `received_at TIMESTAMPTZ`, `completed_at TIMESTAMPTZ`, `status TEXT` | `(user_id, received_at DESC)`, `(device_id, received_at DESC)` | Operational receipt log (retention: **OQ-6**, proposal 2 yrs). |
| `offline_queue_items` | `id UUID` | `sync_batch_id FK`, `idempotency_key TEXT UNIQUE NOT NULL`, `local_id TEXT`, `entity_type TEXT`, `payload_sha256 CHAR(64)`, `device_captured_at TIMESTAMPTZ`, `server_received_at TIMESTAMPTZ`, `outcome CHECK IN ('accepted','duplicate','conflict','rejected')`, `server_entity_id UUID`, `error_code TEXT` | `(idempotency_key)`, `(sync_batch_id, outcome)` | Prevents duplicate replay across retries. |
| `external_mappings` | `id UUID` | `system CHECK IN ('WHONET','FHIR','KHIS','GLASS')`, `terminology_system TEXT`, `source_field TEXT`, `local_value TEXT`, `external_code TEXT`, `external_label TEXT`, `version TEXT`, `status CHECK IN ('unmapped','draft','approved','deprecated')`, `approved_by UUID`, `approved_at TIMESTAMPTZ` | `UNIQUE(system, source_field, local_value, version)`, `(status)` | Versioned so prior exports remain reproducible. |
| `interop_exports` | `id UUID` | `system CHECK IN ('WHONET','FHIR','KHIS','GLASS')`, `direction CHECK IN ('import','export')`, `period TEXT`, `scope_county TEXT`, `mapping_version TEXT`, `source_snapshot_id FK NULL`, `idempotency_key TEXT UNIQUE`, `payload_uri TEXT`, `payload_sha256 CHAR(64)`, `records_count INT`, `quarantined_count INT`, `status CHECK IN ('queued','running','staged_dry_run','succeeded','partial','failed')`, `remote_ack_id TEXT`, `attempt_count INT`, `last_error TEXT`, `reconciled_at TIMESTAMPTZ`, `triggered_by UUID` | `(system, period, status)`, `(idempotency_key)` | Never marked `succeeded` without remote ACK or explicit `staged_dry_run`. |

## 5. Dual De-Duplication Rules (From One Normalized Model)

| Profile | Key | Window | Eligibility | Primary Consumer |
|---|---|---|---|---|
| `CLSI_M39_FIRST_ISOLATE` | `(subject_id, organism_id)` | 365 days across **all** specimens | Human diagnostic verified isolates | Facility cumulative antibiogram & empiric `GuidancePage` `[CLSI/EUCAST]` |
| `WHO_GLASS_SPECIMEN_FIRST` | `(subject_id, organism_id, specimen_type_code)` | 12-month surveillance period | Human diagnostic verified isolates stratified by `infection_origin`, `age_band`, `sex` | WHO GLASS RIS/SAMPLE export `[GLASS]` |
| Specimen-level (un-deduplicated) | `(sample_id, isolate_id, ast_result_id)` | All records | All verified/pending | Clinical care, resistance emergence, IPC `cluster_alerts` `[CSDB]` |

## 6. Migration, Backup & Restore Testing Plan

1. **Prototype SQLite → PostgreSQL ETL:** Provision PG16 with Alembic `0001_baseline`. Extract legacy `predictions` rows into `anonymised_subjects` → `samples` → `isolates` → `ast_results` (unpacking `ast_panel_json`) → `predictions`; store `legacy_prediction_id` for reconciliation. Verify counts and `%S` deltas before cutover.
2. **Production migrations:** Alembic transactional DDL; CI verifies `upgrade -> downgrade -> upgrade` on ephemeral PG16; expand-and-contract pattern (never drop columns in same release as code change).
3. **Backup & restore:** Continuous WAL archiving (PITR, RPO ≤ 5 min) + daily encrypted snapshots. **Monthly automated restore drill** into isolated staging DB verifying table counts, sample API queries, and `audit_logs` SHA-256 chain (target RTO ≤ 4 hrs). Exact sovereign backup storage & retention confirmed in **OQ-1 / OQ-6**.
