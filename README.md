# AMR Nexus

**Kenya National Antimicrobial Resistance (AMR) Surveillance & Clinical Decision-Support Platform**

> **Clinical Safety Notice:** Decision support only. Not a diagnosis. Confirm with laboratory culture and antimicrobial susceptibility testing (AST) results before changing treatment.

AMR Nexus unifies isolate records, automated CLSI/EUCAST breakpoint validation, SLA-tracked microbiology confirmation queues, One Health surveillance (Human, Animal, and Environment), leak-free pre-AST Multidrug Resistance (MDR) risk stratification, spatiotemporal ward outbreak detection, Early Warning System (EWS) forecasting, and WHONET / HL7 FHIR R4 / Kenya KHIS (DHIS2) / WHO GLASS interoperability across Kenya's 47 counties.

---

## Key Capabilities

- **Standards-Compliant Clinical Microbiology (`CLSI M100 36th Ed. 2026` & `EUCAST v16.1 2026`):** Automatic `S / I / R` interpretation from raw MIC (`mg/L`) or Kirby-Bauer disk-diffusion zone diameters (`mm`), `CLSI VET01 / EUCAST ECOFF` differentiation for Animal/Environment isolates, structured multi-drug AST panel verification inside the SLA-tracked **Lab Queue** (with CLSI hold overrides), and WHONET-style intrinsic-resistance & impossible-phenotype alerts.
- **Antibiogram-Grounded & PK/PD-Aware Clinical Guidance (`/guidance`):** Deterministic treatment recommendations grounded in live county CLSI M39 `%S` susceptibility (`local_pct_s`, `local_n`), county reagent stockout warnings, and explicit patient contraindication filtering (renal impairment, pregnancy/lactation, penicillin anaphylaxis, fluoroquinolone intolerance).
- **Deterministic Phenotyping vs. Leak-Free Empiric ML (`amr-empiric-ke-v3.0`):**
  - **Deterministic AST Classifier:** Separates laboratory-observed resistance tiers per **Magiorakos et al. (2012)** (`Susceptible`, `Non-MDR Resistant`, `MDR`, `XDR`, `PDR`) and **WHO BPPL 2024** priority phenotypes (`CRAB`, `CRE`, `3GC-R`, `CRPA` [reclassified to High], `MRSA`, `FQ-R_SAL`, `VRSA`).
  - **Pre-AST Empiric Risk Engine (`TRIPOD+AI`):** Calibrated L2-Logistic + Gradient-Boosted Interaction Stump model trained strictly on **18 pre-AST clinical & epidemiological features** + **4 interaction stumps** (zero S/I/R, MIC, or zone leakage), providing centered additive SHAP-style attributions, Decision-Curve Analysis (DCA) clinical net benefit, live confirmed ML-vs-Lab discrepancy audits, and rule-based fallback.
  - **Champion vs. Challenger Retraining:** Tracks retraining cohort readiness (`50+` confirmed outcomes) and retrains challenger artifacts using confirmed Kenyan laboratory outcomes (`confirmed_mdr IS NOT NULL`) with automated calibration-slope, AUROC, and Brier promotion gates (`/model-card`).
