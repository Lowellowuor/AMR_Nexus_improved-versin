# AMR Nexus — System, Database & ML Architecture

This document covers the internal engineering architecture of AMR Nexus across the React frontend, Express reverse-proxy gateway, Python 3.11 API server, WAL-mode SQLite persistence layer, and explainable Machine Learning pipeline.

---

## 1. Runtime Topology & Process Supervision

In both development and production, **`server.ts`** acts as the single externally exposed HTTP entrypoint (`PORT=3000` by default):

1. **Process Boot (`bootstrap()`):**
   - Spawns `python3 -m backend.main` in the workspace root with `PYTHONUNBUFFERED=1`.
   - Polls `GET http://${AMR_BACKEND_HOST}:${AMR_BACKEND_PORT}/health` (default `127.0.0.1:8001`) up to 15 seconds until `{ status: "ok", service: "amr-nexus-python-api" }` is verified.
   - Registers `SIGINT` / `SIGTERM` handlers so shutting down Express propagates `SIGTERM` to Python, triggering a daemon-threaded `server.shutdown()`, WAL checkpoint (`PRAGMA wal_checkpoint(TRUNCATE)`), and clean connection teardown.
2. **Routing & Proxy Layer (`proxyToPython()`):**
   - Forwards `/health`, `/ready`, and `/api/*` verbatim to the Python API with `X-Forwarded-For` preserved and a 2 MiB body cap.
   - Strips hop-by-hop headers (`host`, `connection`, `content-length`, `transfer-encoding`, `content-encoding`).
   - Serves Vite dev middleware when `NODE_ENV !== 'production'`, or pre-built static files from `dist/` with SPA HTML fallback when `NODE_ENV === 'production'`.
3. **HTTP/1.1 Keep-Alive Integrity (`backend/main.py`):**
   - `ThreadingHTTPServer` handles concurrent requests from Node's `fetch` (`undici`) pool.
   - Every response path calls `_consume_body()` before writing headers/body so unconsumed request payloads on early `401`, `403`, `422`, or `429` rejections never corrupt keep-alive framing.

---

## 2. Persistence Layer (`backend/db.py`)

### Thread-Safe WAL SQLite Manager (`DatabaseManager`)

- **Thread-Local Connections:** Each worker thread maintains an isolated `sqlite3.Connection` with `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = NORMAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000`.
- **Serialized Immediate Writes:** All mutations enter `with db_manager.transaction() as tx:`, guarded by a re-entrant `threading.RLock()` and explicit `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`, eliminating `SQLITE_BUSY` write-upgrade deadlocks under concurrent HTTP requests.
- **Versioned Migrations (`schema_migrations`):**
  - `001_initial_schema`: 16 relational tables (`users`, `predictions`, `cases`, `case_notes`, `case_events`, `lab_queue`, `alerts`, `actions`, `county_metrics`, `pathogen_profiles`, `root_cause_drivers`, `driver_annotations`, `sampling_sites`, `glass_mappings`, `audit_events`, `notification_preferences`, `notification_log`).
  - `002_performance_indexes`: Composite indexes on `predictions(county, created_at DESC)`, `predictions(patient_id_hash)`, `predictions(case_id)`, `predictions(lab_status)`, `alerts(status, county, created_at DESC)`, `lab_queue(status, county, submitted_at DESC)`, `audit_events(timestamp DESC)`, and `audit_events(actor_email, timestamp DESC)`.
- **Dynamic Aggregate Synchronization:** Every new prediction (`POST /api/predict` or `POST /api/predictions/bulk`) and laboratory outcome confirmation updates `county_metrics` (`isolates_n`, `mdr_count`, `hotspot_class`, `sector_split_json`, `top_pathogens_json`, `monthly_rates_json`) and `pathogen_profiles` atomically inside the same `BEGIN IMMEDIATE` transaction.
- **Online SQLite Backups:** `DatabaseManager.create_backup()` uses Python's `sqlite3.Connection.backup()` API under the write lock to capture consistent point-in-time `.db` snapshots in `SETTINGS.backup_dir`, verifies canonical path confinement (`Path.resolve().is_relative_to()`), and prunes older snapshots beyond `AMR_DB_BACKUP_KEEP`.

### Reference Catalogs vs. Demo Seeding

