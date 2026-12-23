# 04 — OpenAPI Endpoint Outline & Core Schemas (`/api/v1`)

> **Authority Trace:** `[CSDB]` standardized REST API, pagination, auditing, access control · `[GLASS]` `[WHONET]` `[CLSI/EUCAST]` `[AWaRe]` `[FAIR/AI]` `[OHAMRS]`.

## 1. Cross-Cutting API Standards

- **Base path & versioning:** `/api/v1`. Non-breaking additive fields only within `v1`. Breaking changes require `/api/v2` with ≥ 6-month deprecation notice via `Deprecation` and `Sunset` HTTP headers.
- **Pagination:** Cursor-based (`?limit=50&cursor=<opaque>`, max `200`):
  ```json
  { "items": [], "next_cursor": "opaque_or_null", "total_estimate": 1240 }
  ```
- **Standard error envelope (RFC 9457 Problem Details):**
  ```json
  {
    "type": "https://api.amrnexus.example/errors/validation",
    "title": "Validation Failed",
    "status": 422,
    "code": "INVALID_MIC_VALUE",
    "detail": "MIC value must be > 0 and <= 2048 mg/L.",
    "field_errors": [{ "field": "ast_panel[0].mic_value", "code": "RANGE", "message": "Must be positive" }],
    "request_id": "req_01J..."
  }
  ```
- **Idempotency:** Required `Idempotency-Key` header (UUIDv4/v7) on all mutating `POST` routes (`isolates`, `sync/batches`, `imports/bulk`, `predictions`, `clinical-overrides`, `interop/*/exports`). Same key + same SHA-256 → replays original response (`Idempotent-Replayed: true`). Same key + different body → `409 Conflict`.
- **Optimistic concurrency:** Mutable `PATCH` / readiness endpoints require `If-Match: "<record_version>"` (`412`/`409` on mismatch).
- **Rate limits (Redis sliding window; returns `429` + `Retry-After`):** Login `8 / 5 min` per IP+email · Reads `120 / min` per user · Single writes `60 / min` · Sync batches `20 / min` · Bulk/interop/retrain `5 / min`.
- **Correlation:** `X-Request-Id` echoed on every response and recorded in `audit_logs` & structured logs.

---

## 2. Endpoint Outline

### 2.1 System & Auth
| Method & Path | Mode | Request Schema | Response Schema / Status |
|---|---|---|---|
| `GET /health`, `GET /ready` | Sync | — | `200 { status, db, redis, active_model_id, model_checksum_ok, active_breakpoint_version }` |
| `GET /standards/active` | Sync | — | `200 { standards[], active_breakpoint_versions[], active_model_id, aware_edition }` |
| `POST /auth/login` | Sync | `{ email, password } \| { oidc_code, code_verifier }` | `200 { access_token, expires_in: 900, mfa_required, user, permissions[] }` + `HttpOnly` refresh cookie |
| `POST /auth/mfa/verify` | Sync | `{ challenge_id, code }` | `200 { access_token, expires_in: 900, user, permissions[] }` |
| `POST /auth/refresh` | Sync | Refresh cookie | `200 { access_token, expires_in: 900 }` (rotates cookie; detects reuse) |
| `POST /auth/logout` | Sync | — | `204` (revokes session token; **never** clears client offline outbox) |
| `POST /auth/logout-all` | Sync | — | `204` (increments `token_version`) |
| `GET /auth/me` | Sync | — | `200 { user, roles[], permissions[], county_code, facility_id, offline_policy }` |

