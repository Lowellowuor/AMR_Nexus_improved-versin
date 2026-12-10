# AMR Nexus — System, Database, Clinical Standards & ML Architecture

This document covers the internal engineering architecture of AMR Nexus across the React/PWA frontend, Express reverse-proxy gateway (and Node fallback runtime), Python 3.11 API server, WAL-mode SQLite persistence layer, clinical/biostatistical engines, and explainable Machine Learning pipeline.

---

## 1. Runtime Topology & Decoupled Client-Server Architecture

AMR Nexus enforces a strict API boundary between the React SPA (`src/api/client.ts`) and the Python 3.11 REST API (`backend/main.py`):

- **Decoupled Two-Service Mode (Production & Split Dev):**
  - **Backend API Service (`python3 -m backend.main` / `backend/Dockerfile`):** Runs independently on `0.0.0.0:8001` (or `AMR_BACKEND_HOST:AMR_BACKEND_PORT`), exposing stateless JSON endpoints under `/api/*` (or bare routes), `/health`, and `/ready` with strict CORS allowlisting (`AMR_ALLOWED_ORIGINS`) and exposed `X-Request-Id` / `Retry-After` headers.
  - **Frontend SPA Service (`npm run dev:frontend` / `Dockerfile.frontend` + `nginx.frontend.conf` / CDN):** Runs independently on port `3000` (or `5173`), communicating exclusively via REST using either `VITE_API_BASE_URL` (cross-origin) or reverse proxy rules (`/api`, `/health`, `/ready` in `vite.config.ts` / Nginx).
  - **Orchestrated Composition (`docker-compose.yml`):** Connects the isolated `backend` and `frontend` containers over HTTP only, with SQLite persistence mounted on `amr_sqlite_data`.
- **Single-Gateway Mode (`server.ts`, `PORT=3000`):**

1. **Non-Blocking Port Bind & Process Boot (`bootstrap()`):**
   - Binds `0.0.0.0:${PORT}` immediately so container startup probes succeed. If `AMR_EXTERNAL_BACKEND_URL` is configured (or `AMR_SPAWN_BACKEND=false`), `server.ts` operates purely as a remote API proxy (`backendMode='external'`) without spawning a Python child process. Otherwise it spawns `python3 -m backend.main` in the workspace root with `PYTHONUNBUFFERED=1`.
   - Polls `GET http://${AMR_BACKEND_HOST}:${AMR_BACKEND_PORT}/health` (default `127.0.0.1:8001`) up to 12 seconds until `{ status: "ok", service: "amr-nexus-python-api" }` is verified.
   - **Resilient Node Fallback (`serverFallback.ts`):** When running in local single-process mode, if `python3` is unavailable or exits unexpectedly, `server.ts` transparently routes `/health`, `/ready`, and `/api/*` to `serverFallback.ts` (`amr-nexus-node-api` JSON-persisted runtime) implementing matching API schemas and RBAC rules.
   - Registers `SIGINT` / `SIGTERM` handlers so shutting down Express propagates `SIGTERM` to Python, triggering a daemon-threaded `server.shutdown()`, WAL checkpoint (`PRAGMA wal_checkpoint(TRUNCATE)`), and clean connection teardown.
2. **Routing & Proxy Layer (`handleApiRequest()`):**
   - Forwards `/health`, `/ready`, and `/api/*` verbatim to the Python API with `X-Forwarded-For` preserved and a 2 MiB body cap.
   - Strips hop-by-hop headers (`host`, `connection`, `content-length`, `transfer-encoding`, `content-encoding`).
   - Determines `IS_PROD` using `NODE_ENV === 'production' || AMR_ENV === 'production' || (Boolean(K_SERVICE) && NODE_ENV !== 'development')`. Serves `public/` + Vite middleware in dev, or pre-built static files from `dist/` + `public/` with SPA HTML fallback in production.
