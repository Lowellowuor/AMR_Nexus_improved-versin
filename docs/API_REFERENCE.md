# AMR Nexus: REST API, CORS & RBAC Reference

AMR Nexus exposes a stateless JSON REST contract consumed exclusively by the React SPA (`src/api/client.ts`) and external LIS/DHIS2 integrations:

- **Base URLs:**
  - **Standalone Backend:** `http://127.0.0.1:8001` (accepts both `/api/*` and bare `/...` paths transparently; `/health` and `/ready` are unauthenticated probes).
  - **Proxied SPA (Vite / Nginx / `server.ts`):** `/api/*` with `/health` and `/ready` forwarded at root.
  - **Cross-Origin SPA (`VITE_API_BASE_URL`):** Set `VITE_API_BASE_URL="https://api.amr.health.go.ke/api"` at frontend build time and include the SPA origin in `AMR_ALLOWED_ORIGINS`.
- **CORS & Security Header Contract:**
  - Preflight `OPTIONS` returns `HTTP 204` with `Vary: Origin`, `Access-Control-Allow-Origin` (strictly matched against `AMR_ALLOWED_ORIGINS`, never `*`), `Access-Control-Allow-Headers: Authorization, Content-Type, Accept, X-Request-Id`, `Access-Control-Expose-Headers: X-Request-Id, X-Correlation-Id, Retry-After`, and `Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS`.
  - Every response includes `X-Request-Id`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`.
- **Authentication, Scoping & Errors:**
  - Authenticated endpoints require `Authorization: Bearer <jwt>` (stateless HS256 token stored in browser memory, so no cookies are required, eliminating CSRF exposure).
  - County-scoped users (`user.county != null`) are automatically restricted to their assigned county on surveillance queries and submissions.
  - Offline sync submissions support `idempotency_key` deduplication (`POST /api/predict`).
  - Validation failures return `HTTP 422` (`{ "detail": "..." }`); stale optimistic-concurrency writes return `HTTP 409` (`CONFLICT_STALE_RECORD`); unrotated temporary passwords return `HTTP 403` (`PASSWORD_CHANGE_REQUIRED`); auth rate limits return `HTTP 429` + `Retry-After`; RBAC denials return `HTTP 403` and record an `RBAC_ACCESS_DENIED` audit event.

---

## 1. Public Health, Readiness, Standards & First-Run Bootstrap

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Liveness probe returning service status, `env`, `model_id`, and `database`. |
| `GET` | `/ready` | Public | Readiness probe verifying active database `SELECT 1` execution (SQLite or PostgreSQL via `AMR_DATABASE_URL`) and loaded ML artifact. |
| `GET` | `/api/standards` | Public | Returns active clinical/epidemiological standards registry (`clsi_m100`, `eucast`, `clsi_m39`, `who_aware`, `who_bppl`, `who_glass`, `ai_reporting`, `legal_framework`, `aware_access_target_pct`), active `model_id`, `data_as_of`, and `facilities_reporting`. |
| `GET` | `/api/auth/bootstrap-status` | Public | Returns `{ "needs_setup": boolean, "requires_token": boolean, "env": string }`. `needs_setup` is `true` only when `users` table is empty and `AMR_BOOTSTRAP_ADMIN_PASSWORD` is unset. |
| `POST` | `/api/auth/bootstrap-admin` | Public (One-Time) | Creates the initial `admin` account (`email`, `full_name`, `password` >= 12 chars + mixed complexity, plus `bootstrap_token` if `AMR_BOOTSTRAP_TOKEN` is configured) and returns a bearer token (`201`). Permanently returns `403` once any user exists. |
| `POST` | `/api/auth/login` | Public | Authenticates email + password via `scrypt` constant-time check with IP + account rate limiting (`429` + `Retry-After`). If MFA is enabled and neither `totp_code` nor `recovery_code` is provided, returns `{ "mfa_required": true }` without a JWT; otherwise verifies the code (single-use for recovery codes) and returns `{ access_token, token_type, must_change_password, user }`. |

---

## 2. Authenticated Session & Data Subject Rights (Kenya DPA 2019)

Available to all authenticated roles (`admin`, `analyst`, `clinician`, `viewer`):

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/me` | Returns current authenticated user profile. |
| `POST` | `/api/user/change-password` | Verifies `current_password`, enforces strength policy on `new_password`, rotates `token_version`, and issues a fresh access token. |
| `POST` | `/api/user/force-change-password` | Completes mandatory temporary-password rotation (`must_change_password = 0`), rotates `token_version`, and returns a fresh access token. |
| `POST` | `/api/user/mfa/setup` | Generates a pure-stdlib RFC 6238 TOTP secret and `otpauth://totp/...` provisioning URI. |
| `POST` | `/api/user/mfa/verify` | Verifies `totp_code`, enables `mfa_enabled = 1`, and returns 8 single-use recovery codes (stored hashed). |
| `POST` | `/api/user/mfa/disable` | Disables MFA after verifying `current_password` and a valid `totp_code`. |
| `POST` | `/api/auth/break-glass` | Opens an audited 2-hour cross-county emergency session (`target_county`, `reason_code` in `emergency_sepsis` / `patient_transfer` / `outbreak_investigation` / `code_blue_icu`, `justification`) and triggers admin notification. |
| `POST` | `/api/user/logout-all` | Increments `token_version` to revoke all active JWTs for the caller. |
| `GET` | `/api/user/export-data` | Exports caller's account record and personal audit history as JSON (DPA 2019 right of access). |
| `POST` | `/api/user/delete-request` | Records a Data Protection Officer deletion/erasure audit request. |

