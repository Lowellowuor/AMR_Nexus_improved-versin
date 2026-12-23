# 06 — Identity, RBAC Matrix, Privacy & Audit Specification

> **Authority Trace:** `[CSDB]` granular access control & auditability · `[OHAMRS]` multi-county/facility Kenyan health-data governance · `[GLASS]` de-identified surveillance exports.  
> **Legal Disclaimer:** Privacy/retention/residency controls below are architectural requirements to be reviewed and finalized by qualified Kenyan DPO / legal counsel under the Kenya Data Protection Act 2019 and Digital Health Act 2023 regulations (**OQ-1, OQ-6**). This document does not assert legal compliance determinations.

## 1. Authentication & Privileged Access Controls

- **Primary Protocol:** OIDC Authorization Code + PKCE (county/MoH SSO such as Keycloak or Entra ID — **OQ-2**).
- **Tokens:**
  - Access token: short-lived **JWT (15 min)**, signed with **RS256 or EdDSA** (JWKS rotation supported). Never stored in `localStorage`.
  - Refresh token: opaque rotating token in `HttpOnly; Secure; SameSite=Strict` cookie (7-day web max; offline capture governed separately by `offline_policy.grace_hours`). Token-reuse detection revokes entire token family and bumps `users.token_version`.
- **Local Password Fallback:** Argon2id hashing, min 12 chars, breached-password check, zero hardcoded defaults.
- **MFA:** Mandatory TOTP or WebAuthn for `system_admin`, `interop_admin`, `micro_approver`, `ams_approver`, and `ml_clinical_approver`. Step-up MFA prompt required on: breakpoint approval, model promote/rollback, role edits, and bulk/GLASS data exports.
- **Account hygiene:** No shared accounts; automatic 15-min idle lock; time-bounded admin role grants (`user_roles.expires_at`); Redis-backed login rate limiting.

## 2. Production Roles (6 Roles + Segregation Permissions)

| Code | Role | Typical Persona | Default Data Scope |
|---|---|---|---|
| `FW` | `field_worker` | Veterinary/environmental/community sample collector | Assigned `facility_id` / sampling site(s) |
| `LT` | `lab_technician` | Hospital / county microbiology bench officer | Assigned `facility_id` / laboratory |
| `CL` | `clinician` | Medical officer, ID physician, pharmacist / AMS clinician | Assigned `facility_id` / `county_code` |
| `SA` | `surveillance_analyst` | County / national epidemiologist, OHAMRS officer | Assigned `county_code` or National (read) |
| `IA` | `interop_admin` | Health-info / DHIS2 / WHONET / FHIR integration lead | National metadata & exports (no clinical overrides) |
| `ADM` | `system_admin` | Platform IT administrator | National system/user ops (**cannot** solo-approve clinical rules) |

*Separate additive approval permissions (enforcing dual control):* `micro_approver` (clinical microbiologist), `ams_approver` (AMS lead), `ml_clinical_approver` (clinical governance sign-off), `lab_supervisor` (bulk lab confirm).

## 3. Endpoint & Action RBAC Matrix

*(Legend: `C` = Create · `R` = Read · `U` = Update · `W` = Write/Trigger · `A` = Approve · `—` = Denied)*

| Endpoint / Action | FW | LT | CL | SA | IA | ADM | Segregation / Scope Enforcement |
|---|:---:|:---:|:---:|:---:|:---:|:---:|---|
| `GET /sites` | R | R | R | R | R | R | Assigned site (`FW`/`LT`), county/nat (`CL`/`SA`/`IA`/`ADM`); geomasked for aggregate views |
| `POST /sites/{id}/readiness` | W | W | — | — | — | W | Assigned site (`FW`/`LT`) + `If-Match` |
| `POST /sites`, `PATCH /sites/{id}` | — | — | — | W* | — | W | *`SA` restricted to own county |
| `POST /isolates` | C | C | C | — | — | — | Assigned facility |
| `POST /sync/batches` | C/U | C/U | C/U | — | — | — | Own captured records & assigned site only |
| `POST /imports/bulk` | — | C | — | C | C | — | `LT` own facility; `SA`/`IA` authorized scope |
| `POST /ast/interpret` | R | R | R | R | — | — | Stateless preview |
| `GET /breakpoints/bundle` | R | R | R | R | R | R | Signed read-only offline bundle |
| `GET /lab-queue` | — | R | R | R | — | — | Facility (`LT`/`CL`), county/nat (`SA`) |
| `POST /lab-queue/{id}/{ack\|assign\|escalate\|complete\|reject}` | — | W | — | — | — | — | **`CL` cannot self-verify lab AST results** |
| `POST /lab-queue/bulk-confirm` | — | W* | — | — | — | — | *Requires `lab_supervisor` permission |
| `POST /guidance` | — | — | R | R* | — | — | *Audit/educational review only for `SA` |
| `POST /predictions` | C* | C | C | — | — | — | *Draft pre-culture intake only |
| `POST /clinical-overrides` | — | W† | W | — | — | — | †`LT` AST holds; `CL` guidance/predictions |
| `GET /analytics/antibiogram`, `/clusters` | — | R | R | R | R | R | Small-cell suppression (`n < 5`) on non-clinical views |
| `POST /analytics/*/rebuild`, `/clusters/scan` | — | — | — | W | — | W | Async job |
| `GET /models`, `GET /models/{id}` | — | R | R | R | R | R | Open model-card transparency |
| `POST /models/retrain` | — | — | — | W | — | W | Async `ml_worker` |
| `POST /models/{id}/promote` / `rollback` | — | — | — | A* | — | A* | **Dual sign-off** (`ADM` + `ml_clinical_approver`) + MFA |
| `POST /admin/breakpoints` (draft) | — | — | — | — | — | W | Draft creation only; cannot self-approve |
| `POST /admin/breakpoints/{id}/approve` | — | — | — | — | — | — | **Requires BOTH `micro_approver` + `ams_approver` + MFA** |
| `GET/POST/PATCH /interop/mappings` | — | — | — | R | R/W | R | Dual review recommended before marking `approved` |
| `POST /interop/{sys}/exports`, `GET /exports` | — | — | — | R | R/W | R | `GLASS` official export requires `SA` + `IA` sign-off |
| `GET/POST/PATCH /admin/users`, `/roles` | — | — | — | — | — | R/W | MFA required |
| `GET /admin/audit-logs` | — | — | — | R* | R* | R | *Domain-scoped (`SA`/`IA`); full read (`ADM`) |