- **`seed_reference_data()` (Always Run Idempotently):** Populates the 12 baseline Kenyan county geospatial coordinate entries (`county_metrics` with `0` isolates in clean production), 6 WHO priority pathogen definitions (`pathogen_profiles`), 5 contributing-factor drivers (`root_cause_drivers`), 10 One Health sampling sites (`sampling_sites`), 6 WHO GLASS ontology mappings (`glass_mappings`), and 4 default role notification routing policies (`notification_preferences`).
- **`seed_demo_surveillance()` (Gated by `SETTINGS.seed_demo_data`):** Populates realistic synthetic isolates, clinical cases, lab queue items, alerts, and action items only when `AMR_SEED_DEMO_DATA` evaluates `true` (default in `development`, `false` in `production`).

---

## 3. Machine Learning & Explainability (`backend/ml/`)

### Model Architecture (`amr-xgb-ke-v2.4`)

Implemented in pure Python (`train_model.py` and `predictor.py`) for zero-dependency deterministic deployment:

- **Model Family:** L2-Regularized Logistic Regression + Gradient-Boosted Interaction Stumps (Calibrated Generalized Additive Model, `GAM-GBDT`), Platt-calibrated (`1.0355 * logit + 0.0257`).
- **Training Cohort:** 2,400 stratified Kenyan One Health isolates (`1,920` train / `480` holdout validation) across Human (`~72%`), Animal (`~18%`), and Environmental (`~10%`) sectors.
- **Feature Vector (23 Binary Indicators + 4 Synergy Stumps):**
  - Phenotypic & susceptibility: `sir_r`, `sir_i`, `mic_high` (`>= 16 mg/L`), `zone_narrow` (`<= 14 mm`)
  - Resistance mechanisms: `esbl_pos`, `carb_pos`
  - Clinical exposure & setting: `prior_abx_yes`, `prior_abx_long` (`>= 5 days`), `hosp_origin`, `recent_hosp_12m`, `ward_icu`, `specimen_blood`, `specimen_wound`
  - WHO priority pathogen indicators: `pathogen_kpn`, `pathogen_aba`, `pathogen_pae`, `pathogen_sau`
  - Sector & panel context: `sector_human`, `sector_animal`, `class_carbapenem`, `class_ceph3`, `class_quinolone`, `high_burden_county`
  - **Boosted Interaction Stumps:** `esbl_pos & prior_abx_yes`, `ward_icu & specimen_blood`, `pathogen_kpn & class_ceph3`, `pathogen_aba & hosp_origin`.
- **Holdout Validation Metrics (`n = 480`):**
  - **AUROC:** `0.805`
  - **Accuracy:** `73.5%`
  - **Sensitivity / Specificity:** `77.2%` / `69.1%`
  - **PPV / NPV:** `75.2%` / `71.4%`
  - **Brier Score:** `0.179`

### Exact Additive Explanations, Confidence Tiers & Drift

- **Centered Shapley-Style Attributions:** Computes $\phi_i = w_i (x_i - \mu_i) \cdot s$ in log-odds space scaled to probability impact (`scale = clamp(p(1-p) + 0.12, 0.16, 0.28)`), returning the top 5 directional risk contributors alongside human-readable clinical summaries.
- **Confidence Tiers:** `Borderline` (`0.35 <= p <= 0.65`), `High` (`p >= 0.78` or `p <= 0.22`), `Moderate` (intermediate bands).
- **Rule-Based Fallback:** If `simulate_fallback=true` or artifact loading fails, `_rule_based_fallback()` computes deterministic clinical risk scores and flags `fallback_used: true`.
- **5-Dimension Population Stability Index (`compute_psi_drift`):** Continuously monitors live prediction drift against training baselines across Pathogen mix, Antibiotic panel, Sector balance, Prior antibiotic missingness, and County reporting volume (Warning `>= 0.15`, Critical `>= 0.25`).

---

## 4. Frontend Architecture (`src/`)

- **UI Stack:** React 19, TypeScript, React Router v7, TanStack Query v5, Tailwind CSS v4, Recharts, Leaflet (county & sampling-site geospatial maps), Lucide Icons, and `jspdf` / `html2canvas` for client-side PDF surveillance reports.
- **Design System (`src/design-system/`):** CSS-variable token architecture supporting dark (default) and light themes with `--accent-teal` (`#0d9488`), tabular numerals (`tabular-nums`), and accessible focus states.
- **In-Memory Session Security (`src/contexts/AuthContext.tsx` & `src/api/client.ts`):** Access tokens are retained in memory (not `localStorage`), automatically cleared on `401` responses, and gated through `ProtectedRoute` for both role enforcement and mandatory `must_change_password` redirects (`/force-change-password`).
- **Route Splitting:** Every page component in `src/App.tsx` is lazy-loaded via `React.lazy` and `Suspense` so `/welcome` and `/login` remain fast on low-bandwidth mobile networks.
