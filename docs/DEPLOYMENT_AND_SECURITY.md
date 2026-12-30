# Production Deployment, Security & Operations Runbook

This runbook defines the required environment hardening, initial administrator provisioning, database backup/recovery procedures, and security architecture for hosting AMR Nexus in a health-facility, county, or national self-hosted environment.

---

## 1. Pre-Launch Production Checklist

Before exposing AMR Nexus to users in production:

1. **Set Production Runtime Modes:**
   ```bash
   export NODE_ENV=production
   export AMR_ENV=production
   ```
   With `AMR_ENV=production`:
   - `AMR_SEED_DEMO_DATA` defaults to `false` (no synthetic patients, isolates, or demo alerts are inserted).
   - Reference catalogs (counties, WHO priority pathogens, sampling sites, GLASS templates, notification defaults) still initialize cleanly and idempotently.
   - Note on managed runtimes (e.g., Cloud Run): `server.ts` evaluates `IS_PROD` as `NODE_ENV === 'production' || AMR_ENV === 'production' || (Boolean(K_SERVICE) && NODE_ENV !== 'development')` so development previews on `K_SERVICE` with `NODE_ENV=development` continue serving Vite middleware safely.
2. **Provision Durable Signing & Pseudonymization Secrets (`AMR_JWT_SECRET`, `AMR_PSEUDONYM_KEY`):**
   ```bash
   export AMR_JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
   export AMR_PSEUDONYM_KEY="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
   ```
   - `AMR_JWT_SECRET` must be at least 16 characters (`64` hex characters recommended). When `AMR_ENV=production`, startup fails fast (`RuntimeError`) if it is missing or too short.
   - `AMR_PSEUDONYM_KEY` **must** also be set (`>= 16` chars) and strictly distinct from `AMR_JWT_SECRET` when `AMR_ENV=production` (startup fails fast if missing, weak, or identical in any environment). In non-production dev environments, omitting `AMR_PSEUDONYM_KEY` generates a random ephemeral key distinct from `AMR_JWT_SECRET` and logs a warning.
   - Caller-supplied `pt_ke_`/`pt_hmac_` pre-pseudonymized patient IDs are **rejected with `HTTP 400 INVALID_PSEUDONYM`** for all standard roles (including `admin`), and are accepted only for the dedicated privileged `interop_admin` role with an immutable `PRE_PSEUDONYMIZED_ID_ACCEPTED` audit log entry on every use.
3. **Lock Down CORS Origins & Trusted Proxies (`AMR_ALLOWED_ORIGINS`, `AMR_TRUSTED_PROXIES`):**
   ```bash
   export AMR_ALLOWED_ORIGINS="https://amr.health.go.ke"
   export AMR_TRUSTED_PROXIES="172.16.0.0/12,127.0.0.1/32"
   ```
   - Wildcard `*` entries are automatically stripped and rejected by `backend/config.py`, and the same-host CORS fallback is disabled in production.
   - `X-Forwarded-For` is honored only when the immediate peer IP matches `AMR_TRUSTED_PROXIES`.
4. **Configure Persistent Storage Paths (or PostgreSQL 16 Override):**
   - Mount durable storage for `AMR_DB_PATH` (default `backend/data/amr_nexus.db`) and `AMR_BACKUP_DIR` (default `backend/data/backups`).
   - Do **not** place SQLite databases on network file shares (NFS/SMB) where POSIX locking semantics may corrupt WAL mode. Use local block storage or SSD volumes, or migrate to PostgreSQL 16 using `docker-compose.postgres.yml` (pooled via `psycopg_pool.ConnectionPool`, default `min=2`, `max=16` against `AMR_MAX_CONCURRENT_REQUESTS=64` for a 4:1 ratio).
5. **Configure Outbound SMTP Alerts & Failover Webhook (Optional):**
   - Set `AMR_SMTP_HOST`, `AMR_SMTP_PORT` (`587`), `AMR_SMTP_USER`, `AMR_SMTP_PASSWORD`, `AMR_SMTP_FROM`, and `AMR_SMTP_TLS=true`.
   - SMTP delivery is queued off the HTTP request thread via a bounded background worker (`maxsize=256`, `AMR_ASYNC_NOTIFICATIONS=true` default) with exponential backoff + jitter and optional SSRF-guarded `AMR_ALERT_WEBHOOK_URL` failover.