3. **HTTP/1.1 Keep-Alive Integrity (`backend/main.py`):**
   - `ThreadingHTTPServer` handles concurrent requests from Node's `fetch` (`undici`) pool.
   - Every response path calls `_consume_body()` before writing headers/body so unconsumed request payloads on early `401`, `403`, `422`, or `429` rejections never corrupt keep-alive framing.

---

## 2. Persistence Layer (`backend/db.py`)

### Thread-Safe WAL SQLite Manager (`DatabaseManager`)

- **Thread-Local Connections:** Each worker thread maintains an isolated `sqlite3.Connection` with `PRAGMA journal_mode = WAL`, `PRAGMA synchronous = NORMAL`, `PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000`.
- **Serialized Immediate Writes:** All mutations enter `with db_manager.transaction() as tx:`, guarded by a re-entrant `threading.RLock()` and explicit `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`, eliminating `SQLITE_BUSY` write-upgrade deadlocks under concurrent HTTP requests.
- **Versioned Migrations (`schema_migrations`):**
  - `001_initial_schema`: 17 relational tables (`users`, `predictions`, `cases`, `case_notes`, `case_events`, `lab_queue`, `alerts`, `actions`, `county_metrics`, `pathogen_profiles`, `root_cause_drivers`, `driver_annotations`, `sampling_sites`, `glass_mappings`, `audit_events`, `notification_preferences`, `notification_log`).
  - `002_performance_indexes`: Composite indexes on `predictions(county, created_at DESC)`, `predictions(patient_id_hash)`, `predictions(case_id)`, `predictions(lab_status)`, `alerts(status, county, created_at DESC)`, `lab_queue(status, county, submitted_at DESC)`, `audit_events(timestamp DESC)`, and `audit_events(actor_email, timestamp DESC)`.
  - `003_standout_amr_features`: Adds `lab_readiness` (monthly facility reagent/disk stockout tracking), `interop_sync_log` (WHONET/FHIR/DHIS2 ingestion and push ledger), and `report_archive` (versioned surveillance snapshot repository), bringing total domain tables to **20** (+ `schema_migrations`), plus additive columns on `predictions` (`ast_flags_json`, `ast_panel_json`, `breakpoint_standard`, `breakpoint_version`, `interpreted_at`, `admission_date`, `isolate_eligibility`, `resistance_profile`, `priority_phenotypes_json`, `idempotency_key` with unique index), `lab_queue.queue_reason`, `cases.ipc_bundle_json`, `actions` (`completed_steps_json`, `blocker_note`, `linked_alert_id`), `closure_reason` on `alerts`, and `terminology_system` / `version` / `approved_at` on `glass_mappings`.
- **Dynamic Aggregate Synchronization:** Every new prediction (`POST /api/predict`, `POST /api/predictions/bulk`, `POST /api/interop/whonet`, `POST /api/interop/fhir`) and laboratory outcome confirmation updates `county_metrics` (`isolates_n`, `mdr_count`, `hotspot_class`, `sector_split_json`, `top_pathogens_json`, `monthly_rates_json`) and `pathogen_profiles` atomically inside the same `BEGIN IMMEDIATE` transaction. Duplicate offline retries are prevented via `idempotency_key`.
- **Online SQLite Backups:** `DatabaseManager.create_backup()` uses Python's `sqlite3.Connection.backup()` API under the write lock to capture consistent point-in-time `.db` snapshots in `SETTINGS.backup_dir`, verifies canonical path confinement (`Path.resolve().is_relative_to()`), and prunes older snapshots beyond `AMR_DB_BACKUP_KEEP`.

### Reference Catalogs vs. Demo Seeding

