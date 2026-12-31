# AMR Nexus

**Kenya National Antimicrobial Resistance (AMR) Surveillance & Clinical Decision-Support Platform**

> **Clinical Safety Notice:** Decision support only. Not a diagnosis. Confirm with laboratory culture and antimicrobial susceptibility testing (AST) results before changing treatment.

AMR Nexus unifies isolate records, automated CLSI/EUCAST breakpoint validation, SLA-tracked microbiology confirmation queues, One Health surveillance (Human, Animal, and Environment), leak-free pre-AST Multidrug Resistance (MDR) risk stratification, spatiotemporal ward outbreak detection, Early Warning System (EWS) forecasting, and WHONET / HL7 FHIR R4 / Kenya KHIS (DHIS2) / WHO GLASS interoperability across Kenya's 47 counties.

---

## Key Capabilities

- **Standards-Compliant Clinical Microbiology (`CLSI M100 36th Ed. 2026` & `EUCAST v16.1 2026`):** Automatic `S / I / R` interpretation from raw MIC (`mg/L`) or Kirby-Bauer disk-diffusion zone diameters (`mm`), `CLSI VET01 / EUCAST ECOFF` differentiation for Animal/Environment isolates, structured multi-drug AST panel verification inside the SLA-tracked **Lab Queue** (with CLSI hold overrides), and WHONET-style intrinsic-resistance & impossible-phenotype alerts.
- **Antibiogram-Grounded, WISCA-Personalized & PK/PD-Aware Clinical Guidance (`/guidance`):** Deterministic treatment recommendations grounded in both live county CLSI M39 `%S` susceptibility (`local_pct_s`, `local_n`) and **patient-personalized XGBoost WISCA `P(S | X, Drug)`** across 6 core Kenyan empiric agents (`Ceftriaxone`, `Ciprofloxacin`, `Gentamicin`, `Amikacin`, `Meropenem`, `Piperacillin-Tazobactam`), county reagent stockout warnings, and explicit patient contraindication filtering (renal impairment, pregnancy/lactation, penicillin anaphylaxis, fluoroquinolone intolerance).
- **Deterministic Phenotyping vs. Leak-Free Empiric XGBoost Suite (`amr-xgb-empiric-ke-v4.1`):**
  - **Deterministic AST Classifier:** Separates laboratory-observed resistance tiers per **Magiorakos et al. (2012)** (`Susceptible`, `Non-MDR Resistant`, `MDR`, `XDR`, `PDR`) and **WHO BPPL 2024** priority phenotypes (`CRAB`, `CRE`, `3GC-R`, `CRPA` [reclassified to High], `MRSA`, `FQ-R_SAL`, `VRSA`).
  - **Pre-AST Empiric XGBoost & Multi-Agent WISCA (`TRIPOD+AI` & `PROBAST+AI`):** Pure-Python regularized second-order Newton-Raphson **XGBoost (`gbtree`, `binary:logistic`)** ensemble (`55` depth-3 trees + 6 separate per-agent WISCA susceptibility GBDT classifiers) trained with **patient-grouped (`patient_id_hash`) forward-temporal splits**, Empirical-Bayes facility baseline logit offsets, **IPW verification-bias weighting** (`ipw_auroc: 0.776`) alongside **8% random low-risk audit queue sampling**, and **syndrome-specific asymmetric cost thresholds** (`0.28` ICU/sepsis, `0.30` pediatric sepsis, `0.40` hospital/wound, `0.55` outpatient UTI). Excludes all AST outcomes from pre-AST inference (zero leakage) and delivers exact **TreeSHAP** attributions, **90%-coverage Split-Conformal prediction sets (`{MDR}`, `{Non-MDR}`, or `{MDR, Non-MDR}` abstention)**, and an unsupervised **48-tree Isolation Forest OOD detector**.
  - **Closed-Loop ML Governance, Failure Slicing & Champion/Challenger Retraining:** Monitors 5-dimension **PSI covariate drift**, live **Concept Drift $P(Y|X)$**, **Automated Failure-Slice Error Clustering** (ward/specimen/facility/pathogen/missingness), Decision-Curve Analysis (DCA) net benefit, and retraining cohort readiness (`50+` confirmed outcomes) with automated calibration-slope, AUROC, and Brier promotion gates (`/model-card`).