### 2.2 Sampling Sites & Offline Sync
| Method & Path | Mode | Request Schema | Response Schema / Status |
|---|---|---|---|
| `GET /sites` | Sync | Query: `county`, `sector`, `active`, `limit`, `cursor` | `200` paginated list (geomasked coords for non-clinical roles) |
| `POST /sites` | Sync | `{ mfl_code?, dhis2_org_unit_uid?, name, site_type, county_code, sector, lat, lon }` | `201` Site + `record_version: 1` |
| `PATCH /sites/{id}` | Sync | `If-Match` + partial fields | `200` updated Site or `409 Conflict` |
| `POST /sites/{id}/readiness` | Sync | `If-Match` + `{ reporting_month, status, culture_media_ok, missing_agent_ids[], notes }` | `200/201` Readiness report |
| `POST /sync/batches` | Sync | `{ device_id, client_app_version, client_rule_version, client_model_version, items[<=25] }` | `200 { batch_id, server_time, active_rule_version, active_model_version, results[] }` |
| `GET /sync/batches/{id}` | Sync | — | `200` batch receipt + item outcomes |

*Sync batch item outcome shape:*
```json
{
  "local_id": "0194...",
  "idempotency_key": "uuid",
  "outcome": "accepted | duplicate | conflict | rejected",
  "server_id": "uuid_or_null",
  "rule_drift_flagged": false,
  "conflict": { "server_version": 4, "server_snapshot": {}, "diff_fields": ["status"] },
  "error": { "code": "INVALID_SPECIMEN", "detail": "..." }
}
```

### 2.3 Lab Queue, Isolates, AST Interpretation & Bulk Import
| Method & Path | Mode | Request Schema | Response Schema / Status |
|---|---|---|---|
| `POST /isolates` | Sync | `Idempotency-Key` + `{ subject_raw_id_or_none, site_id, sector, specimen_type_code, collection_date, admission_date?, ward_type?, isolate_eligibility, submission_mode, organism_code?, ast_panel[] }` | `201` Sample + Isolate + interpreted AST results + queue routing status |
| `POST /ast/interpret` | Sync | `{ organism_code, sector, specimen_type_code, standard_preference?, ast_panel[{ antimicrobial_code, test_method, mic_mg_l?, mic_operator?, zone_mm?, submitted_sir? }] }` | `200 { breakpoint_version, interpretation_scope, results[], requires_lab_verification }` *(never defaults invalid/unmapped to R/I/S)* |
| `GET /breakpoints/bundle` | Sync | `If-None-Match` | `200` signed read-only JSON + `X-Bundle-Signature` + `provisional_only: true` |
| `GET /lab-queue` | Sync | Query: `status`, `facility_id`, `priority`, `queue_reason`, `rule_drift_flagged`, `limit`, `cursor` | `200` paginated queue |
| `POST /lab-queue/{id}/{acknowledge\|assign\|escalate\|complete\|reject}` | Sync | `complete`: verified `ast_panel[]` (no blank guesses); `reject`: `{ reason_code, note }` | `200` updated item + audit event |
| `POST /lab-queue/bulk-confirm` | Async | `{ item_ids[], reason_code? }` | `202 { job_id, status_url }` |
| `POST /imports/bulk` | Sync dry-run / Async | Multipart/JSON `{ format: 'csv'\|'whonet'\|'fhir', dry_run, content }` | `200` preview (`<=250` rows, `dry_run=true`) OR `202 { job_id, status_url }` |
| `GET /jobs/{job_id}` | Sync | — | `200 { job_id, status, progress_pct, counts: { total, imported, duplicate, quarantined, failed }, error_report_url }` |

### 2.4 Guidance, Predictions, Clinical Overrides & Model Registry
| Method & Path | Mode | Request Schema | Response Schema / Status |
|---|---|---|---|
| `POST /guidance` | Sync | `{ syndrome, sector, county_code, specimen_type_code, organism_code?, esbl_flag, carbapenemase_flag, renal_impairment, pregnancy_lactation, penicillin_allergy, fq_intolerance, age_years?, ward_type?, prior_abx_90d? }` | `200 { decision_support_disclaimer, human_review_required: true, breakpoint_version, antibiogram_snapshot_id, dedup_profile, model_version, source, conformal_abstain, options[], exclusions[], uncertainty_warning? }` |
| `POST /predictions` | Sync | Pre-AST features **only** (rejects post-AST fields `422`) | `201 { id, mdr_probability, mdr_flag, conformal_set[], conformal_abstain, anomaly_score, shap_contributions[], agent_susceptibilities[], model_version, source, fallback_reason?, human_review_required: true }` |
| `POST /clinical-overrides` | Sync | `Idempotency-Key` + `{ target_type, target_id, original_value, override_value, reason_code, rationale }` | `201` immutable override receipt |
| `GET /models`, `GET /models/{id}` | Sync | — | `200` full Model Card JSON (metrics, `synthetic_weight`, lineage hash, subgroup fairness, error-cost curve) |
| `POST /models/retrain` | Async | `{ reason, dataset_cutoff_date }` | `202 { job_id, status_url }` |
| `POST /models/{id}/promote` | Sync | Step-up MFA + dual-approval ticket `{ second_approver_id, justification }` | `200` activated model metadata |
| `POST /models/{id}/rollback` | Sync | Step-up MFA + `{ reason }` | `200` restored archived model |

