# AMR Nexus

**Kenya National Antimicrobial Resistance (AMR) Surveillance & Clinical Decision-Support Platform**

> **Clinical Safety Notice:** Decision support only. Not a diagnosis. Confirm with laboratory culture and susceptibility results before changing treatment.

AMR Nexus unifies isolate records, microbiology laboratory confirmation queues, One Health surveillance (Human, Animal, and Environment), explainable Multidrug Resistance (MDR) risk stratification, Early Warning System (EWS) forecasting, and WHO GLASS-aligned reporting across Kenya's 47 counties and 290+ sub-counties.

---

## Key Capabilities

- **One Health Surveillance (47 Counties & 290+ Sub-Counties):** Unified visibility across Human clinical facilities, Animal/veterinary sites, and Environmental sampling points (rivers, boreholes, wastewater), with county hotspot classification and antimicrobial use (AMU) correlation.
- **Explainable MDR Risk Stratification (`amr-xgb-ke-v2.4`):** Trained Hybrid L2-Regularized Logistic + Gradient-Boosted Interaction Stump model with Platt calibration, exact centered additive SHAP-style feature attributions, confidence tiers (`High`, `Moderate`, `Borderline`), anomaly flagging, and a deterministic rule-based fallback.
- **Closed-Loop Laboratory Confirmation:** Clinician submissions flow into SLA-tracked Lab Confirmation Queues (`acknowledge`, `assign`, `escalate`, `complete`, `reject`, `bulk-confirm`) and linked Case Management timelines, feeding model calibration and drift checks.
- **Early Warning & Operational Routing:** Epidemiological 4-week EWS projections, severity-ranked alerts, county action playbooks, and role-based notification routing (In-App + live SMTP `STARTTLS`).
- **WHO GLASS & Kenya Data Protection Act 2019 Alignment:** Pseudonymized patient identifiers (`patient_id_hash`), configurable local-to-GLASS ontology mappings, full privileged-action audit logs, and self-service user data export/deletion workflows.
- **Public Ministry Landing Portal (`/welcome`):** Standalone, self-hosted, WCAG AA-compliant landing experience in dark and light themes with responsive WebP/JPEG assets and zero third-party trackers.

---

## Architecture Overview

AMR Nexus runs as a single-origin Node.js/Express gateway fronting a standalone, standard-library Python 3.11 surveillance & ML API backed by WAL-mode SQLite.

```text
+-------------------------------------------------------------------+
|  Browser (React 19 + TypeScript + Vite 8 + Tailwind CSS v4)       |
|  - Public: /welcome, /login, /privacy                             |
|  - Protected SPA: TanStack Query + RBAC Route Guards              |
+---------------------------------+---------------------------------+
                                  | Same-origin HTTP (:3000)
+---------------------------------v---------------------------------+
|  Node.js / Express Gateway (server.ts)                            |
|  - Serves Vite middleware (dev) or static dist/ (prod)            |
|  - Proxies /health, /ready, and /api/* -> Python API              |
|  - Manages Python child process lifecycle & graceful SIGTERM      |
+---------------------------------+---------------------------------+
                                  | Localhost HTTP (:8001)
+---------------------------------v---------------------------------+
|  Python 3.11 HTTP API (backend/main.py)                           |
|  - ThreadingHTTPServer + security headers + request IDs           |
|  - scrypt + HS256 JWT auth + sliding-window login rate limiter    |
|  - Typed payload validation + JSON structured logging             |
+----------------+--------------------------------+-----------------+
                 |                                |
+----------------v----------------+  +------------v-----------------+
|  SQLite WAL Engine (backend/db) |  |  ML Engine (backend/ml)      |
|  - Thread-local connections     |  |  - GAM-GBDT artifact v2.4    |
|  - BEGIN IMMEDIATE transactions |  |  - Centered SHAP explainer   |
|  - Versioned schema_migrations  |  |  - 5-dimension PSI drift     |
|  - Online sqlite3.Connection    |  |  - Rule-based fallback       |
|    backups & retention pruning  |  +------------------------------+
+---------------------------------+
```

---

## Role-Based Access Control (RBAC)

Access is enforced both in the UI router and authoritatively on every backend endpoint:

| Role | Scope | Permitted Modules & Operations | Restricted From |
| --- | --- | --- | --- |
| **`admin`** | National (47 counties) | Unrestricted access across Surveillance, Clinical, Operations, Governance, User Provisioning/Resets, Audit Logs, Online Backups, GLASS Mappings, and Notification Routing | None |
| **`analyst`** | National or assigned county | All Surveillance modules, EWS Forecast, AMU, Data Quality audits, Bulk Import, Cases, Lab Queue, Predict MDR, Alerts, Actions, and CSV/PDF/GLASS reports | User Management, Audit Log, GLASS Mapping, Notification Routing, DB Backups |
| **`clinician`** | Assigned county / facility | Predict MDR, Prediction History, Clinical Guidance, Cases, Lab Queue confirmation, Bulk Import, Alerts, Action Tracker, and county Surveillance views | Data Quality audits, Notification Routing, all `/admin/*` endpoints |
| **`viewer`** | National read-only observer | All 10 Surveillance views, Prediction History, Alerts, Reports & GLASS exports, Model Card, Modelling Approach, and personal Settings | Any write/clinical workflow (`Predict`, `Cases`, `Lab Queue`, `Bulk Import`, `Actions`), `Data Quality`, and all `/admin/*` endpoints |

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
2. Complete the **Initial Administrator Setup** form with your work email, full name, and a strong password (`>= 12` characters including uppercase, lowercase, numeric, and symbol characters).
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

# Optional: non-interactive initial admin bootstrap & SMTP alerts
export AMR_BOOTSTRAP_ADMIN_EMAIL="admin@health.go.ke"
export AMR_BOOTSTRAP_ADMIN_PASSWORD="<strong-12+-char-secret>"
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

# Production bundle build
npm run build

# Python syntax verification
python3 -m py_compile backend/config.py backend/security.py backend/db.py backend/main.py \
  backend/ml/predictor.py backend/ml/train_model.py \
  backend/services/analytics.py backend/services/notifications.py backend/services/validation.py
```

---

## Project Structure

```text
.
├── backend/
│   ├── config.py                 # Immutable Settings dataclass & env validation
│   ├── db.py                     # Thread-local WAL SQLite manager, migrations, backups, seeding
│   ├── main.py                   # ThreadingHTTPServer API, RBAC, security headers, routing
│   ├── security.py               # scrypt hashing, password policy, HS256 JWT, rate limiter
│   ├── ml/
│   │   ├── train_model.py        # L2-Logistic + Interaction Stump training & Platt calibration
│   │   ├── predictor.py          # Inference, exact SHAP attributions, PSI drift, fallback
│   │   ├── model_artifact.json   # Trained v2.4 weights, metrics, calibration & PSI baselines
│   │   └── registry.json         # Model lineage registry
│   └── services/
│       ├── analytics.py          # County/pathogen hydration, Wilson CI, EWS, clinical guidance
│       ├── notifications.py      # SMTP STARTTLS + SQLite notification gateway
│       └── validation.py         # Typed JSON payload validators & InputValidationError
├── docs/
│   ├── ARCHITECTURE.md           # Deep-dive system, database & ML design
│   ├── API_REFERENCE.md          # Complete REST API & RBAC endpoint catalog
│   ├── DEPLOYMENT_AND_SECURITY.md# Production checklist, backups, probes & DPA 2019 controls
│   ├── ASSUMED_API_CONTRACT.md   # Public /welcome health probe contract
│   └── IMAGE_CREDITS.md          # Self-hosted media provenance & replacement guide
├── public/images/                # Self-hosted WebP/JPEG responsive photography
├── src/
│   ├── api/                      # Typed API client & endpoint registry
│   ├── components/               # AppShell, route guards, charts, maps & shared primitives
│   ├── config/                   # Role metadata (roles.ts) & RBAC navigation (navigation.ts)
│   ├── contexts/                 # AuthContext & in-memory JWT session state
│   ├── design-system/            # ThemeProvider, tokens & UI primitives
│   └── pages/                    # Public (/welcome, /login, /privacy) & authenticated modules
├── server.ts                     # Express gateway & Python process supervisor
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