- **CLSI M39 Antibiograms & WHO AWaRe 2025 Scorecards:** Automated 365-day first-isolate-per-patient deduplication (`patient_id_hash + pathogen`), human diagnostic eligibility filtering, selective cascade tiering (`Access` / `Watch` / `Reserve`), intrinsic resistance `R*` markers, prior-period `delta_pct_s` shifts, county reagent stockout flags, `< 30 isolates` statistical caution flags, and dual **WHO AWaRe 2025** tracking (hospital pharmacy DDD/1,000 vs. isolate AST proxy) against the UNGA 2024 **>= 70% Access** benchmark.
- **Hospital-Acquired Ward Cluster Detection & IPC Bundles:** Rolling 14-day spatiotemporal rules detect nosocomial transmission clusters (`>= 2` isolates sharing facility, ward, pathogen, and resistance mechanism, or immediate single-case escalation for `VISA/VRSA`), auto-opening `CASE-IPC-*` outbreak dossiers with ward patient/isolate swimlanes, interactive 5-item **WHO IPC Containment Bundles**, explicit isolate case splitting, and one-click County Action Playbooks.
- **Lab Readiness & Interoperability:** Monthly facility **Lab Readiness & Disk Stockout Check-Ins** (including 6-month readiness history and CLSI failure tracking) separate true `0%` resistance from diagnostic blind spots, alongside extended CSV bulk validation, pre-flight **Dry-Run Preview** (`dry_run: true`) for native **WHONET** CSV/TSV and **HL7 FHIR R4** (`Bundle` / `DiagnosticReport` / `Observation`) ingestion, auto-discovered **Unmapped GLASS Terminology** suggestions, **Kenya KHIS / DHIS2** period/county aggregate push, and persistent **Versioned Report Snapshot Archiving**.
- **Offline-First PWA Field Capture:** Installable Vite PWA (`vite-plugin-pwa`) with IndexedDB background queueing, live queue badges in Sampling Sites, `idempotency_key` deduplication, and browser geolocation capture (with ~5.5 km coordinate geomasking) for veterinary and environmental field teams.
- **One Health, Multivariate Ridge EWS & Epidemiological Rigor:** Wilson 95% intervals, Newcombe-Wilson difference CIs, Empirical-Bayes shrinkage, Benjamini-Hochberg FDR, Levin Population Attributable Fraction (`PAF %`), Spearman rank correlation (`rho` + Fisher CI), Mantel-Haenszel adjusted OR, Tricycle *E. coli* drug-class overlap, and 90-day **Multivariate Ridge Regression EWS** incorporating Kenyan bimodal rainy seasonality, testing-volume ratio, and AWaRe Watch/Reserve pressure.
- **Kenya Digital Health Act 2023 & Kenya DPA 2019 Alignment:** Dedicated 128-bit `AMR_PSEUDONYM_KEY` pseudonymization, PII detection warnings, small-cell (`< 5`) suppression for aggregate `viewer` roles, pure-stdlib RFC 6238 TOTP MFA with 8 single-use recovery codes, audited 2-hour emergency break-glass access with 24-hour admin review, append-only `audit_events` database triggers, soft-deletion for predictions/cases, AES-GCM-256 encrypted IndexedDB offline queueing, 15-minute idle screen lock, and self-service data export/deletion workflows.

---

## Architecture Overview

AMR Nexus cleanly separates the **React/PWA Frontend Tier** from the **Python 3.13 Surveillance & ML REST API** across an explicit HTTP/JSON contract (`Authorization: Bearer <jwt>` + strict CORS allowlisting). Both tiers can run on completely independent processes, VMs, CDN/Nginx hosts, or containers, or behind the included Node.js gateway (`server.ts`) for single-port deployments.

![AMR Nexus System Architecture](docs/architecture-diagram.svg)

---

## Role-Based Access Control (RBAC)

Access is enforced both in the UI router (`src/config/navigation.ts`, `src/App.tsx`) and authoritatively on every backend endpoint:

| Role | Scope | Permitted Modules & Operations | Restricted From |
| --- | --- | --- | --- |
| **`admin`** | National (47 counties) | Unrestricted access across Surveillance, Clinical, Operations, Governance, Notification Routing, User Management, Audit Log, Online Backups, GLASS Mapping, KHIS/DHIS2 Push, and ML Challenger Retrain/Promote | None |
| **`analyst`** | National or assigned county | All Surveillance modules (incl. Compare Scopes, CLSI Antibiograms, One Health, EWS Forecast), Data Quality audits, Bulk Import, WHONET/FHIR/DHIS2 interop, Lab Readiness, Cases, Lab Queue, Predict MDR, Alerts (`+ simulate`), Actions, and Reports/GLASS | User Management, Audit Log, GLASS Mapping, Notification Routing, DB Backups, ML Retrain/Promote |
| **`clinician`** | Assigned county / facility | Predict MDR, Prediction History, Clinical Guidance, Cases (+ WHO IPC Bundle), Lab Queue (structured AST panels), Bulk Import, WHONET/FHIR dry-run & import, Lab Readiness & Reagent Check-In (`/data-quality`), Alerts, Action Tracker, and Surveillance views (Antibiograms, Compare, Hotspots, EWS, One Health) | National/county completeness diagnostics, DHIS2 Push, Alert Simulate, Notification Routing, and all `/admin/*` & ML retrain/promote endpoints |
| **`viewer`** | National read-only observer (small cells `< 5` suppressed) | Surveillance views (Dashboard, Analytics, Compare Scopes, Pathogen Explorer, CLSI Antibiograms, Hotspots, One Health, EWS Forecast, Contributing Factors, AMU, Sampling Sites), Prediction History, Alerts, Reports & GLASS, Model Health & Card, Modelling Approach, Settings | Any write/clinical workflow (`Predict`, `Guidance`, `Cases`, `Lab Queue`, `Bulk Import`, `Actions`, `Interop`, `Lab Readiness`), `Data Quality`, and all `/admin/*` endpoints |

