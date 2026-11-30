# AMR Nexus — REST API & RBAC Reference

All API endpoints are served under `/api/*` via the Express gateway (or directly on `http://127.0.0.1:8001`), except `/health` and `/ready` which are exposed at the root.

Unless otherwise noted:
- Authenticated endpoints require `Authorization: Bearer <jwt>`.
- Every response includes `X-Request-Id`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`.
- County-scoped users (`user.county != null`) are automatically restricted to their assigned county on surveillance queries and submissions.
- Validation failures return `HTTP 422` (`{ "detail": "..." }`); RBAC denials return `HTTP 403` and record an `RBAC_ACCESS_DENIED` audit event.

---

## 1. Public Health, Readiness & First-Run Bootstrap

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Liveness probe returning service status, `env`, `model_id`, and `database`. |
| `GET` | `/ready` | Public | Readiness probe verifying active SQLite `SELECT 1` execution and loaded ML artifact. |
| `GET` | `/api/auth/bootstrap-status` | Public | Returns `{ "needs_setup": boolean, "env": string }`. `true` only when `users` table is empty and `AMR_BOOTSTRAP_ADMIN_PASSWORD` is unset. |
| `POST` | `/api/auth/bootstrap-admin` | Public (One-Time) | Creates the initial `admin` account (`email`, `full_name`, `password` >= 12 chars + mixed complexity) and returns a bearer token (`201`). Permanently returns `403` once any user exists. |
| `POST` | `/api/auth/login` | Public | Authenticates email + password via `scrypt` constant-time check. Sliding-window rate-limited (`429` + `Retry-After`). Returns `{ access_token, token_type, must_change_password, user }`. |

---

## 2. Authenticated Session & Data Subject Rights (Kenya DPA 2019)

Available to all authenticated roles (`admin`, `analyst`, `clinician`, `viewer`):

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/me` | Returns current authenticated user profile. |
| `POST` | `/api/user/change-password` | Verifies `current_password`, enforces strength policy on `new_password`, rotates `token_version`, and issues a fresh access token. |
| `POST` | `/api/user/force-change-password` | Completes mandatory temporary-password rotation (`must_change_password = 0`), rotates `token_version`, and returns a fresh access token. |
| `POST` | `/api/user/logout-all` | Increments `token_version` to revoke all active JWTs for the caller. |
| `GET` | `/api/user/export-data` | Exports caller's account record and personal audit history as JSON (DPA 2019 right of access). |
| `POST` | `/api/user/delete-request` | Records a Data Protection Officer deletion/erasure audit request. |

---

## 3. Predictions & Bulk Isolate Ingestion

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `POST` | `/api/predict` | `admin`, `analyst`, `clinician` | Runs MDR risk inference (`amr-xgb-ke-v2.4` or fallback), stores prediction, links/creates `cases` record, queues `lab_queue` when high/borderline or requested, generates critical alerts if indicated, and updates `county_metrics`/`pathogen_profiles`. |
| `POST` | `/api/predictions/bulk` | `admin`, `analyst`, `clinician` | Batch-ingests up to 250 isolate rows atomically (`items[]`). |
| `GET` | `/api/predictions` | All authenticated | Paginated/filtered list of predictions (`county`, `pathogen`, `sector`, `lab_status`, `search`). |
| `GET` | `/api/predictions/stats` | All authenticated | Summary counts, mean MDR probability, and confirmation metrics. |
| `GET` | `/api/predictions/confirmed-stats` | All authenticated | Concordance and accuracy between model predictions and lab confirmations. |
| `GET` | `/api/predictions/{id}` | All authenticated | Full single isolate prediction record including `shap_contributions` and `case_id`. |
| `POST` | `/api/predictions/{id}/outcome` | `admin`, `analyst`, `clinician` | Confirms or overrides laboratory MDR outcome (`confirmed_mdr`, `outcome_notes`). |
| `POST` | `/api/predictions/{id}/send-to-lab` | `admin`, `analyst`, `clinician` | Enqueues an isolate into `lab_queue` with SLA deadline. |
| `DELETE` | `/api/predictions/{id}` | `admin` | Permanently deletes a prediction record and logs audit trail. |

---