### 2.5 Surveillance, Governance & Interoperability
| Method & Path | Mode | Request Schema | Response Schema / Status |
|---|---|---|---|
| `GET /analytics/antibiogram` | Sync | Query: `dedup_profile` (`CLSI_M39_FIRST_ISOLATE`\|`WHO_GLASS_SPECIMEN_FIRST`), `scope_type`, `scope_ref`, `sector`, `specimen_type`, `snapshot_id?` | `200` snapshot with Wilson 95% CI, `n < 30` flag, AWaRe tier, stockout flags |
| `POST /analytics/antibiograms/rebuild` | Async | `{ dedup_profile, scope_type, scope_ref, period_start, period_end }` | `202 { job_id }` |
| `GET /analytics/clusters` | Sync | Query: `status`, `severity`, `county`, `site_id`, `limit`, `cursor` | `200` persisted `cluster_alerts` |
| `POST /analytics/clusters/scan` | Async | `{ window_days?, county_code? }` | `202 { job_id }` |
| `GET /admin/audit-logs` | Sync | Query: `actor`, `action`, `resource_type`, `from`, `to`, `verify_chain`, `limit`, `cursor` | `200` immutable log entries + optional `{ chain_valid, checked_count }` |
| `GET/POST/PATCH /admin/users`, `/roles` | Sync | MFA-protected user/role/scope payloads | `200/201` |
| `POST /admin/breakpoints`, `/{id}/submit`, `/{id}/approve` | Sync | Draft bundle → golden test gate → dual sign-off (`micro_approver` + `ams_approver`) | `200/201` signed bundle |
| `GET/POST/PATCH /interop/mappings` | Sync | `{ system, terminology_system, source_field, local_value, external_code, external_label, version }` | `200/201` mapping row (`draft` -> `approved`) |
| `POST /interop/{whonet\|fhir\|khis\|glass}/exports` | Async | `Idempotency-Key` + `{ period, scope_county?, snapshot_id?, dry_run }` | `202 { export_id, job_id, status_url }` |
| `GET /interop/exports`, `GET /interop/exports/{id}` | Sync | Query: `system`, `status`, `period` | `200` status, `remote_ack_id`, `quarantined_count`, `payload_sha256`, reconcile link |

---

## 3. Contract-Testing Strategy (`src/api/client.ts` ↔ REST API)

1. **Schema-first CI lock:** FastAPI exports `packages/contracts/openapi.v1.yaml` on every commit; CI fails if working-tree diff is non-empty.
2. **Generated TS types:** `openapi-typescript` generates `apps/web/src/api/generated/schema.ts`; `tsc --noEmit` catches client drift immediately.
3. **Provider fuzzing:** `Schemathesis` runs against staging `/api/v1` validating status codes, RFC 9457 error shapes, pagination envelopes, and RBAC `401`/`403` boundaries.
4. **Consumer tests:** `Vitest` + `MSW` + `Zod` verify `client.ts` handles: `401` single-flight refresh & retry, `409` optimistic-lock conflict forwarding, `422` field-error mapping, `429` `Retry-After` backoff metadata, `Idempotency-Key` preservation across retries, and `202` async job polling.