---

## Quick Start (Running Locally)

### 1. System Prerequisites & Requirements

Verify the following tools are installed on macOS, Linux, or Windows (WSL2 recommended):

| Requirement | Minimum Version | Why It Is Needed | Verify Command |
| --- | --- | --- | --- |
| **Node.js & npm** | Node `>= 20.x` (tested on `22.x`), npm `>= 10` | Compiles React 19 + TypeScript + Vite SPA, runs frontend tests (`tsx`), and optional gateway | `node -v && npm -v` |
| **Python** | Python `>= 3.11` (`3.13` in Docker, CI & ML training) | Runs the standalone backend REST API, ML engine, and backend `unittest` suite (**zero external `pip` packages required**) | `python3 --version` |
| **Free Ports** | `8001` (Backend API), `3000` (Frontend) | Default ports for decoupled backend (`8001`) and frontend (`3000`) or `5173` in split CORS mode | `lsof -i :3000 -i :8001` |
| **Disk & Memory** | `>= 512 MB` RAM, `>= 300 MB` free disk | Stores `node_modules`, Vite build artifacts, and WAL SQLite data/backups | - |
| **Docker** *(optional)* | Docker Engine `24+` + Compose v2 | Only required if running isolated production containers (`docker compose up`) | `docker compose version` |

### 2. Configure Environment & Dependencies

```bash
cp .env.example .env
npm install
```

In development (`AMR_ENV="development"`), the backend automatically initializes the SQLite schema, seeds Kenyan reference catalogs, and populates realistic synthetic demonstration isolates (`AMR_SEED_DEMO_DATA` defaults to `true` in dev and `false` in production). **No hardcoded user accounts or passwords are ever seeded.**

### 3. Launch Locally (Choose Your Mode)

#### Option A: Decoupled Backend + Frontend (Recommended for Microservice / Local Separation)

Run the Python API backend and the React Vite frontend as two completely independent processes connected strictly via REST APIs:

```bash
# Terminal 1: Start standalone Python REST API on http://127.0.0.1:8001
npm run dev:backend

# Terminal 2: Start standalone React + Vite frontend on http://localhost:3000 (proxied to :8001)
npm install
npm run dev:frontend
```

Or run them on separate origins without proxying (`VITE_API_BASE_URL=http://127.0.0.1:8001/api`):

```bash
# Terminal 1: AMR_ALLOWED_ORIGINS="http://localhost:5173" npm run dev:backend
# Terminal 2: npm run dev:split
```

#### Option B: Single-Origin Gateway (One-Command Preview / PaaS)

```bash
npm install
npm run dev
```

Express starts on `http://localhost:3000` (or `PORT`) and proxies `/api/*`, `/health`, and `/ready` to Python (`http://127.0.0.1:8001` or `AMR_EXTERNAL_BACKEND_URL`).

### 4. Claim First-Run Administrator Account

On a fresh database:

1. Open `http://localhost:3000/login` (the sign-in page checks `GET /api/auth/bootstrap-status`).
2. Complete the **Initial Administrator Setup** form (providing `bootstrap_token` if `AMR_BOOTSTRAP_TOKEN` is set on the server) with your work email, full name, and a strong password (`>= 12` characters including uppercase, lowercase, numeric, and symbol characters).
3. Once the first administrator exists, `POST /api/auth/bootstrap-admin` permanently locks (`HTTP 403`) to prevent unauthorized account takeover.
4. Provision additional `analyst`, `clinician`, and `viewer` accounts from **Admin -> User Management** (`/admin/users`), which generates single-use CSPRNG temporary passwords requiring an immediate password change at first sign-in.

---

## Production Build & Launch

### Option A: Separate Containers via Docker Compose (Isolated Backend + Frontend)