## 4. Surveillance Analytics & Clinical Guidance

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/analytics/dashboard_summary` | All authenticated | National/county KPIs, Wilson 95% confidence intervals, sector breakdown, top pathogens, and trend series. |
| `GET` | `/api/analytics/summary` | All authenticated | Alias / compact KPI summary. |
| `GET` | `/api/analytics/mdr_trend` | All authenticated | Monthly MDR percentage series. |
| `GET` | `/api/analytics/by_pathogen` | All authenticated | Pathogen-level isolate and MDR counts. |
| `GET` | `/api/analytics/by_sector` | All authenticated | Human / Animal / Environment breakdown. |
| `GET` | `/api/analytics/county_mdr` | All authenticated | Per-county MDR rates, hotspot tiers, and coordinates. |
| `GET` | `/api/analytics/sub_county_mdr` | All authenticated | Sub-county resistance breakdown (`county` filter). |
| `GET` | `/api/analytics/county_detail` | All authenticated | Detailed profile for a selected county (`?county=Nairobi`). |
| `GET` | `/api/analytics/pathogens` | All authenticated | Catalog of 6 WHO priority pathogens with antibiotic panels. |
| `GET` | `/api/analytics/pathogens/{code}` | All authenticated | Detailed pathogen profile (`KPN`, `ECO`, `SAU`, `ABA`, `PAE`, `SEN`). |
| `GET` | `/api/analytics/compare_periods` | All authenticated | Period-over-period or county-vs-county statistical comparison. |
| `GET` | `/api/analytics/glass_indicators` | All authenticated | WHO GLASS-aligned denominator & resistance indicators. |
| `GET` | `/api/analytics/hotspots` | All authenticated | Geospatial hotspot tiers across Kenyan counties. |
| `GET` | `/api/analytics/one_health` | All authenticated | Cross-sector One Health concordance and specimen distributions. |
| `GET` | `/api/analytics/ews_forecast` | All authenticated | 4-week rolling EWS forecast series and anomaly signals. |
| `GET` | `/api/analytics/root_causes` | All authenticated | Relative-risk drivers (prior antibiotics, ICU stay, hospital origin, missingness). |
| `POST` | `/api/analytics/root_causes/{id}/annotations` | `admin`, `analyst`, `clinician` | Appends an epidemiological note to a root-cause driver. |
| `GET` | `/api/analytics/amu` | All authenticated | County antimicrobial consumption (DDD/1000) vs MDR correlation. |
| `GET` | `/api/analytics/sampling_sites` | All authenticated | Active surveillance clinics, livestock farms, and water sites. |
| `GET` | `/api/analytics/data_quality` | `admin`, `analyst` | Field completeness, timeliness, and missingness diagnostics. |
| `GET` / `POST` | `/api/guidance` | `admin`, `analyst`, `clinician` | Deterministic stewardship guidance lookup with clinical disclaimer (`pathogen`, `specimen_type`, `sir_result`, `esbl_flag`, `carbapenemase_flag`). |

---

## 5. Cases, Lab Queue, Alerts & Action Tracker

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/cases` | `admin`, `analyst`, `clinician` | List clinical cases with linked prediction counts. |
| `GET` | `/api/cases/{id}` | `admin`, `analyst`, `clinician` | Case dossier including linked predictions, notes, and event timeline. |
| `POST` | `/api/cases/{id}/notes` | `admin`, `analyst`, `clinician` | Add clinical/stewardship note to a case. |
| `POST` | `/api/cases/merge` | `admin`, `analyst`, `clinician` | Merge duplicate cases (`source_case_id`, `target_case_id`). |
| `POST` | `/api/cases/{id}/split` | `admin`, `analyst`, `clinician` | Split selected predictions into a new case. |
| `POST` | `/api/cases/{id}/close` / `reopen` | `admin`, `analyst`, `clinician` | Transition case status between `open` and `closed`. |
| `GET` | `/api/lab-queue` | `admin`, `analyst`, `clinician` | Filterable laboratory confirmation queue (`status`, `county`, `sla_status`). |
| `POST` | `/api/lab-queue/{id}/acknowledge` | `admin`, `analyst`, `clinician` | Mark sample received in microbiology lab. |
| `POST` | `/api/lab-queue/{id}/assign` | `admin`, `analyst`, `clinician` | Assign specimen to a lab technician (`assignee`). |
| `POST` | `/api/lab-queue/{id}/escalate` | `admin`, `analyst`, `clinician` | Escalate urgent or SLA-breached specimen. |
| `POST` | `/api/lab-queue/{id}/complete` | `admin`, `analyst`, `clinician` | Submit confirmed MDR result, antibiotic panel, and discrepancy check. |
| `POST` | `/api/lab-queue/{id}/reject` | `admin`, `analyst`, `clinician` | Reject contaminated/insufficient specimen with reason. |
| `POST` | `/api/lab-queue/check-sla-breaches` | `admin`, `analyst`, `clinician` | Re-evaluate SLA timers across pending queue items. |
| `POST` | `/api/lab-queue/bulk-confirm` | `admin`, `analyst`, `clinician` | Bulk-confirm multiple lab queue items. |
| `GET` | `/api/alerts` / `/api/alerts/stats` | All authenticated | List surveillance alerts and severity/SLA summaries. |
| `POST` | `/api/alerts/simulate` | `admin`, `analyst` | Trigger a simulated outbreak/threshold alert for drills. |
| `POST` | `/api/alerts/bulk-acknowledge` | `admin`, `analyst`, `clinician` | Acknowledge multiple alerts in one request. |
| `POST` | `/api/alerts/{id}/acknowledge` / `resolve` / `assign` | `admin`, `analyst`, `clinician` | Triage, assign, or resolve an alert with resolution notes. |
| `GET` | `/api/actions` | `admin`, `analyst`, `clinician` | List county response playbook action items. |
| `PATCH` / `POST` | `/api/actions/{id}` | `admin`, `analyst`, `clinician` | Update action status or checklist completion. |