- **`seed_reference_data()` (Always Run Idempotently):** Populates the 12 baseline Kenyan county geospatial coordinate entries (`county_metrics` with `0` isolates in clean production), 6 WHO priority pathogen definitions (`pathogen_profiles`), 5 contributing-factor drivers (`root_cause_drivers`), 10 One Health sampling sites (`sampling_sites`), 6 WHO GLASS ontology mappings (`glass_mappings`), and 4 default role notification routing policies (`notification_preferences`).
- **`seed_demo_surveillance()` (Gated by `SETTINGS.seed_demo_data`):** Populates realistic synthetic isolates, clinical cases, lab queue items, lab readiness stockout check-ins, alerts, and action items only when `AMR_SEED_DEMO_DATA` evaluates `true` (default in `development`, `false` in `production`).

---

## 3. Clinical Microbiology, Epidemiology & Interop Engines (`backend/services/`)

- **Standards Registry & Biostatistics (`standards.py`):**
  - Publishes active editions (`GET /api/standards`): `CLSI M100 36th Ed. (2026)`, `EUCAST v16.1 (2026)`, `CLSI M39 5th Ed. (2022)`, `WHO AWaRe 2025` (`>= 70%` Access UNGA 2024 2030 target), `WHO BPPL 2024`, `WHO GLASS 2025`, `WHO ESBL E. coli Tricycle Protocol`, `TRIPOD+AI (BMJ 2024) & PROBAST+AI`, and `Kenya Digital Health Act 2023 (2025 Regs) & Kenya DPA 2019`.
  - **Deterministic AST Classification (`classify_resistance_phenotype`):** Separates deterministic Magiorakos et al. (2012) profile tiers (`Susceptible`, `Non-MDR Resistant`, `MDR`, `XDR`, `PDR`) and WHO BPPL 2024 phenotypes (`CRAB`, `CRE`, `3GC-R`, `CRPA` [reclassified to High], `MRSA`, `FQ-R_SAL`, `VRSA`) from ML empiric prediction.
  - **Epidemiological Metrics:** Wilson 95% confidence intervals, Newcombe-Wilson difference CIs + two-proportion z-test p-values, Beta-Binomial Empirical-Bayes shrinkage, Benjamini-Hochberg FDR q-values, Spearman rank correlation (`rho` + Fisher CI), Mantel-Haenszel adjusted OR, ~5.5 km coordinate geomasking (`geomask_coordinates`), and small-cell suppression (`< 5` for `viewer` roles).
- **Automated Breakpoint & Intrinsic Resistance Engine (`clsi_rules.py`):**
  - Evaluates raw `mic_value` (`mg/L`) and Kirby-Bauer `zone_diameter_mm` against `CLSI M100 36th Ed. (2026)` and `EUCAST v16.1 (2026)` for human isolates, and `CLSI VET01 / EUCAST ECOFF` for Animal/Environment isolates (bundle `2026.12.1`).
  - Raises `INTRINSIC_RESISTANCE_CONFLICT`, `RARE_PHENOTYPE_VRSA`, and `BREAKPOINT_INTERPRETATION_MISMATCH` flags and auto-routes flagged records into `lab_queue` (`priority = 'Urgent'`) before entering official indicators.
- **CLSI M39 Antibiograms & AWaRe Scorecards (`antibiogram.py`):**
  - Enforces CLSI M39 5th Ed. first-isolate-per-patient-per-365-days deduplication (`patient_id_hash + pathogen`), human diagnostic eligibility filtering (`isolate_eligibility = 'diagnostic'`), `< 30 isolates` statistical caution indicators, and facility **WHO AWaRe 2025** Watch/Reserve monitoring.
- **Nosocomial Ward Cluster Engine (`clusters.py`):**
  - Scans hospital-origin and critical-care (`ICU`/`NICU`/`HDU`) isolates within a rolling 14-day window sharing `(facility_name, ward_type, pathogen, resistance_mechanism)`, creating linked `CASE-IPC-*` outbreak dossiers and `alert` records (`>= 2` isolates or immediate escalation for `VISA / VRSA Rare Phenotype`).