6. **Production Node.js Fallback Policy (`AMR_ALLOW_NODE_FALLBACK`):**
   - `server.ts` defaults `AMR_ALLOW_NODE_FALLBACK` to **`false`** in production. If the primary Python backend fails to start or exits unexpectedly, the gateway exits non-zero rather than silently substituting `serverFallback.ts`.
7. **Live Container Smoke Verification Status:**
   - Offline unit/adapter tests pass in pure stdlib Python. Full live PostgreSQL + `xgboost` `.ubj` container verification is scripted in `backend/scripts/smoke_docker_postgres_xgb.py` and wired into `.github/workflows/ci.yml`; it requires a Docker host with `psycopg_pool` and `xgboost` installed and has **not** yet been verified against live hospital infrastructure.

---

## 2. Initial Administrator Provisioning

No default user accounts or passwords exist in the codebase or database schema. Two provisioning paths are supported on an empty `users` table:

### Option A: Interactive First-Run UI Setup (Recommended for Interactive Installs)

1. Leave `AMR_BOOTSTRAP_ADMIN_PASSWORD` unset.
2. Optionally set `export AMR_BOOTSTRAP_TOKEN="<one-time-setup-token>"` in exposed environments so unauthenticated visitors cannot claim initial setup without the token.
3. Start the application (`npm run build && npm start`).
4. Navigate to `https://<your-domain>/login`.
5. `GET /api/auth/bootstrap-status` returns `{"needs_setup": true, "requires_token": boolean}` and displays the **Initial Administrator Setup** form.
6. Create the national administrator account (`>= 12` chars with uppercase, lowercase, digit, and symbol). `POST /api/auth/bootstrap-admin` permanently locks (`HTTP 403`) immediately after the first user row is committed.

### Option B: Non-Interactive Environment Bootstrap (CI/CD & Container Deployments)

Set `AMR_BOOTSTRAP_ADMIN_EMAIL` and `AMR_BOOTSTRAP_ADMIN_PASSWORD` before first boot:

```bash
export AMR_BOOTSTRAP_ADMIN_EMAIL="amr-admin@health.go.ke"
export AMR_BOOTSTRAP_ADMIN_PASSWORD="<strong-12+-char-password>"
```

On startup, `bootstrap_admin_from_env()` validates password strength (`validate_password_strength`), inserts the `admin` account if `users` is empty, and writes an `ADMIN_BOOTSTRAP_ENV` audit record. Remove or rotate the bootstrap variable after initial deployment if desired.

---

## 3. Decoupled Deployment Topologies, TLS, CORS & Health Probes

AMR Nexus supports independent deployment of the Frontend SPA and the Python API backend:

### Topology A: Isolated Two-Service Stack (`docker-compose.yml` or Kubernetes)

- **Backend Container (`backend/Dockerfile`):** Runs `python3 -m backend.main` (`python:3.13-slim`) on internal-only port `8001` (`expose: ["8001"]`, never bound directly to the host) as non-root `amruser` with `BoundedThreadingHTTPServer` (`AMR_MAX_CONCURRENT_REQUESTS=64`, `15s` handler socket timeout), persistent SQLite WAL storage mounted at `/var/lib/amr-nexus`, and an automated `HEALTHCHECK` against `GET /ready`.
- **Optional PostgreSQL 16 Profile (`docker-compose.postgres.yml`):** Starts `postgres:16-alpine` on internal-only port `5432` with `wal_level=replica`, `archive_mode=on`, WAL archive volume, `backup-scheduler` sidecar invoking `backend/scripts/scheduled_backup.sh` (AES-256 OpenSSL encryption + optional `s3://`/`rclone` offsite sync), `backend/migrations/postgres/001_initial_schema.sql` mounted into `/docker-entrypoint-initdb.d/`, builds the backend with `ARG INSTALL_POSTGRES=true` (`psycopg[binary]`, `psycopg_pool`), and routes `create_database_manager()` onto `backend/db_postgres.py` via `AMR_DATABASE_URL`.
- **Frontend Container (`Dockerfile.frontend` + `nginx.frontend.conf`):** Serves pre-built static assets (`dist/`) via Nginx with HTTP (`:3000`) -> HTTPS (`:3443`) redirect, TLS 1.2/1.3 termination, `limit_req_zone` rate limiting, slow-loris timeouts (`15s`), HSTS, CSP, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Permissions-Policy`.
- **Startup Ordering:** `docker-compose.yml` gates frontend startup on `backend` passing `service_healthy`.

### Topology B: Static CDN Frontend + Standalone API Host (Cross-Origin)

1. Build the frontend targeting the remote API domain:
   ```bash
   VITE_API_BASE_URL="https://api.amr.health.go.ke/api" npm run build
   ```
2. Deploy `dist/` to any static edge host or CDN (`https://amr.health.go.ke`).
3. Run `backend/main.py` behind HTTPS on `https://api.amr.health.go.ke` with:
   ```bash
   export AMR_ALLOWED_ORIGINS="https://amr.health.go.ke"
   ```