- **CLSI M39 Antibiograms & WHO AWaRe 2025 Scorecards:** Automated 365-day first-isolate-per-patient deduplication (`patient_id_hash + pathogen`), human diagnostic eligibility filtering, selective cascade tiering (`Access` / `Watch` / `Reserve`), intrinsic resistance `R*` markers, prior-period `delta_pct_s` shifts, county reagent stockout flags, `< 30 isolates` statistical caution flags, and dual **WHO AWaRe 2025** tracking (hospital pharmacy DDD/1,000 vs. isolate AST proxy) against the UNGA 2024 **>= 70% Access** benchmark.
- **Hospital-Acquired Ward Cluster Detection & IPC Bundles:** Rolling 14-day spatiotemporal rules detect nosocomial transmission clusters (`>= 2` isolates sharing facility, ward, pathogen, and resistance mechanism, or immediate single-case escalation for `VISA/VRSA`), auto-opening `CASE-IPC-*` outbreak dossiers with ward patient/isolate swimlanes, interactive 5-item **WHO IPC Containment Bundles**, explicit isolate case splitting, and one-click County Action Playbooks.
- **Lab Readiness & Interoperability:** Monthly facility **Lab Readiness & Disk Stockout Check-Ins** (including 6-month readiness history and CLSI failure tracking) separate true `0%` resistance from diagnostic blind spots, alongside extended CSV bulk validation, pre-flight **Dry-Run Preview** (`dry_run: true`) for native **WHONET** CSV/TSV and **HL7 FHIR R4** (`Bundle` / `DiagnosticReport` / `Observation`) ingestion, auto-discovered **Unmapped GLASS Terminology** suggestions, **Kenya KHIS / DHIS2** period/county aggregate push, and persistent **Versioned Report Snapshot Archiving**.
- **Offline-First PWA Field Capture:** Installable Vite PWA (`vite-plugin-pwa`) with IndexedDB background queueing, live queue badges in Sampling Sites, `idempotency_key` deduplication, and browser geolocation capture (with ~5.5 km coordinate geomasking) for veterinary and environmental field teams.
- **One Health, EWS & Epidemiological Rigor:** Wilson 95% intervals, Newcombe-Wilson difference CIs, Empirical-Bayes shrinkage, Benjamini-Hochberg FDR, Levin Population Attributable Fraction (`PAF %`), Spearman rank correlation (`rho` + Fisher CI), Mantel-Haenszel adjusted OR, Tricycle *E. coli* drug-class overlap, and 90-day (3-month) EWS exceedance forecasting.
- **Kenya Digital Health Act 2023 & Kenya DPA 2019 Alignment:** Pseudonymized `patient_id_hash`, PII detection warnings, small-cell (`< 5`) suppression for aggregate `viewer` roles, immutable `audit_events`, and self-service data export/deletion workflows.

---

## Architecture Overview

AMR Nexus runs as a single-origin Node.js/Express gateway fronting a standard-library Python 3.11 surveillance & ML API backed by WAL-mode SQLite, with an automatic Node.js persistent fallback runtime if Python is unavailable.

```text
+-------------------------------------------------------------------+
|  Browser (React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + PWA) |
|  - Public: /welcome, /login, /privacy                             |
|  - Protected SPA: TanStack Query + RBAC Guards + RouteErrorBoundary
|  - Offline-First: IndexedDB Isolate Queue + Auto Sync             |
+---------------------------------+---------------------------------+
                                  | Same-origin HTTP (:3000)
+---------------------------------v---------------------------------+
|  Node.js / Express Gateway (server.ts)                            |
|  - Serves Vite middleware (dev) or static dist/ & public/ (prod)  |
|  - Proxies /health, /ready, and /api/* -> Python API              |
|  - Resilient fallback to serverFallback.ts if Python unavailable  |
+---------------------------------+---------------------------------+
                                  | Localhost HTTP (:8001)
+---------------------------------v---------------------------------+
|  Python 3.11 HTTP API (backend/main.py)                           |
|  - ThreadingHTTPServer + security headers + request IDs           |
|  - scrypt + HS256 JWT auth + sliding-window login rate limiter    |
|  - Clinical, statistical & interop engines (backend/services/*)   |
+----------------+--------------------------------+-----------------+
                 |                                |
+----------------v----------------+  +------------v-----------------+
|  SQLite WAL Engine (backend/db) |  |  ML Engine (backend/ml)      |
|  - Thread-local connections     |  |  - Leak-free v3.0 pre-AST    |
|  - BEGIN IMMEDIATE transactions |  |  - Champion/Challenger gate  |
|  - 3 versioned migrations       |  |  - Centered SHAP & DCA utility|
|  - 20 relational tables         |  |  - Discrepancy & 5-dim PSI    |
|  - Online sqlite3 backups       |  |  - Rule-based fallback        |
+---------------------------------+  +------------------------------+
```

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

## Quick Start (Local Development)

### Prerequisites

- **Node.js** `>= 20` (tested on `v22.x`) and `npm`
- **Python** `>= 3.11` (uses Python standard library only; no external `pip` packages required)

### 1. Configure Environment

```bash
cp .env.example .env
```

In development (`AMR_ENV="development"`), the backend automatically seeds the Kenyan surveillance reference catalog and realistic demonstration records (`AMR_SEED_DEMO_DATA` defaults to `true` in dev and `false` in production). **No hardcoded user accounts or passwords are ever seeded.**

### 2. Install & Launch

```bash
npm install
npm run dev
```

Express starts on `http://localhost:3000` (or `PORT`) and spawns the Python API on `http://127.0.0.1:8001`.

### 3. Claim First-Run Administrator Account

On a fresh database:

1. Open `http://localhost:3000/login` (the sign-in page checks `GET /api/auth/bootstrap-status`).
2. Complete the **Initial Administrator Setup** form (providing `bootstrap_token` if `AMR_BOOTSTRAP_TOKEN` is set on the server) with your work email, full name, and a strong password (`>= 12` characters including uppercase, lowercase, numeric, and symbol characters).
3. Once the first administrator exists, `POST /api/auth/bootstrap-admin` permanently locks (`HTTP 403`) to prevent unauthorized account takeover.
4. Provision additional `analyst`, `clinician`, and `viewer` accounts from **Admin -> User Management** (`/admin/users`), which generates single-use CSPRNG temporary passwords requiring an immediate password change at first sign-in.

---

## Production Build & Launch

```bash
# 1. Build static frontend assets into dist/
npm run build

# 2. Set required production environment variables (example)
export NODE_ENV=production
export AMR_ENV=production
export AMR_JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
export AMR_ALLOWED_ORIGINS="https://amr.health.go.ke"

# Optional: non-interactive initial admin bootstrap, bootstrap guard token & SMTP alerts
export AMR_BOOTSTRAP_ADMIN_EMAIL="admin@health.go.ke"
export AMR_BOOTSTRAP_ADMIN_PASSWORD="<strong-12+-char-secret>"
export AMR_BOOTSTRAP_TOKEN="<one-time-setup-token>"
export AMR_SMTP_HOST="smtp.example.org"

# 3. Start production gateway + Python API
npm start
```

> **Production Behavior (`AMR_ENV=production`):**
> - Seeds only Kenyan geographic, pathogen, root-cause, sampling site, notification rule, and GLASS reference catalogs (`AMR_SEED_DEMO_DATA=false` by default).
> - Enforces strict non-wildcard CORS (`AMR_ALLOWED_ORIGINS` + `APP_URL`).
> - Persists durable JWT signing when `AMR_JWT_SECRET` (`>= 16` chars, `32+` bytes recommended) is provided.

---

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Public Express gateway HTTP port |
| `NODE_ENV` | `development` | Express static (`production`) vs Vite middleware (`development`) |
| `AMR_ENV` | `development` | Backend runtime profile (`development` or `production`) |
| `AMR_BACKEND_HOST` | `127.0.0.1` | Internal Python API bind address |
| `AMR_BACKEND_PORT` | `8001` | Internal Python API port |
| `AMR_DB_PATH` | `backend/data/amr_nexus.db` | SQLite database file path |
| `AMR_BACKUP_DIR` | `backend/data/backups` | Online SQLite backup directory |
| `AMR_DB_BACKUP_KEEP` | `7` | Number of recent backups retained on disk |
| `AMR_JWT_SECRET` | Ephemeral CSPRNG in dev | HMAC-SHA256 signing secret (`>= 16` chars required; `64` hex chars recommended) |
| `AMR_TOKEN_TTL_SECONDS` | `28800` (8 hours) | Access token lifetime in seconds (minimum `300`) |
| `AMR_ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed CORS origins (`*` rejected) |
| `AMR_SEED_DEMO_DATA` | `true` in dev, `false` in prod | Controls seeding of synthetic Kenyan surveillance isolates/alerts |
| `AMR_BOOTSTRAP_ADMIN_EMAIL` | `admin@health.go.ke` | Email for non-interactive initial admin seeding |
| `AMR_BOOTSTRAP_ADMIN_PASSWORD` | `""` | If set on an empty `users` table, creates initial admin at startup |
| `AMR_BOOTSTRAP_TOKEN` | `""` | Optional one-time token required by `POST /api/auth/bootstrap-admin` |
| `AMR_LOGIN_RATE_LIMIT` | `8` | Max failed login attempts per IP+email window before `HTTP 429` |
| `AMR_LOGIN_WINDOW_SECONDS` | `300` | Sliding window duration in seconds for login throttling |
| `AMR_SMTP_HOST` | `""` | Outbound SMTP hostname (`STARTTLS`); when unset, email alerts log to `notification_log` |
| `AMR_SMTP_PORT` | `587` | Outbound SMTP port |
| `AMR_SMTP_USER` / `AMR_SMTP_PASSWORD` | `""` | Optional SMTP credentials |
| `AMR_SMTP_FROM` | `noreply@amrnexus.health.go.ke` | Sender address for outbound alert emails |
| `AMR_SMTP_TLS` | `true` | Enable SMTP `STARTTLS` |

---

## Verification & Quality Checks

```bash
# TypeScript type-checking
npm run lint