- **Interoperability Adapters (`interop.py`):**
  - **WHONET Parser (`parse_whonet_text`):** Normalizes comma- or tab-delimited WHONET isolate rows (`PATIENT_ID`, `ORGANISM`, `SPEC_TYPE`, `CRO_ND30`, `MEM_NM`, etc.) via `glass_mappings`, supporting pre-flight `dry_run` CLSI validation and unmapped term discovery (`find_unmapped_terms`).
  - **HL7 FHIR R4 Parser (`parse_fhir_bundle`):** Extracts patient hash, organism, specimen, MIC/zone/SIR observations from FHIR `Bundle`, `DiagnosticReport`, and `Observation` payloads with `dry_run` preview support.
  - **Kenya KHIS / DHIS2 Exporter (`build_dhis2_payload`):** Generates `KE_MOH_AMR_GLASS_MONTHLY` indicator sets (`AMR_ISOLATES_TOTAL`, `AMR_MDR_CONFIRMED_OR_PROB`, `AMR_MDR_RATE_PCT`) mapped to Kenya county org units (`KE_COUNTY_*`), filterable by reporting period and county.

---

## 4. Machine Learning & Explainability (`backend/ml/`)

### Leak-Free Pre-AST Empiric XGBoost Model (`amr-xgb-empiric-ke-v4.0`)

Implemented in pure Python (`xgboost_engine.py`, `train_model.py`, and `predictor.py`) with zero external C/pip dependencies following **TRIPOD+AI (BMJ 2024)** & **PROBAST+AI**:

- **Strict Pre-AST Scope (`model_scope: "empiric_pre_ast"`):** Excludes post-culture susceptibility inputs (`sir_result`, `mic_value`, `zone_diameter_mm`, tested antimicrobial drug) from ML inference to eliminate target leakage during empiric clinical scoring.
- **Model Family & Objective:** Regularized second-order Newton-Raphson **XGBoost (`gbtree`, `binary:logistic`)** ensemble (`55` trees, `max_depth=3`, shrinkage `eta=0.085`, L2 leaf penalty `lambda=2.5`, split penalty `gamma=0.25`, `min_child_weight=4.0`, row `subsample=0.85`, `colsample_bytree=0.80`) with learned missing-value default branch directions (`default_left`) and **5-fold out-of-fold Platt recalibration**. Threshold `0.50`, borderline uncertainty band `[0.35, 0.65]`.
- **Training Cohort:** 2,400 stratified Kenyan One Health isolates (`1,920` train / `480` holdout validation) across Human (`~72.9%`), Animal (`~17.8%`), and Environmental (`~9.3%`) sectors.
- **Feature Vector (25 Pre-AST Predictors — Continuous, Binary & Missingness-Aware):**
  - Continuous missing-aware covariates: `age_years` (`None` routed via learned default split direction), `prior_antibiotic_days`
  - Informative missingness flags: `prior_abx_unknown`, `hosp12_unknown`
  - Clinical exposure & setting: `prior_abx_yes`, `prior_abx_long` (`>= 5d`), `hosp_origin` (`> 48h`), `recent_hosp_12m`, `age_under_5`, `age_65_plus`, `ward_icu`, `specimen_blood`, `specimen_urine`, `specimen_wound`, `specimen_sputum`
  - Prior colonisation & alerts: `prior_esbl_col`, `prior_carb_col`
  - Suspected pathogen & sector context: `pathogen_kpn`, `pathogen_aba`, `pathogen_pae`, `pathogen_sau`, `pathogen_eco`, `sector_human`, `sector_animal`, `high_burden_county`
- **Holdout & Spatial Validation Metrics (`n = 480`):**
  - **AUROC:** `0.802` (95% CI `0.763 – 0.841`) | **PR-AUC (AUPRC):** `0.832`
  - **Leave-Counties-Out Spatial CV AUROC:** `0.817` (held-out Kenyan counties: Nakuru, Uasin Gishu, Kilifi, Garissa)
  - **Accuracy / Sensitivity / Specificity:** `72.5%` / `77.5%` / `66.5%` (**PPV** `73.6%` / **NPV** `71.1%`)
  - **Brier Score:** `0.181` | **Expected Calibration Error (ECE):** `0.0542` | **Calibration Slope / Intercept:** `0.942` / `-0.081` | **Decision-Curve Net Benefit:** `0.2708`