4. Because authentication uses in-memory `Authorization: Bearer <jwt>` headers rather than cookies, cross-origin requests remain immune to CSRF while exposing `X-Request-Id` and `Retry-After` headers safely.

### Topology C: Express Reverse Proxy Gateway (`server.ts`)

Run `server.ts` behind a TLS-terminating reverse proxy (Nginx, Caddy, or Cloud Load Balancer). Set `AMR_EXTERNAL_BACKEND_URL="https://internal-api:8001"` to forward requests strictly over HTTP without spawning a local Python subprocess, or omit it for single-container hosting. Always keep `AMR_ALLOW_NODE_FALLBACK=false` in production.

### Health & Readiness Probes

- **TLS:** Terminate HTTPS at the edge/proxy and forward `X-Forwarded-For` so rate limiters track distinct client IPs accurately.
- **Liveness Probe:** `GET /health` -> `200 OK` (`{"status":"ok","service":"amr-nexus-python-api",...}`) or `503 MODEL_UNAVAILABLE` if `model_artifact.json` is missing/corrupt.
- **Readiness Probe:** `GET /ready` -> `200 OK` (`{"status":"ready","db":"ok","model_id":"amr-xgb-empiric-ke-v4.1"}`) after SQLite WAL connectivity and ML artifact verification succeed.
- **Public Landing Endpoint:** `/welcome` and `/privacy` require zero authentication and render statically even with an offline API or `0` isolates.

---

## 4. Database Backup, Model Governance & Recovery

### Creating Online Backups

Administrators can trigger an atomic online backup without stopping traffic:

- **API:** `POST /api/admin/backup` (authenticated as `admin`) -> executes `sqlite3.Connection.backup()` under `DatabaseManager._write_lock` and prunes snapshots older than `AMR_DB_BACKUP_KEEP` (default `7`).
- **Listing Backups:** `GET /api/admin/backups` returns `{ filename, size_bytes, created_at }` sorted newest first.

### Verifying Backups & Running an Isolated Restore Drill

Run the verification script before relying on any snapshot:

```bash
python3 backend/scripts/verify_backup_restore.py \
  --backup-path backend/data/backups/<snapshot>.db \
  --source-path backend/data/amr_nexus.db
```

This copies the snapshot into a temporary directory and checks `PRAGMA integrity_check == 'ok'`, `PRAGMA foreign_key_check`, survival and active enforcement of append-only audit triggers (`trg_audit_events_no_update`, `trg_audit_events_no_delete`), and critical table row counts against the source DB.

### Exporting SQLite Data to PostgreSQL 16

```bash
python3 backend/scripts/export_sqlite_to_postgres.py \
  --sqlite-path backend/data/amr_nexus.db \
  --sql-out tmp/amr_pg_seed.sql \
  --manifest-out tmp/amr_pg_manifest.json
```

The script opens SQLite read-only, validates JSON payloads for `JSONB` columns, escapes identifiers/quotes safely, emits transactional `INSERT ... ON CONFLICT DO NOTHING;` statements in foreign-key order, and writes per-table row counts plus SHA-256 checksums for reconciliation.

### Restoring from Backup

1. Stop the service cleanly (`SIGTERM` checkpoints WAL automatically).
2. Back up any existing `.db`, `.db-wal`, and `.db-shm` files to a quarantine folder.
3. Verify the target snapshot with `verify_backup_restore.py`, then copy it to `AMR_DB_PATH` (removing stale `-wal` and `-shm` sidecar files).
4. Start the service and verify `GET /ready` returns `200 OK`.

Operational downtime SOPs, statutory retention periods, the 72-hour Kenya ODPC breach playbook, and vendor DPA tracking live in `docs/CLINICAL_CONTINUITY_AND_COMPLIANCE.md`. Local Kenyan hospital validation gates live in `docs/PILOT_VALIDATION_AND_RECALIBRATION.md`.

### Controlled ML Retraining, Failure Slicing & Concept Drift Audits