```bash
export AMR_JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
export AMR_PSEUDONYM_KEY="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
export AMR_ALLOWED_ORIGINS="https://amr.health.go.ke"
docker compose up --build -d
```

This builds `backend/Dockerfile` (`python:3.13-slim`, `amr-nexus-backend` internal-only on `:8001` via `expose`, persistent SQLite volume) and `Dockerfile.frontend` (`amr-nexus-frontend` Nginx static SPA on port `3000` forwarding `/api/`, `/health`, and `/ready` via HTTP). For PostgreSQL 16 migration readiness, add the optional override (port `5432` stays internal):

```bash
export POSTGRES_PASSWORD="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
docker compose -f docker-compose.yml -f docker-compose.postgres.yml up --build -d
```

You can also build and host the frontend separately on any CDN/static host by compiling with `VITE_API_BASE_URL="https://api.amr.health.go.ke/api" npm run build`.

### Option B: Single-Container Node Gateway

```bash
# 1. Build static frontend assets into dist/
npm run build

# 2. Set required production environment variables (example)
export NODE_ENV=production
export AMR_ENV=production
export AMR_JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
export AMR_ALLOWED_ORIGINS="https://amr.health.go.ke"

# Optional: point gateway to an external standalone Python API instead of spawning locally
# export AMR_EXTERNAL_BACKEND_URL="https://api.amr.health.go.ke"

# Optional: non-interactive initial admin bootstrap, bootstrap guard token & SMTP alerts
export AMR_BOOTSTRAP_ADMIN_EMAIL="admin@health.go.ke"
export AMR_BOOTSTRAP_ADMIN_PASSWORD="<strong-12+-char-secret>"
export AMR_BOOTSTRAP_TOKEN="<one-time-setup-token>"
export AMR_SMTP_HOST="smtp.example.org"

# 3. Start production gateway
npm start
```

> **Production Behavior (`AMR_ENV=production`):**
> - Fails fast at startup if `AMR_JWT_SECRET` is missing or shorter than 16 characters.
> - Disables the same-host CORS fallback and honors `X-Forwarded-For` only from `AMR_TRUSTED_PROXIES`.
> - Seeds only Kenyan geographic, pathogen, root-cause, sampling site, notification rule, and GLASS reference catalogs (`AMR_SEED_DEMO_DATA=false` by default).
> - Keeps NCBI shadow mode off by default and strictly non-authoritative (`clinical_ready: false`).

---

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Public frontend/gateway HTTP port |
| `VITE_API_BASE_URL` | `/api` | Frontend build/runtime REST base URL (set to `https://api.example.org/api` for separate-origin CDN hosting) |
| `VITE_BACKEND_URL` | `http://127.0.0.1:8001` | Target API origin used by Vite dev proxy (`npm run dev:frontend`) |
| `AMR_EXTERNAL_BACKEND_URL` | `""` | Remote backend URL when running `server.ts` strictly as a proxy without spawning Python locally |
| `AMR_SPAWN_BACKEND` | `true` | Set to `false` to disable spawning the Python API subprocess inside `server.ts` |
| `NODE_ENV` | `development` | Express static (`production`) vs Vite middleware (`development`) |
| `AMR_ENV` | `development` | Backend runtime profile (`development` or `production`) |
| `AMR_BACKEND_HOST` | `127.0.0.1` | Standalone Python API bind address |
| `AMR_BACKEND_PORT` | `8001` | Standalone Python API port |
| `AMR_DB_PATH` | `backend/data/amr_nexus.db` | SQLite database file path |
| `AMR_BACKUP_DIR` | `backend/data/backups` | Online SQLite backup directory |
| `AMR_DATABASE_URL` | `""` | Optional PostgreSQL 16 connection URL (`postgres://` or `postgresql://`); switches `create_database_manager()` onto `backend/db_postgres.py` (`psycopg` v3) |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` | `amr_nexus` / `amr_app` / `""` | Credentials for optional PostgreSQL 16 override compose profile |
| `AMR_DB_BACKUP_KEEP` | `7` | Number of recent backups retained on disk |
| `AMR_JWT_SECRET` | Ephemeral CSPRNG in dev; required in prod | HMAC-SHA256 signing secret (`>= 16` chars required; `64` hex chars recommended) |
| `AMR_PSEUDONYM_KEY` | Falls back to JWT secret in dev; set dedicated in prod | Dedicated HMAC key generating 128-bit `patient_id_hash` tokens |
| `AMR_TRUSTED_PROXIES` | `""` | Comma-separated proxy IP/CIDR allowlist trusted for `X-Forwarded-For` |
| `AMR_TOKEN_TTL_SECONDS` | `28800` (8 hours) | Access token lifetime in seconds (minimum `300`) |
| `AMR_ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed CORS origins (`*` rejected) |
| `AMR_SEED_DEMO_DATA` | `true` in dev, `false` in prod | Controls seeding of synthetic Kenyan surveillance isolates/alerts |
| `AMR_BOOTSTRAP_ADMIN_EMAIL` | `admin@health.go.ke` | Email for non-interactive initial admin seeding |
| `AMR_BOOTSTRAP_ADMIN_PASSWORD` | `""` | If set on an empty `users` table, creates initial admin at startup |
| `AMR_BOOTSTRAP_TOKEN` | `""` | Optional one-time token required by `POST /api/auth/bootstrap-admin` |
| `AMR_LOGIN_RATE_LIMIT` | `8` | Max failed login attempts per IP+email window before `HTTP 429` |
| `AMR_LOGIN_WINDOW_SECONDS` | `300` | Sliding window duration in seconds for login throttling |
| `AMR_SMTP_HOST` | `""` | Outbound SMTP hostname (`STARTTLS`); retries twice with backoff on transient failure |
| `AMR_SMTP_PORT` | `587` | Outbound SMTP port |
| `AMR_SMTP_USER` / `AMR_SMTP_PASSWORD` | `""` | Optional SMTP credentials |
| `AMR_SMTP_FROM` | `noreply@amrnexus.health.go.ke` | Sender address for outbound alert emails |
| `AMR_SMTP_TLS` | `true` | Enable SMTP `STARTTLS` |
| `AMR_ALERT_WEBHOOK_URL` | `""` | Optional SSRF-guarded HTTPS failover webhook used when SMTP delivery fails |
| `AMR_NCBI_SHADOW_MODE` | `false` | Optional read-only shadow evaluation of `amr-ncbi-xgb-portable-v1` (loads zero-pickle `amr_ncbi_preprocessor.json` by default) |
| `AMR_NCBI_ARTIFACTS_DIR` | `ml/artifacts/ncbi_v1` | Override directory for the 9 SHA-256-verified NCBI shadow-mode artifacts |