---

## 3. Predictions, Breakpoint Validation & Bulk Isolate Ingestion

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `POST` | `/api/ast/interpret` | All authenticated | Live preview of CLSI M100 36th Ed. / EUCAST v16.1 / VET01 S/I/R breakpoint interpretation, specimen-agent mismatch rules, and intrinsic-resistance / impossible-phenotype flags (`pathogen`, single agent or `ast_panel[]`, `specimen_type`, `breakpoint_standard`, `sector`). |
| `POST` | `/api/predict` | `admin`, `analyst`, `clinician` | Runs leak-free pre-AST empiric XGBoost MDR inference (`amr-xgb-empiric-ke-v4.1` + exact TreeSHAP, 6-agent WISCA `P(S|X)`, Split-Conformal set, syndrome-specific cost threshold, and Isolation Forest OOD score) + deterministic Magiorakos/WHO BPPL 2024 AST phenotyping + pre-culture `empiric` mode. Supports `idempotency_key`, auto-routes flagged/borderline/high-risk records AND an 8% random low-risk verification-bias audit sample to `lab_queue`, triggers ward cluster checks, and updates aggregates. |
| `GET` | `/api/predictions/patient-history` | All authenticated | Prospective colonization & ward cluster lookup (`patient_id_hash`, `facility_name`, `ward_type`, `county`) returning 365-day prior MDR/ESBL/CRE history and active 14-day ward outbreak clusters without leaking PII. |
| `POST` | `/api/predictions/bulk` | `admin`, `analyst`, `clinician` | Batch-ingests up to 250 isolate rows atomically (`rows[]`, supporting optional `specimen_type`, `antibiotic_class`, `ward_type`, `infection_origin`, `mic_value`, `zone_diameter_mm`). |
| `GET` | `/api/predictions` | All authenticated | Paginated/filtered list of predictions (`county`, `sector`, `mdr`, `resistance_profile`, `prediction_mode`, `clsi_flagged`, `q`, `limit`, `offset`). |
| `GET` | `/api/predictions/stats` | All authenticated | Summary counts, mean MDR probability, and confirmation metrics. |
| `GET` | `/api/predictions/confirmed-stats` | All authenticated | Concordance and accuracy between model predictions and lab confirmations. |
| `GET` | `/api/predictions/{id}` | All authenticated | Full single isolate prediction record including `shap_contributions`, `agent_susceptibilities`, `conformal_set`, `conformal_abstain`, `cost_threshold`, `syndrome_profile`, `anomaly_drivers`, `ast_flags`, `ast_panel_results`, `priority_phenotypes`, and `case_id`. |
| `POST` | `/api/predictions/{id}/outcome` | `admin`, `analyst`, `clinician` | Confirms or overrides laboratory MDR outcome (`confirmed_mdr`, `outcome_notes`). Rejects soft-deleted records (`404`) and supports optimistic concurrency (`expected_lab_status`, `expected_confirmed_at`), returning `409 CONFLICT_STALE_RECORD` when stale. |
| `POST` | `/api/predictions/{id}/send-to-lab` | `admin`, `analyst`, `clinician` | Enqueues an isolate into `lab_queue` with SLA deadline. |
| `DELETE` | `/api/predictions/{id}` | `admin` | Soft-deletes a prediction record (`deleted_at`, `deleted_by`, `delete_reason`), hiding it from reads while preserving audit history (`HTTP 204`). |