## 4. Append-Only, Hash-Chained Audit-Event Catalog

**Tamper-evidence mechanism:**
- Application DB role has `INSERT` + `SELECT` grants **only** on `audit_logs`.
- PostgreSQL `BEFORE UPDATE OR DELETE` trigger raises an exception unconditionally.
- Each entry computes `entry_hash = SHA-256(prev_hash || canonical_json(seq, occurred_at, actor_user_id, action, resource_type, resource_id, result, reason_code, before_json, after_json))`.
- Nightly verification job checks continuous chain integrity and alerts on any mismatch (`AUDIT_CHAIN_VERIFIED` / critical page on failure).

| Category | Required Event Actions |
|---|---|
| **Auth & Access** | `AUTH_LOGIN_SUCCEEDED`, `AUTH_LOGIN_FAILED`, `AUTH_MFA_VERIFIED`, `AUTH_MFA_FAILED`, `AUTH_TOKEN_REUSE_DETECTED`, `AUTH_LOGOUT`, `AUTH_LOGOUT_ALL`, `RBAC_ACCESS_DENIED`, `USER_CREATED`, `USER_ROLE_CHANGED`, `USER_DISABLED` |
| **Records & Sync** | `SAMPLE_CREATED`, `ISOLATE_CREATED`, `ISOLATE_UPDATED`, `ISOLATE_SOFT_DELETED`, `AST_SUBMITTED`, `AST_VERIFIED`, `AST_AMENDED`, `AST_QUARANTINED`, `LAB_QUEUE_REJECTED`, `SYNC_BATCH_RECEIVED`, `SYNC_CONFLICT_RESOLVED`, `RULE_VERSION_DRIFT_FLAGGED`, `BULK_IMPORT_STARTED`, `BULK_IMPORT_COMPLETED` |
| **Clinical & Overrides** | `GUIDANCE_REQUESTED` *(context hash only, no plaintext notes)*, `PREDICTION_GENERATED`, `PREDICTION_FALLBACK_USED`, `CLINICAL_OVERRIDE_RECORDED` *(mandatory `reason_code`, `before_json`, `after_json`, reviewer)*, `CLUSTER_ALERT_OPENED`, `CLUSTER_ALERT_ACKNOWLEDGED`, `CLUSTER_ALERT_RESOLVED` |
| **Rules & Standards** | `BREAKPOINT_BUNDLE_CREATED`, `BREAKPOINT_BUNDLE_SUBMITTED`, `BREAKPOINT_BUNDLE_APPROVED` *(both signer IDs)*, `BREAKPOINT_BUNDLE_RETIRED`, `CLSI_RULE_CHANGED`, `CLSI_RULE_APPROVED` |
| **ML Governance** | `ML_RETRAIN_REQUESTED`, `ML_CHALLENGER_EVALUATED`, `ML_MODEL_PROMOTED`, `ML_MODEL_ROLLED_BACK`, `ML_DRIFT_ALERT_TRIGGERED` |
| **Interop & Ops** | `INTEROP_MAPPING_APPROVED`, `INTEROP_EXPORT_TRIGGERED`, `INTEROP_EXPORT_SUCCEEDED`, `INTEROP_EXPORT_PARTIAL`, `INTEROP_EXPORT_FAILED`, `DATA_EXPORT_DOWNLOADED`, `BACKUP_CREATED`, `RESTORE_TEST_COMPLETED`, `AUDIT_CHAIN_VERIFIED` |

## 5. Privacy, Data Minimisation & Kenyan Health-Data Controls

- **Data minimisation:** Reject direct patient identifiers (full names, phone numbers, national IDs, exact home GPS) from all API ingestion schemas. Free-text note fields display client PII regex warnings (`piiGuard.ts`) and run server-side checks.
- **Pseudonymisation:** Server applies keyed HMAC-SHA256 using a **dedicated KMS-managed key** (`AMR_PSEUDONYM_HMAC_KEY`, versioned `hmac_v{k}_{hex}`), completely decoupled from `JWT_SECRET`. Client-supplied `pt_ke_` shortcuts are forbidden.
- **Geomasking & small-cell suppression:** Snap coordinates to ~5.5 km grid (`geomask_coordinates`) and suppress counts `0 < n < 5` on aggregate/external/non-clinical views.
- **Purpose limitation & DPIA:** Separate governance metadata tag for public-health surveillance vs secondary ML training. Complete formal DPIA prior to multi-county pilot (**OQ-6**).
- **Retention & residency:** Clinical records, audit logs, sync receipts, and export payloads carry configurable `retention_until` dates and Kenya-sovereign storage policy confirmed via **OQ-1 / OQ-6**.