---

## Automated Test Suite & Verification Checks

AMR Nexus ships with **zero-external-dependency automated tests** for both tiers:

- **Backend Integration, Security & Migration Suites (41 tests across 7 isolated `unittest` modules):**
  - `backend/tests/test_api_and_clinical.py` (6): `/health`, `/ready`, `/auth/bootstrap-admin` lock, RBAC, CORS, CLSI M100 rules, idempotent `/predict`, antibiograms, guidance, WHONET dry-run, and ML DCA.
  - `backend/tests/test_ncbi_shadow.py` (7): real 9/9 SHA-256 verification, `safe_json_encoder`, disabled default, WISCA safety gates, Colab vocabulary guards, and native `xgb.Booster()`/`DMatrix` probability helper (no `scikit-learn` needed).
  - `backend/tests/test_security_phase1.py` (13): production JWT & `AMR_PSEUDONYM_KEY` fail-fast, `interop_admin` pseudonym gate, 503 fail-closed model guard, handler socket timeouts, extended rate limiting, DPA erasure, pagination bounds & async SMTP, trusted-proxy XFF handling, `must_change_password` enforcement, 128-bit pseudonymization, soft-delete, and append-only audit triggers.
  - `backend/tests/test_security_phase2.py` (3): RFC 6238 TOTP MFA + single-use recovery codes, 2-hour break-glass access + admin review, and webhook SSRF guard.
  - `backend/tests/test_security_phase3.py` (2): zero-pickle `safe_json` 27-column feature encoding and `409 CONFLICT_STALE_RECORD` optimistic concurrency checks.
  - `backend/tests/test_phase4_migration.py` (3): live SQLite vs PostgreSQL schema parity, SQLite-to-PostgreSQL export manifest & escaping, and isolated backup restore drill + trigger survival.
  - `backend/tests/test_postgres_adapter.py` (7): quote-aware `?` to `%s` query translation, `PostgresRow` JSONB/timestamptz normalization, transaction rollback, `PG*` env-safe `pg_dump`, `psycopg_pool` reuse/lifecycle, and `create_database_manager()` factory routing.
  - Note: run each Python test file in its own `python3 -m unittest <file> -v` invocation so `backend.config.SETTINGS` stays isolated per suite.
- **Frontend Unit Tests (`7` tests in `tests/frontend/`):** `clinicalRules.test.ts` (CLSI M100 rules, specimen-agent mismatches, Magiorakos MDR panel classification, decoupled REST endpoint definitions) and `rbacMatrix.test.ts` (8 role-permission rows, nav visibility, and route guard enforcement).