# Production bundle + PWA service worker build
npm run build

# Python syntax verification across all backend modules
python3 -m py_compile backend/config.py backend/security.py backend/db.py backend/main.py \
  backend/ml/predictor.py backend/ml/train_model.py \
  backend/services/analytics.py backend/services/antibiogram.py backend/services/clsi_rules.py \
  backend/services/clusters.py backend/services/interop.py backend/services/notifications.py \
  backend/services/standards.py backend/services/validation.py
```

---

## Project Structure

```text
.
├── backend/
│   ├── config.py                 # Immutable Settings dataclass & env validation
│   ├── db.py                     # Thread-local WAL SQLite manager, migrations (001-003), backups, seeding
│   ├── main.py                   # ThreadingHTTPServer API, RBAC, security headers, routing
│   ├── security.py               # scrypt hashing, password policy, HS256 JWT, rate limiter
│   ├── ml/
│   │   ├── train_model.py        # Leak-free pre-AST L2-Logistic + Interaction Stumps + Challenger trainer
│   │   ├── predictor.py          # Inference, deterministic AST separation, SHAP, PSI drift, fallback
│   │   ├── model_artifact.json   # Active champion v3.0 pre-AST weights, metrics & baselines
│   │   └── registry.json         # Model lineage registry
│   └── services/
│       ├── analytics.py          # County/pathogen hydration, Wilson CI, 90d EWS, guidance, reports
│       ├── antibiogram.py        # CLSI M39 deduplication, stockout flags & WHO AWaRe scorecard
│       ├── clsi_rules.py         # CLSI M100 Ed36 / EUCAST v16.1 / VET01 breakpoints & expert rules
│       ├── clusters.py           # 14-day spatiotemporal ward cluster detection & IPC dossiers
│       ├── interop.py            # WHONET CSV/TSV, HL7 FHIR R4 (dry-run + GLASS), KHIS/DHIS2 adapters
│       ├── notifications.py      # SMTP STARTTLS + SQLite notification gateway
│       ├── standards.py          # Standards registry, Magiorakos/BPPL classifier & biostatistics
│       └── validation.py         # Typed JSON payload validators & InputValidationError
├── docs/
│   ├── ARCHITECTURE.md           # System, database, clinical standards & ML architecture
│   ├── API_REFERENCE.md          # Complete REST API & RBAC endpoint catalog
│   ├── DEPLOYMENT_AND_SECURITY.md# Production checklist, backups, probes & DPA 2019 controls
│   ├── ASSUMED_API_CONTRACT.md   # Public /welcome health probe contract
│   └── IMAGE_CREDITS.md          # Self-hosted media provenance & replacement guide
├── public/images/                # Self-hosted WebP/JPEG responsive photography
├── src/
│   ├── api/                      # Typed API client & endpoint registry
│   ├── components/               # AppShell (with RouteErrorBoundary), auth guards, charts, maps
│   ├── config/                   # Role metadata (roles.ts) & RBAC navigation (navigation.ts)
│   ├── contexts/                 # AuthContext & in-memory JWT session state
│   ├── design-system/            # ThemeProvider, tokens & UI primitives
│   ├── lib/                      # Offline IndexedDB queue, CLSI preview, PDF export, stats helpers
│   └── pages/                    # Public (/welcome, /login, /privacy) & protected modules
├── server.ts                     # Express gateway, static/Vite mount & Python supervisor
├── serverFallback.ts             # Built-in Node.js JSON-store fallback runtime
├── vite.config.ts                # Vite 8 + Tailwind v4 + VitePWA manifest/service-worker config
├── .env.example                  # Server-side configuration template
└── package.json                  # Scripts & frontend/gateway dependencies
```

---

## Further Documentation

- [**System & ML Architecture (`docs/ARCHITECTURE.md`)**](docs/ARCHITECTURE.md)
- [**REST API & RBAC Reference (`docs/API_REFERENCE.md`)**](docs/API_REFERENCE.md)
- [**Production Deployment, Backups & Security (`docs/DEPLOYMENT_AND_SECURITY.md`)**](docs/DEPLOYMENT_AND_SECURITY.md)
- [**Image Credits & Asset Guide (`docs/IMAGE_CREDITS.md`)**](docs/IMAGE_CREDITS.md)

---

**Republic of Kenya, Ministry of Health.** Built for self-hosted national antimicrobial resistance surveillance and clinical decision support.