- `GET /api/ml/discrepancies` surfaces live ML-vs-Lab outcome mismatches, Decision-Curve Analysis (DCA) net benefit, **Automated Failure-Slice Error Clustering** (`error_slices[]`), live **Concept Drift $P(Y|X)$** (`concept_drift`), live sector fairness metrics, and retraining readiness (`50` confirmed target).
- `POST /api/ml/retrain` (`admin` only) trains a candidate challenger artifact (`challenger_artifact.json`) using grouped temporal splits and confirmed Kenyan outcomes (`confirmed_mdr IS NOT NULL`) without altering live inference, logging `ML_CHALLENGER_TRAINED` to `audit_events`.
- Promotion to live champion requires explicit `admin` approval via `POST /api/ml/promote` after reviewing `GET /api/ml/challenger` holdout AUROC, Brier score, IPW performance, and calibration-slope gates, logging `ML_CHALLENGER_PROMOTED`.
- Versioned surveillance briefings saved via `POST /api/reports/archive` are stored atomically in `report_archive` inside the same SQLite database covered by `POST /api/admin/backup`.

---

## 5. Security, Kenya Digital Health Act 2023 & DPA 2019 Controls

| Control Area | Implementation |
| --- | --- |
| **Password Hashing** | Per-user 16-byte CSPRNG salt + `hashlib.scrypt` (`N=16384, r=8, p=1, dklen=32`) verified with `hmac.compare_digest`. |
| **Password Policy** | Minimum 12 chars, max 128 chars; requires upper, lower, numeric, and symbol characters; blocks email username and known defaults. |
| **Session Tokens & Idle Lock** | HS256 JWT with `iss`, `aud`, `jti`, `exp`, and database-checked `token_version` (`tv`). Retained strictly in memory (no `localStorage`). A 15-minute inactivity timer clears the JWT, query cache, and encrypted offline queue. |
| **MFA & Mandatory Password Reset** | Pure-stdlib RFC 6238 TOTP MFA (`POST /api/user/mfa/*`) with 8 single-use hashed recovery codes. Server-side `403 PASSWORD_CHANGE_REQUIRED` blocks API access until temporary passwords are rotated. |
| **Emergency Break-Glass Access** | Audited 2-hour cross-county override (`POST /api/auth/break-glass`) for defined clinical reason codes with `BREAK_GLASS_READ` logging, admin email/webhook alert, and 24-hour review queue (`/api/admin/break-glass`). |
| **Brute-Force & Proxy Protection** | IP + per-account sliding-window rate limiters on `/api/auth/login` (`HTTP 429` + `Retry-After`). `X-Forwarded-For` honored only from `AMR_TRUSTED_PROXIES`. |
| **Immutable Audit & Soft-Delete** | Database triggers (`BEFORE UPDATE`/`DELETE`) enforce append-only `audit_events` in both SQLite and PostgreSQL (`break_glass_sessions` also blocks deletion). Predictions and cases use soft-delete (`deleted_at`, `deleted_by`, `delete_reason`). |
| **Offline Queue & Concurrency** | Browser IndexedDB offline queue is encrypted with WebCrypto `AES-GCM-256` using a non-extractable in-memory key cleared on logout/lock. Outcome confirmations return `409 CONFLICT_STALE_RECORD` on stale updates. |
| **Strict Interop & Failover Alerts** | WHONET/FHIR ingestion rejects missing county or `subject.reference` fields instead of inventing defaults. SMTP retries with SSRF-guarded HTTPS webhook failover (`AMR_ALERT_WEBHOOK_URL`). |
| **HTTP Security Headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cache-Control: no-store`. |
| **Data Minimization & Privacy** | No patient names or national ID numbers stored; clinical records keyed by 128-bit HMAC `patient_id_hash` (`AMR_PSEUDONYM_KEY`); frontend PII guard (`detectPotentialPii`); ~5.5 km coordinate geomasking; small-cell (`< 5`) suppression on aggregate `viewer` views. |
| **Data Subject Rights** | Self-service `GET /api/user/export-data` and `POST /api/user/delete-request`, plus immutable `audit_events` tracking logins, RBAC denials, break-glass reads, user mutations, interop ingests, backups, and ML promotions. |
| **Zero-Pickle Shadow ML** | `backend/ml/ncbi_shadow.py` verifies SHA-256 checksums across all 9 artifacts before loading and uses the committed pure-JSON encoder (`amr_ncbi_preprocessor.json`) instead of `joblib` pickle loading. |
| **Self-Hosted Privacy** | Zero third-party analytics, trackers, advertising scripts, cookies, or external CDN fonts on `/welcome` or inside the application. |