| Script | Mode / Scope | Purpose |
| --- | --- | --- |
| `npm test` | Full Suite | Runs both `test:backend` (`unittest`) and `test:frontend` (`tsx --test`) |
| `npm run test:backend` | Backend API | Executes isolated Python integration & clinical rule tests (`-v`) |
| `npm run test:frontend` | Frontend Logic | Executes TypeScript unit tests via Node test runner + `tsx` |
| `npm run dev:backend` | Decoupled | Starts standalone Python 3.11 REST API on `AMR_BACKEND_HOST:AMR_BACKEND_PORT` (`127.0.0.1:8001`) |
| `npm run dev:frontend` | Decoupled | Starts standalone Vite SPA dev server (`:3000`) proxying `/api`, `/health`, `/ready` to `VITE_BACKEND_URL` |
| `npm run dev:split` | Cross-Origin | Starts Vite SPA (`:5173`) talking directly to `http://127.0.0.1:8001/api` via CORS (`VITE_API_BASE_URL`) |
| `npm run dev` | Gateway | Starts Express (`server.ts`) on `:3000`, proxying to `AMR_EXTERNAL_BACKEND_URL` or spawning Python locally |
| `npm run build` | Production | Builds static SPA + Workbox PWA service worker into `dist/` |
| `npm run preview:frontend` | Production SPA | Serves `dist/` standalone via Vite preview (`:3000`) with API proxy |
| `npm start` | Gateway Prod | Serves `dist/` + proxies `/api/*` via `server.ts` (`NODE_ENV=production`) |
| `npm run lint` | Verification | Runs strict TypeScript compiler check (`tsc --noEmit`) |

```bash
# Run full backend + frontend automated test suite
npm test

# TypeScript type-checking
npm run lint

# Production bundle + PWA service worker build
npm run build

# Python syntax verification across all backend modules
python3 -m py_compile backend/config.py backend/security.py backend/db.py backend/db_postgres.py backend/main.py \
  backend/ml/xgboost_engine.py backend/ml/predictor.py backend/ml/train_model.py backend/ml/ncbi_shadow.py \
  backend/services/analytics.py backend/services/antibiogram.py backend/services/clsi_rules.py \
  backend/services/clusters.py backend/services/interop.py backend/services/notifications.py \
  backend/services/standards.py backend/services/validation.py
```

### Docker Verification (Windows CMD & Linux/macOS)

The repo includes `.gitattributes` to enforce LF endings for JSON/text and binary handling for `.ubj`/`.joblib` artifacts so Windows clones keep valid SHA-256 checksums. Use `node:22-slim` (glibc) to match the locked `rolldown` binding in `package-lock.json`, and `xgboost-cpu` (native `xgb.Booster()`) so no `scikit-learn` or GPU wheel is needed.

**Windows CMD (`cmd.exe`):**

```cmd
:: 1. Backend tests (41/41) + 9-artifact SHA-256 check
docker run --rm -v "%cd%:/app" -w /app python:3.13-slim sh -c "set -e; for t in backend/tests/test_*.py; do python3 -m unittest $t -v; done; python3 ml/scripts/update_metrics_summary.py"

:: 2. Frontend clean install, unit tests, typecheck & production build
docker run --rm -v "%cd%:/app" -w /app -e NODE_OPTIONS=--max-old-space-size=1536 node:22-slim sh -c "set -e; npm ci; npm run test:frontend; npx tsc --noEmit; npx vite build"

:: 3. Live PostgreSQL 16 + xgboost-cpu (.ubj) smoke test (port 5432 stays internal)
docker run --rm python:3.13-slim python3 -c "import secrets; print('POSTGRES_DB=amr_nexus'); print('POSTGRES_USER=amr_app'); print('POSTGRES_PASSWORD=change_me_strong_pg_password_2026'); print('AMR_JWT_SECRET=' + secrets.token_hex(32)); print('AMR_PSEUDONYM_KEY=' + secrets.token_hex(32))" > .env
docker compose -f docker-compose.yml -f docker-compose.postgres.yml up -d postgres
for /f "delims=" %i in ('docker inspect -f "{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}" amr-nexus-postgres') do set NET=%i
docker run --rm --network %NET% -v "%cd%:/app" -v amr_pip_cache:/root/.cache/pip -w /app -e AMR_DATABASE_URL=postgresql://amr_app:change_me_strong_pg_password_2026@postgres:5432/amr_nexus python:3.13-slim sh -c "pip install -r backend/requirements-postgres.txt xgboost-cpu numpy && python3 backend/scripts/smoke_docker_postgres_xgb.py"
docker compose -f docker-compose.yml -f docker-compose.postgres.yml down -v
```