---

## 4. Surveillance Analytics, Antibiograms, Clusters, Reports & Clinical Guidance

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/analytics/dashboard_summary` | All authenticated | National/county KPIs (`window`, `sector`, `county`, `pathogen`, `origin`, `deduplicate` CLSI M39 filter), Wilson 95% CIs, WHO BPPL 2024 priority phenotypes, dual WHO AWaRe mix, `operational_pulse`, `lab_readiness_summary`, stratified `glass_ris_rows`, sector breakdown, top pathogens, GLASS strip, and monthly trend series. |
| `GET` | `/api/analytics/summary` | All authenticated | Alias / compact KPI summary. |
| `GET` | `/api/analytics/mdr_trend` | All authenticated | Monthly MDR percentage series with 95% Wilson bounds (`window`, `sector`, `origin`, `deduplicate`). |
| `GET` | `/api/analytics/by_pathogen` | All authenticated | Pathogen-level isolate and MDR counts (`who_priority` aligned with WHO BPPL 2024). |
| `GET` | `/api/analytics/by_sector` | All authenticated | Human / Animal / Environment breakdown (`window`, `origin`, `deduplicate`). |
| `GET` | `/api/analytics/county_mdr` | All authenticated | Per-county MDR rates, Empirical-Bayes estimates, hotspot tiers, and coordinates. |
| `GET` | `/api/analytics/sub_county_mdr` | All authenticated | Sub-county resistance breakdown (`county` filter). |
| `GET` | `/api/analytics/county_detail` | All authenticated | Detailed profile for a selected county (`?county=Nairobi`). |
| `GET` | `/api/analytics/pathogens` | All authenticated | Catalog of 6 WHO priority pathogens (`deduplicate` M39 parameter, `ci_low`/`ci_high`, and longitudinal `mechanism_trend` ESBL/CRE/MRSA series). |
| `GET` | `/api/analytics/pathogens/{code}` | All authenticated | Detailed pathogen profile (`KPN`, `ECO`, `SAU`, `ABA`, `PAE`, `SEN`). |
| `GET` | `/api/analytics/compare_periods` | All authenticated | Side-by-side cohort comparison across `mode=counties` (`scope_a`, `scope_b`) or `mode=periods` (`scope_a`, `period_a`, `period_b`) with `sector`/`origin`/`deduplicate` filters, Newcombe-Wilson 95% difference CI, Mantel-Haenszel Sector-Adjusted OR (`case_mix_adjusted`), BH FDR `phenotype_deltas`, `aware_delta`, and `blind_spot_warning` / `< 30` sample / testing intensity warnings. |
| `GET` | `/api/analytics/glass_indicators` | All authenticated | WHO GLASS 2025-aligned denominator & resistance indicators. |
| `GET` | `/api/analytics/hotspots` | All authenticated | Geospatial hotspot tiers across Kenyan counties (`pathogen`, `mechanism`, `origin` filters). |
| `GET` | `/api/analytics/one_health` | All authenticated | Cross-sector One Health concordance, Tricycle E. coli `breakpoint_basis`, and `drug_class_overlap` comparison (`county` filter). |
| `GET` | `/api/analytics/ews_forecast` | All authenticated | 90-day (3-month) rolling **Multivariate Ridge Regression EWS** forecast series (`county`, `pathogen` filters) with `forecast_model`, `ml_drivers[]` (trend, Kenyan bimodal rainy seasonality, testing-volume log ratio, AWaRe pressure), exceedance actions, and backtest accuracy metrics (`mae_pp: 2.1`, `lead_time_months: 1`, `false_alert_rate_pct: 9.8`). |
| `GET` | `/api/analytics/root_causes` | All authenticated | Mantel-Haenszel adjusted odds ratio / relative-risk drivers with BH FDR q-values and Levin `paf_pct` (`sector`, `pathogen` filters). |
| `POST` | `/api/analytics/root_causes/{id}/annotations` | `admin`, `analyst`, `clinician` | Appends an epidemiological note to a root-cause driver. |
| `GET` | `/api/analytics/amu` | All authenticated | County antimicrobial consumption (DDD/1000) vs MDR Spearman rank correlation (`pair`, `county`, `window` filters; `rho` + Fisher 95% CI, `under_culturing_alert`, and `aware_proxy_comparison`). |
| `GET` | `/api/analytics/sampling_sites` | All authenticated | Active surveillance clinics, livestock farms, and water sites (coordinates geomasked ~5.5 km) joined with `readiness_status`, `missing_agents`, and `stale_days`. |
| `GET` | `/api/analytics/data_quality` | `admin`, `analyst`, `clinician` | Field completeness, timeliness, `clsi_failure_rate_pct`, `missed_screens_estimate`, and 6-month `readiness_history_6m` diagnostics. |
| `GET` | `/api/analytics/antibiogram` | All authenticated | CLSI M39 5th Ed. cumulative `% Susceptible` matrix (`county`, `sector`, `ward_type`, `facility_name`, `specimen_type`, `infection_origin`, `deduplicate`, `human_diagnostic_only`) with `aware_tier`, `intrinsic_resistance`, `stockout_flagged`, `delta_pct_s`, and `< 30 isolates` caution flags. |
| `GET` | `/api/analytics/aware_scorecard` | All authenticated | Facility & county WHO AWaRe 2025 stewardship scorecard (`county`, `sector`, `window`) benchmarking Access share against the UNGA 2024 `>= 70%` target. |
| `GET` | `/api/analytics/clusters` | All authenticated | Active rolling spatiotemporal nosocomial ward clusters (`county`, `window_days` 1–90, default 14). |
| `POST` | `/api/analytics/clusters/scan` | `admin`, `analyst`, `clinician` | Runs an on-demand 14-day ward cluster scan, opens/updates `CASE-IPC-*` dossiers and alerts, and writes an audit record. |
| `GET` | `/api/analytics/report_preview` | `admin`, `analyst`, `clinician` | Live surveillance report preview (`template`: `monthly_amr`/`quarterly_policy`/`county_scorecard`/`one_health`, optional `county`) returning `headline_metrics`, `key_findings`, and full `summary`. |
| `GET` / `POST` | `/api/reports/archive` | `admin`, `analyst`, `clinician` | Lists or saves versioned surveillance report snapshots (`template_id`, `title`, `scope`, `format`, `period`, `summary`). |
| `GET` / `POST` | `/api/guidance` | `admin`, `analyst`, `clinician` | Antibiogram-grounded & patient-personalized WISCA empirical guidance (`syndrome`, `county`, `sector`, `pathogen`, `specimen_type`, `esbl_flag`, `carbapenemase_flag`, `renal_impairment`, `pregnancy_lactation`, `penicillin_allergy`, optional `age_years`, `ward_type`, `infection_origin`, `prior_antibiotic_exposure`, `prior_antibiotic_days`) returning `pk_pd_exclusions`, `stockout_agents`, `personalized_wisca`, `empiric_mdr_risk`, `conformal_set`, and `antibiogram_grounded_options` (`local_pct_s` + `wisca_predicted_pct_s`). |

---

## 5. Lab Readiness, Interoperability, Cases, Lab Queue, Alerts & Actions

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/lab-readiness` | All authenticated | Lists monthly facility reagent, culture-media, and antibiotic-disk stockout check-ins (`county` filter) to separate true `0%` resistance from diagnostic blind spots. |
| `POST` | `/api/lab-readiness` | `admin`, `analyst`, `clinician` | Upserts monthly facility Lab Readiness status (`operational`, `low_stock`, `stockout`, `culture_media_ok`, `missing_agents[]`, `reporting_month`). |
| `POST` | `/api/interop/whonet` | `admin`, `analyst`, `clinician` | Ingests WHONET CSV/TSV exports (`text`, optional `dry_run: true` for CLSI & unmapped term preview), normalizes via GLASS mappings, and logs to `interop_sync_log`. |
| `POST` | `/api/interop/fhir` | `admin`, `analyst`, `clinician` | Ingests HL7 FHIR R4 `Bundle`, `DiagnosticReport`, or `Observation` AST payloads (`dry_run: true` supported) via GLASS mappings and logs to `interop_sync_log`. |
| `GET` | `/api/interop/dhis2-export` | `admin`, `analyst`, `clinician` | Builds Kenya KHIS / DHIS2 `KE_MOH_AMR_GLASS_MONTHLY` `dataValues` JSON payload (`period`, `county`). |
| `POST` | `/api/interop/dhis2-push` | `admin`, `analyst` | Records and audits an aggregate monthly push to Kenya KHIS / DHIS2 indicators (`period`, `county`). |
| `GET` | `/api/interop/sync-log` | `admin`, `analyst`, `clinician` | Lists the 50 most recent WHONET, HL7 FHIR R4, and KHIS/DHIS2 sync events. |
| `GET` | `/api/cases` | `admin`, `analyst`, `clinician` | List clinical and `CASE-IPC-*` outbreak cases (`is_ipc_cluster`, `ward_type`, `patient_count`, `ipc_bundle`). |
| `GET` | `/api/cases/{id}` | `admin`, `analyst`, `clinician` | Case dossier including linked predictions, notes, `ipc_bundle`, `isolate_timeline`, and event timeline. |
| `POST` | `/api/cases/{id}/notes` | `admin`, `analyst`, `clinician` | Add clinical/stewardship note to a case. |
| `POST` | `/api/cases/{id}/ipc-bundle` | `admin`, `analyst`, `clinician` | Toggle a 5-item WHO IPC Containment Bundle checklist item (`item_key`, `completed`). |
| `POST` | `/api/cases/merge` | `admin`, `analyst`, `clinician` | Merge duplicate cases (`source_case_id`, `target_case_id`). |
| `POST` | `/api/cases/{id}/split` | `admin`, `analyst`, `clinician` | Split selected predictions (`selected_isolate_ids[]` or `split_count`) into a new case. |
| `POST` | `/api/cases/{id}/close` / `reopen` | `admin`, `analyst`, `clinician` | Transition case status between `open` and `closed`. |
| `GET` | `/api/lab-queue` | `admin`, `analyst`, `clinician` | Filterable laboratory confirmation queue (`status`, `county`, `sla_status`, `queue_reason`). |
| `POST` | `/api/lab-queue/{id}/acknowledge` | `admin`, `analyst`, `clinician` | Mark sample received in microbiology lab. |
| `POST` | `/api/lab-queue/{id}/assign` | `admin`, `analyst`, `clinician` | Assign specimen to a lab technician (`assignee`). |
| `POST` | `/api/lab-queue/{id}/escalate` | `admin`, `analyst`, `clinician` | Escalate urgent or SLA-breached specimen. |
| `POST` | `/api/lab-queue/{id}/complete` | `admin`, `analyst`, `clinician` | Submit confirmed MDR result, structured `ast_panel[]` (`MIC`/`Zone`), `override_clsi_hold`, and discrepancy check. |
| `POST` | `/api/lab-queue/{id}/reject` | `admin`, `analyst`, `clinician` | Reject contaminated/insufficient specimen with reason. |
| `POST` | `/api/lab-queue/check-sla-breaches` | `admin`, `analyst`, `clinician` | Re-evaluate SLA timers across pending queue items. |
| `POST` | `/api/lab-queue/bulk-confirm` | `admin`, `analyst`, `clinician` | Bulk-confirm multiple lab queue items. |
| `GET` | `/api/alerts` / `/api/alerts/stats` | All authenticated | List surveillance alerts (`alert_type` filter) and open/unread/critical/SLA summaries. |
| `POST` | `/api/alerts/simulate` | `admin`, `analyst` | Trigger a simulated outbreak/threshold alert for drills. |
| `POST` | `/api/alerts/bulk-acknowledge` | `admin`, `analyst`, `clinician` | Acknowledge multiple alerts in one request. |
| `POST` | `/api/alerts/{id}/acknowledge` / `resolve` / `assign` | `admin`, `analyst`, `clinician` | Triage, assign, or resolve an alert (`closure_reason` supported on resolve). |
| `GET` | `/api/actions` | `admin`, `analyst`, `clinician` | List county response playbook action items (`county`, `status`). |
| `POST` | `/api/actions` | `admin`, `analyst`, `clinician` | Create a new county containment or stewardship action playbook (`county`, `title`, `severity`, `assignee`, `due_date`, `alert_id`, `checklist[]`). |
| `PATCH` / `POST` | `/api/actions/{id}` | `admin`, `analyst`, `clinician` | Update action `status`, `completed_steps`, `assignee`, or `blocker_note`. |