### Closed-Loop Champion vs. Challenger Retraining, TreeSHAP & Drift

- **Exact TreeSHAP Explanations:** Computes path-dependent **TreeSHAP** (`compute_exact_treeshap`) across all boosted decision trees satisfying exact local accuracy ($\sum_j \phi_j(x) + E[f(X)] = f(x)$), returning the top directional risk contributors plus human-readable clinical summaries.
- **Confidence Tiers & Fallback:** `Borderline` (`0.35 <= p <= 0.65`), `High` (`p >= 0.78` or `p <= 0.22`), `Moderate` (intermediate). If `simulate_fallback=true` or artifact loading fails, `_rule_based_fallback()` computes deterministic clinical risk scores and flags `fallback_used: true`.
- **Champion vs. Challenger Gate (`GET /api/ml/challenger`, `POST /api/ml/retrain`, `POST /api/ml/promote`):** Tracks retraining cohort readiness (`GET /api/ml/discrepancies`), retrains a candidate XGBoost challenger artifact (`challenger_artifact.json`) incorporating lab-confirmed Kenyan records (`lab_status = 'confirmed' AND confirmed_mdr IS NOT NULL` at 3x sample weight), computes Decision-Curve Analysis (DCA) net clinical benefit and live sector fairness metrics alongside confirmed ML-vs-Lab discrepancies, checks promotion gates (`0.85 <= calibration_slope <= 1.15`, `delta_auroc >= -0.01`, `delta_brier <= 0.01`), and requires explicit `admin` promotion.
- **5-Dimension Population Stability Index (`compute_psi_drift`):** Continuously monitors live prediction drift against training baselines across Pathogen mix, Antibiotic panel, Sector balance, Prior antibiotic missingness, and County reporting volume (Warning `>= 0.15`, Critical `>= 0.25`).

---

## 5. Frontend & PWA Architecture (`src/`)

- **UI Stack:** React 19, TypeScript, React Router v7, TanStack Query v5, Tailwind CSS v4, Recharts, Leaflet (county & sampling-site geospatial maps), Lucide Icons, and `jspdf` / `html2canvas` for client-side PDF surveillance reports.
- **Strict API Client Boundary (`src/api/client.ts` & `src/api/endpoints.ts`):** All backend communication flows through a single typed REST client reading `VITE_API_BASE_URL` (default `/api` for Vite/Nginx/Express proxy; configurable to any standalone API origin such as `https://api.amr.health.go.ke/api`). The client attaches `Authorization: Bearer` tokens, retries idempotent `GET` requests once on transient network errors, extracts `X-Request-Id` for support diagnostics, and triggers session cleanup on `401`.
- **Offline-First Field Capture (`vite.config.ts` & `src/lib/offlineQueue.ts`):** Service worker caches app shell and reference/analytics responses (`NetworkFirst`), while `PredictPage` queues field isolates into IndexedDB with `idempotency_key` and GPS coordinates when offline and syncs automatically upon reconnection (`useOnlineStatus`).
- **Design System (`src/design-system/`):** CSS-variable token architecture supporting dark (default) and light themes with `--accent-teal` (`#0d9488`), tabular numerals (`tabular-nums`), and accessible focus states.
- **In-Memory Session Security (`src/contexts/AuthContext.tsx`):** Access tokens are retained in memory (not `localStorage` or cookies), automatically cleared on `401` responses, and gated through `ProtectedRoute` for both role enforcement and mandatory `must_change_password` redirects (`/force-change-password`).
- **Route Splitting & Fault Containment:** Every page component in `src/App.tsx` is lazy-loaded via `React.lazy` and `Suspense`, and `AppShell.tsx` wraps `<Outlet />` in a `RouteErrorBoundary` so runtime route errors display a structured recovery state rather than a blank viewport.