**Linux / macOS:** Replace `"%cd%:/app"` with `"$PWD:/app"` and `for /f ...` with `NET=$(docker inspect -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' amr-nexus-postgres)`.

---

## Project Structure

```text
.
├── backend/
│   ├── Dockerfile                # Standalone Python 3.13-slim API container (:8001) + INSTALL_POSTGRES build arg
│   ├── config.py                 # Immutable Settings dataclass, prod fail-fast & proxy/env validation
│   ├── db.py                     # Thread-local WAL SQLite manager, migrations, audit triggers & create_database_manager()
│   ├── db_postgres.py            # Optional runtime PostgreSQL 16 adapter (psycopg v3, row normalization & env-safe pg_dump)
│   ├── requirements-postgres.txt # Optional psycopg[binary]>=3.2,<4.0 installed when INSTALL_POSTGRES=true
│   ├── main.py                   # ThreadingHTTPServer API, RBAC, MFA, break-glass, optimistic concurrency & CORS
│   ├── security.py               # scrypt hashing, HS256 JWT, RFC 6238 TOTP, recovery codes & 128-bit pseudonymization
│   ├── migrations/
│   │   └── postgres/
│   │       └── 001_initial_schema.sql # Production PostgreSQL 15+/16+ schema + append-only triggers
│   ├── scripts/
│   │   ├── export_sqlite_to_postgres.py # Read-only SQLite export + JSONB validation + SHA-256 manifest
│   │   └── verify_backup_restore.py     # Isolated backup restore drill + FK/trigger verification
│   ├── ml/
│   │   ├── xgboost_engine.py     # Pure-Python XGBoost, Isolation Forest OOD, Ridge regression & TreeSHAP
│   │   ├── train_model.py        # Grouped-temporal pipeline, 6x WISCA, IPW, EB facility cal & Conformal
│   │   ├── predictor.py          # XGBoost/WISCA inference, Conformal sets, syndrome thresholds & fallback
│   │   ├── model_artifact.json   # Active champion v4.1 XGBoost + WISCA + Conformal + IF artifact
│   │   ├── ncbi_shadow.py        # Optional SHA-256-verified NCBI shadow wrapper (supports safe_json)
│   │   └── registry.json         # Model lineage registry
│   ├── services/
│   │   ├── analytics.py          # County/pathogen hydration, Multivariate Ridge EWS & WISCA guidance
│   │   ├── antibiogram.py        # CLSI M39 deduplication, stockout flags & WHO AWaRe scorecard
│   │   ├── clsi_rules.py         # CLSI M100 Ed36 / EUCAST v16.1 / VET01 breakpoints & expert rules
│   │   ├── clusters.py           # 14-day spatiotemporal ward cluster detection & IPC dossiers
│   │   ├── interop.py            # WHONET CSV/TSV, HL7 FHIR R4 (strict validation + dry-run), KHIS/DHIS2 adapters
│   │   ├── notifications.py      # SMTP STARTTLS with retry + SSRF-guarded webhook failover
│   │   ├── standards.py          # Standards registry, Magiorakos/BPPL classifier & biostatistics
│   │   └── validation.py         # Typed JSON payload validators & InputValidationError
│   └── tests/
│       ├── test_api_and_clinical.py  # Isolated backend integration, RBAC, CORS & clinical tests
│       ├── test_ncbi_shadow.py       # NCBI shadow-mode schema, safety-gate & SHA-256 tests
│       ├── test_security_phase1.py   # Phase 1 hardening tests
│       ├── test_security_phase2.py   # Phase 2 MFA, break-glass & SSRF guard tests
│       ├── test_security_phase3.py   # Phase 3 safe_json encoder & optimistic concurrency tests
│       ├── test_phase4_migration.py  # Phase 4 Postgres parity, export & restore drill tests
│       └── test_postgres_adapter.py  # Runtime PostgreSQL adapter & factory routing tests
├── ml/
│   ├── artifacts/ncbi_v1/        # Verified NCBI model card, LATEST_METRICS.md & 9 SHA-256 verified artifacts (incl. safe JSON)
│   └── scripts/
│       ├── export_safe_preprocessor.py # Converts joblib preprocessor into zero-pickle JSON
│       └── update_metrics_summary.py   # Verifies checksums and regenerates LATEST_METRICS.md
├── docs/
│   ├── ARCHITECTURE.md           # Decoupled runtime, persistence, clinical standards & ML architecture
│   ├── API_REFERENCE.md          # Complete REST API, CORS, MFA, break-glass & RBAC catalog
│   ├── DEPLOYMENT_AND_SECURITY.md# Multi-service deployment, Postgres migration, backups & security runbook
│   ├── CLINICAL_CONTINUITY_AND_COMPLIANCE.md # Downtime SOP, retention matrix, 72h ODPC playbook & DPA tracker
│   ├── PILOT_VALIDATION_AND_RECALIBRATION.md # Local Kenyan hospital validation gates & stop-rules
│   ├── EXECUTIVE_ML_AND_BACKEND_BRIEF.md     # Executive technical brief (ML baseline & backend architecture)
│   ├── ASSUMED_API_CONTRACT.md   # Public unauthenticated routes & bootstrap handshake contract
│   └── IMAGE_CREDITS.md          # Self-hosted media & GeoJSON provenance guide
├── public/
│   ├── assets/kenya_counties.geojson # Bundled 47-county Kenya choropleth boundary (geoBoundaries CC BY 4.0)
│   └── images/                   # Self-hosted WebP/JPEG responsive photography
├── src/
│   ├── api/                      # Typed API client (VITE_API_BASE_URL) & endpoint registry
│   ├── components/               # AppShell (with RouteErrorBoundary), auth guards, charts, NLM-style Leaflet maps
│   ├── config/                   # Role metadata (roles.ts) & RBAC navigation (navigation.ts)
│   ├── contexts/                 # AuthContext, in-memory JWT & 15-min idle screen lock
│   ├── design-system/            # ThemeProvider, tokens & UI primitives
│   ├── lib/                      # AES-GCM-256 encrypted offline queue, CLSI preview, PDF export, stats helpers
│   └── pages/                    # Public warm-editorial (/welcome, /login, /privacy) & protected modules
├── tests/
│   └── frontend/
│       ├── clinicalRules.test.ts # Client CLSI M100, Magiorakos MDR & endpoint contract tests
│       └── rbacMatrix.test.ts    # Role-permission matrix, navigation & route guard tests
├── Dockerfile.frontend           # Multi-stage Vite build -> Nginx static SPA + API proxy container
├── nginx.frontend.conf           # Standalone Nginx SPA & /api reverse-proxy server block
├── docker-compose.yml            # Internal-only backend (:8001) + frontend (:3000) service composition
├── docker-compose.postgres.yml   # Optional PostgreSQL 16 production override (:5432 internal-only)
├── server.ts                     # Optional Express gateway, static/Vite mount & external proxy
├── serverFallback.ts             # Built-in Node.js JSON-store fallback runtime
├── vite.config.ts                # Vite 8 + Tailwind v4 + VitePWA + standalone dev API proxy
├── .env.example                  # Frontend, backend & PostgreSQL configuration template
└── package.json                  # Decoupled & gateway scripts & dependencies
```