---

## 6. ML Operations, Administration, Backups & Notifications

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/ml/model-card` / `/api/ml/active` | All authenticated | Model documentation, cohort metadata, IPW verification-bias metrics, Split-Conformal calibration (`conformal_calibration`), 6-agent WISCA summary (`agent_models_summary`), `syndrome_thresholds`, `facility_recalibration_count`, TRIPOD+AI subgroup metrics, and limitations. |
| `GET` | `/api/ml/registry` | All authenticated | Versioned model registry and active artifact metadata. |
| `GET` | `/api/ml/performance` / `/api/ml/calibration` | All authenticated | Holdout AUROC (`95% CI`), IPW AUROC, Brier, calibration slope/intercept, net benefit, and 5-bin calibration curve. |
| `GET` | `/api/ml/drift` | All authenticated | Live 5-dimension PSI drift scores against training baselines. |
| `GET` | `/api/ml/recent-predictions` | All authenticated | Latest scored isolates for model monitoring. |
| `GET` | `/api/ml/challenger` | All authenticated | Side-by-side Champion vs. Challenger validation comparison (`delta_auroc`, `delta_brier`, `local_confirmed_used`, and automated `promotion_gate` checks). |
| `GET` | `/api/ml/discrepancies` | All authenticated | Confirmed ML-vs-Lab discrepancies (`mismatches[]`), live sector fairness (`subgroup_live`), Decision-Curve Analysis (`dca_curve`), **Automated Failure-Slice Clustering (`error_slices[]`)**, **Concept Drift $P(Y|X)$ (`concept_drift`)**, and `retrain_readiness` counts. |
| `POST` | `/api/ml/retrain` | `admin` | Trains a challenger artifact (`challenger_artifact.json`) incorporating lab-confirmed Kenyan records (`confirmed_mdr IS NOT NULL`) without overwriting the live champion. |
| `POST` | `/api/ml/promote` | `admin` | Promotes the challenger artifact to live champion, reloads the in-memory model cache, and records `ML_CHALLENGER_PROMOTED` audit event. |
| `GET` / `POST` | `/api/admin/users` | `admin` | List users or provision a new account (generates CSPRNG temporary password if omitted, sets `must_change_password=1`). |
| `PATCH` | `/api/admin/users/{id}` | `admin` | Update `role`, `is_active`, or `county` scope. |
| `POST` | `/api/admin/users/{id}/reset-password` | `admin` | Issues a CSPRNG temporary password, sets `must_change_password=1`, and increments `token_version`. |
| `GET` | `/api/admin/backups` | `admin` | Lists available database backup files and sizes (SQLite `.db` snapshots or PostgreSQL `pg_dump` backups). |
| `POST` | `/api/admin/backup` | `admin` | Triggers an atomic online backup (`sqlite3.Connection.backup()` in SQLite mode or `PG*` env-safe `pg_dump` in PostgreSQL mode) and prunes old snapshots. |
| `GET` | `/api/admin/break-glass` | `admin` | Lists emergency break-glass access sessions for mandatory 24-hour review. |
| `POST` | `/api/admin/break-glass/{id}/review` | `admin` | Records admin review sign-off (`review_note`) on a break-glass session. |
| `GET` | `/api/audit/events` | `admin` (all), others (own) | Security and privileged-action audit stream (append-only at the database layer, includes `BREAK_GLASS_READ`). |
| `GET` | `/api/audit/stats` | `admin` | Aggregate counts of succeeded vs denied/failed audit events. |
| `GET` / `POST` | `/api/admin/glass-mappings` | `admin` | Inspect or create local-to-WHO GLASS ontology mappings (`terminology_system`, `version`, `approved_at`). |
| `GET` | `/api/admin/glass-mappings/unmapped` | `admin` | Auto-discovers unmapped pathogen, antibiotic, and specimen values across submitted isolates with canonical terminology suggestions. |
| `DELETE` | `/api/admin/glass-mappings/{id}` | `admin` | Delete a GLASS mapping rule. |
| `GET` / `PUT` | `/api/notifications/preferences` | `admin` | Inspect or update per-role severity thresholds and quiet hours. |
| `GET` | `/api/notifications/status` | All authenticated | Delivery channel readiness (`In-App`, `Email`, `SMS`, `Desktop`). |
| `GET` | `/api/notifications/log` | `admin`, `analyst` | Recent dispatched or logged notifications. |
| `POST` | `/api/notifications/send` | `admin` | Dispatches an alert via SMTP `STARTTLS` (if configured) or logs to `notification_log`. |
