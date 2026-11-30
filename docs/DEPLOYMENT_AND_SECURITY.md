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
2. Start the application (`npm run build && npm start`).
3. Navigate to `https://<your-domain>/login`.
4. `GET /api/auth/bootstrap-status` returns `{"needs_setup": true}` and displays the **Initial Administrator Setup** form.
5. Create the national administrator account (`>= 12` chars with uppercase, lowercase, digit, and symbol). `POST /api/auth/bootstrap-admin` permanently locks (`HTTP 403`) immediately after the first user row is committed.

### Option B: Non-Interactive Environment Bootstrap (CI/CD & Container Deployments)

Set `AMR_BOOTSTRAP_ADMIN_EMAIL` and `AMR_BOOTSTRAP_ADMIN_PASSWORD` before first boot:

```bash
export AMR_BOOTSTRAP_ADMIN_EMAIL="amr-admin@health.go.ke"
export AMR_BOOTSTRAP_ADMIN_PASSWORD="<strong-12+-char-password>"
```

On startup, `bootstrap_admin_from_env()` validates password strength (`validate_password_strength`), inserts the `admin` account if `users` is empty, and writes an `ADMIN_BOOTSTRAP_ENV` audit record. Remove or rotate the bootstrap variable after initial deployment if desired.

---

## 3. Reverse Proxy, TLS & Health Probes

Run `server.ts` behind a TLS-terminating reverse proxy (e.g., Nginx, Caddy, or Cloud Load Balancer):

- **TLS:** Terminate HTTPS at the proxy and forward `X-Forwarded-For` so login rate limiting (`LoginRateLimiter`) tracks distinct client IPs accurately.
- **Liveness Probe:** `GET /health` -> `200 OK` (`{"status":"ok",...}`)
- **Readiness Probe:** `GET /ready` -> `200 OK` (`{"status":"ready","db":"ok",...}`) after SQLite WAL connectivity and ML artifact verification succeed.
- **Public Landing Endpoint:** `/welcome` requires zero authentication and operates even if analytics tables contain `0` isolates.

---

## 4. Database Backup & Recovery

### Creating Online Backups

Administrators can trigger an atomic online backup without stopping traffic:

- **API:** `POST /api/admin/backup` (authenticated as `admin`) -> executes `sqlite3.Connection.backup()` under `DatabaseManager._write_lock` and prunes snapshots older than `AMR_DB_BACKUP_KEEP` (default `7`).
- **Listing Backups:** `GET /api/admin/backups` returns `{ filename, size_bytes, created_at }` sorted newest first.

### Restoring from Backup

1. Stop the service cleanly (`SIGTERM` checkpoints WAL automatically).
2. Back up any existing `.db`, `.db-wal`, and `.db-shm` files to a quarantine folder.
3. Copy the verified backup `.db` file to `AMR_DB_PATH` (removing stale `-wal` and `-shm` sidecar files).
4. Start the service and verify `GET /ready` returns `200 OK`.

---

## 5. Security & Kenya Data Protection Act 2019 Controls

| Control Area | Implementation |
| --- | --- |
| **Password Hashing** | Per-user 16-byte CSPRNG salt + `hashlib.scrypt` (`N=16384, r=8, p=1, dklen=32`) verified with `hmac.compare_digest`. |
| **Password Policy** | Minimum 12 chars, max 128 chars; requires upper, lower, numeric, and symbol characters; blocks email username and known defaults. |
| **Session Tokens** | HS256 JWT with `iss` (`amr-nexus`), `aud` (`amr-nexus-api`), `jti`, `exp`, and database-checked `token_version` (`tv`) for immediate session revocation on password reset/logout-all. Stored in memory in the browser (no `localStorage`). |
| **Brute-Force Protection** | Bounded thread-safe sliding-window `LoginRateLimiter` (`AMR_LOGIN_RATE_LIMIT` per `AMR_LOGIN_WINDOW_SECONDS`), returning `HTTP 429` + `Retry-After`. |
| **HTTP Security Headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cache-Control: no-store`. |
| **Data Minimization (DPA 2019)** | No patient names or national ID numbers stored; clinical records keyed by pseudonymized `patient_id_hash`. |
| **Data Subject Rights** | Self-service `GET /api/user/export-data` and `POST /api/user/delete-request`, plus immutable `audit_events` tracking logins, RBAC denials, user mutations, backups, and exports. |
| **Self-Hosted Privacy** | Zero third-party analytics, trackers, advertising scripts, cookies, or external CDN fonts on `/welcome` or inside the application. |