---

## Further Documentation

- [**System & ML Architecture (`docs/ARCHITECTURE.md`)**](docs/ARCHITECTURE.md)
- [**REST API, CORS & RBAC Reference (`docs/API_REFERENCE.md`)**](docs/API_REFERENCE.md)
- [**Production Deployment, Backups & Security (`docs/DEPLOYMENT_AND_SECURITY.md`)**](docs/DEPLOYMENT_AND_SECURITY.md)
- [**Clinical Continuity, Retention & Compliance Runbook (`docs/CLINICAL_CONTINUITY_AND_COMPLIANCE.md`)**](docs/CLINICAL_CONTINUITY_AND_COMPLIANCE.md)
- [**Kenyan Hospital Pilot Validation & Recalibration Protocol (`docs/PILOT_VALIDATION_AND_RECALIBRATION.md`)**](docs/PILOT_VALIDATION_AND_RECALIBRATION.md)
- [**Shadow Pilot Outreach & Readiness Checklist (`docs/OUTREACH_AND_PILOT_CHECKLIST.md`)**](docs/OUTREACH_AND_PILOT_CHECKLIST.md)
- [**Public Unauthenticated Contract (`docs/ASSUMED_API_CONTRACT.md`)**](docs/ASSUMED_API_CONTRACT.md)
- [**Executive Technical Brief: ML & Backend (`docs/EXECUTIVE_ML_AND_BACKEND_BRIEF.md`)**](docs/EXECUTIVE_ML_AND_BACKEND_BRIEF.md)
- [**NCBI Portable ML Baseline Report (`docs/reports/ML_BASELINE_REPORT_NCBI_V1.md`)**](docs/reports/ML_BASELINE_REPORT_NCBI_V1.md)
- [**Image Credits & Asset Guide (`docs/IMAGE_CREDITS.md`)**](docs/IMAGE_CREDITS.md)

---

**AMR Nexus.** Built for self-hosted One Health antimicrobial resistance surveillance and clinical decision support.