---

## 6. ML Operations, Administration, Backups & Notifications

| Method | Path | Allowed Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/ml/model-card` | All authenticated | Model documentation, cohort metadata, and limitations. |
| `GET` | `/api/ml/registry` / `/api/ml/active` | All authenticated | Versioned model registry and active artifact metadata. |
| `GET` | `/api/ml/performance` / `/api/ml/calibration` | All authenticated | Holdout AUROC/Brier metrics and 5-bin calibration curve. |
| `GET` | `/api/ml/drift` | All authenticated | Live 5-dimension PSI drift scores against training baselines. |
| `GET` | `/api/ml/recent-predictions` | All authenticated | Latest scored isolates for model monitoring. |
| `POST` | `/api/ml/retrain` | `admin` | Retrains the GAM-GBDT artifact (`backend/ml/train_model.py`), reloads cache, and audits the event. |
| `GET` / `POST` | `/api/admin/users` | `admin` | List users or provision a new account (generates CSPRNG temporary password if omitted, sets `must_change_password=1`). |
| `PATCH` | `/api/admin/users/{id}` | `admin` | Update `role`, `is_active`, or `county` scope. |
| `POST` | `/api/admin/users/{id}/reset-password` | `admin` | Issues a CSPRNG temporary password, sets `must_change_password=1`, and increments `token_version`. |
| `GET` | `/api/admin/backups` | `admin` | Lists available SQLite online backup files and sizes. |
| `POST` | `/api/admin/backup` | `admin` | Triggers an atomic online SQLite backup (`sqlite3.Connection.backup()`) and prunes old snapshots. |
| `GET` | `/api/audit/events` | `admin` (all), others (own) | Security and privileged-action audit stream. |
| `GET` | `/api/audit/stats` | `admin` | Aggregate counts of succeeded vs denied/failed audit events. |
| `GET` / `POST` | `/api/admin/glass-mappings` | `admin` | Inspect or create local-to-WHO GLASS ontology mappings. |
| `DELETE` | `/api/admin/glass-mappings/{id}` | `admin` | Delete a GLASS mapping rule. |
| `GET` / `PUT` | `/api/notifications/preferences` | `admin` | Inspect or update per-role severity thresholds and quiet hours. |
| `GET` | `/api/notifications/status` | All authenticated | Delivery channel readiness (`In-App`, `Email`, `SMS`, `Desktop`). |
| `GET` | `/api/notifications/log` | `admin`, `analyst` | Recent dispatched or logged notifications. |
| `POST` | `/api/notifications/send` | `admin` | Dispatches an alert via SMTP `STARTTLS` (if configured) or logs to `notification_log`. |
