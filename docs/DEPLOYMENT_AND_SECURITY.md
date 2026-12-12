# Production Deployment, Security & Operations Runbook

This runbook defines the required environment hardening, initial administrator provisioning, database backup/recovery procedures, and security architecture for hosting AMR Nexus in a Ministry of Health or county self-hosted environment.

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
2. **Provision a Durable JWT Signing Secret (`AMR_JWT_SECRET`):**
   ```bash
   export AMR_JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
   ```
   - Must be at least 16 characters (`64` hex characters recommended).
   - If omitted, the server generates an ephemeral in-memory key on startup (invalidating sessions across restarts).
3. **Lock Down CORS Origins (`AMR_ALLOWED_ORIGINS`):**
   ```bash
   export AMR_ALLOWED_ORIGINS="https://amr.health.go.ke"
   ```
   - Wildcard `*` entries are automatically stripped and rejected by `backend/config.py`.
4. **Configure Persistent Storage Paths:**
   - Mount durable storage for `AMR_DB_PATH` (default `backend/data/amr_nexus.db`) and `AMR_BACKUP_DIR` (default `backend/data/backups`).
   - Do **not** place SQLite databases on network file shares (NFS/SMB) where POSIX locking semantics may corrupt WAL mode. Use local block storage or SSD volumes.
5. **Configure Outbound SMTP Alerts (Optional):**
   - Set `AMR_SMTP_HOST`, `AMR_SMTP_PORT` (`587`), `AMR_SMTP_USER`, `AMR_SMTP_PASSWORD`, `AMR_SMTP_FROM`, and `AMR_SMTP_TLS=true`.
   - When `AMR_SMTP_HOST` is unset, `Email` notifications degrade gracefully to `logged_only` records in `notification_log`.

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

- **Backend Container (`backend/Dockerfile`):** Runs `python3 -m backend.main` on `0.0.0.0:8001` as non-root `amruser` with persistent SQLite WAL storage mounted at `/var/lib/amr-nexus` and an automated `HEALTHCHECK` against `GET /ready`.
- **Frontend Container (`Dockerfile.frontend` + `nginx.frontend.conf`):** Serves pre-built static assets (`dist/`) via Nginx on port `3000` (`try_files $uri $uri/ /index.html`), forwarding `/api/`, `/health`, and `/ready` to `http://backend:8001` with `X-Forwarded-For` preserved.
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

Run `server.ts` behind a TLS-terminating reverse proxy (Nginx, Caddy, or Cloud Load Balancer). Set `AMR_EXTERNAL_BACKEND_URL="https://internal-api:8001"` to forward requests strictly over HTTP without spawning a local Python subprocess, or omit it for single-container hosting.

### Health & Readiness Probes

- **TLS:** Terminate HTTPS at the edge/proxy and forward `X-Forwarded-For` so `LoginRateLimiter` tracks distinct client IPs accurately.
- **Liveness Probe:** `GET /health` -> `200 OK` (`{"status":"ok","service":"amr-nexus-python-api",...}`).
- **Readiness Probe:** `GET /ready` -> `200 OK` (`{"status":"ready","db":"ok","model_id":"amr-xgb-empiric-ke-v4.1"}`) after SQLite WAL connectivity and ML artifact verification succeed.
- **Public Landing Endpoint:** `/welcome` and `/privacy` require zero authentication and render statically even with an offline API or `0` isolates.

---

## 4. Database Backup, Model Governance & Recovery

### Creating Online Backups

Administrators can trigger an atomic online backup without stopping traffic:

- **API:** `POST /api/admin/backup` (authenticated as `admin`) -> executes `sqlite3.Connection.backup()` under `DatabaseManager._write_lock` and prunes snapshots older than `AMR_DB_BACKUP_KEEP` (default `7`).
- **Listing Backups:** `GET /api/admin/backups` returns `{ filename, size_bytes, created_at }` sorted newest first.

### Restoring from Backup

1. Stop the service cleanly (`SIGTERM` checkpoints WAL automatically).
2. Back up any existing `.db`, `.db-wal`, and `.db-shm` files to a quarantine folder.
3. Copy the verified backup `.db` file to `AMR_DB_PATH` (removing stale `-wal` and `-shm` sidecar files).
4. Start the service and verify `GET /ready` returns `200 OK`.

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
| **Session Tokens** | HS256 JWT with `iss` (`amr-nexus`), `aud` (`amr-nexus-api`), `jti`, `exp`, and database-checked `token_version` (`tv`) for immediate session revocation on password reset/logout-all. Stored in memory in the browser (no `localStorage`). |
| **Brute-Force Protection** | Bounded thread-safe sliding-window `LoginRateLimiter` (`AMR_LOGIN_RATE_LIMIT` per `AMR_LOGIN_WINDOW_SECONDS`), returning `HTTP 429` + `Retry-After`. |
| **HTTP Security Headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cache-Control: no-store`. |
| **Data Minimization & Privacy** | No patient names or national ID numbers stored; clinical records keyed by `patient_id_hash`; frontend PII guard (`detectPotentialPii`); ~5.5 km coordinate geomasking on sampling sites; small-cell (`< 5`) suppression on aggregate `viewer` views. |
| **Data Subject Rights** | Self-service `GET /api/user/export-data` and `POST /api/user/delete-request`, plus immutable `audit_events` tracking logins, RBAC denials, user mutations, interop ingests, backups, and ML promotions. |
| **Self-Hosted Privacy** | Zero third-party analytics, trackers, advertising scripts, cookies, or external CDN fonts on `/welcome` or inside the application. |
