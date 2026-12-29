# AMR Nexus: System, Database, Clinical Standards & ML Architecture

This document covers the internal engineering architecture of AMR Nexus across the React/PWA frontend, Express reverse-proxy gateway (and Node fallback runtime), Python 3.13 API server, WAL-mode SQLite persistence layer (with PostgreSQL 16 migration readiness), clinical/biostatistical engines, and explainable Machine Learning pipeline.

---

## 1. Runtime Topology & Decoupled Client-Server Architecture

AMR Nexus enforces a strict API boundary between the React SPA (`src/api/client.ts`) and the Python REST API (`backend/main.py`):

- **Decoupled Two-Service Mode (Production & Split Dev):**
  - **Backend API Service (`python3 -m backend.main` / `backend/Dockerfile`):** Runs independently (`python:3.13-slim`, internal-only `:8001` via `expose` in Docker Compose), exposing stateless JSON endpoints under `/api/*` (or bare routes), `/health`, and `/ready` with strict CORS allowlisting (`AMR_ALLOWED_ORIGINS`, same-host fallback disabled in production) and exposed `X-Request-Id` / `Retry-After` headers.
  - **Frontend SPA Service (`npm run dev:frontend` / `Dockerfile.frontend` + `nginx.frontend.conf` / CDN):** Runs independently on port `3000` (or `5173`), communicating exclusively via REST using either `VITE_API_BASE_URL` (cross-origin) or reverse proxy rules (`/api`, `/health`, `/ready` in `vite.config.ts` / Nginx).
  - **Orchestrated Composition (`docker-compose.yml` + optional `docker-compose.postgres.yml`):** Connects isolated `backend` and `frontend` containers over HTTP only, with SQLite persistence on `amr_sqlite_data` or optional PostgreSQL 16 on internal-only port `5432`.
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
  - `003_standout_amr_features`: Adds `lab_readiness`, `interop_sync_log`, and `report_archive`, plus additive columns on `predictions`, `lab_queue`, `cases`, `actions`, `alerts`, and `glass_mappings`.
  - **Phase 1-2 Security Schema Enhancements:** Adds soft-delete columns (`deleted_at`, `deleted_by`, `delete_reason`) on `predictions` and `cases`, append-only SQLite triggers (`trg_audit_events_no_update`, `trg_audit_events_no_delete`) on `audit_events`, TOTP MFA columns (`mfa_enabled`, `mfa_secret`, `mfa_recovery_hashes_json`) on `users`, and the `break_glass_sessions` table (**21** domain tables + `schema_migrations`).
  - **Phase 4 PostgreSQL Migration & Runtime Adapter (`backend/db_postgres.py`, `backend/migrations/postgres/001_initial_schema.sql`):** Exact PostgreSQL 15+/16+ mirror verified automatically against live SQLite by `test_phase4_migration.py`, paired with `export_sqlite_to_postgres.py` (SHA-256 reconciliation manifest) and `verify_backup_restore.py` (isolated restore drill). When `AMR_DATABASE_URL` is set to a `postgres://` or `postgresql://` URL, `create_database_manager()` switches transparently onto `PostgresDatabaseManager` (`psycopg` v3), providing quote-aware `?` to `%s` query translation, `BEGIN IMMEDIATE` translation, `PostgresRow` JSONB/timestamptz normalization, and `PG*` env-safe `pg_dump` backups (covered by `test_postgres_adapter.py`).
- **Dynamic Aggregate Synchronization & Optimistic Concurrency:** Every new prediction and laboratory outcome confirmation updates `county_metrics` and `pathogen_profiles` atomically inside `BEGIN IMMEDIATE`. Duplicate offline retries are prevented via `idempotency_key`, and `POST /api/predictions/{id}/outcome` checks optional `expected_lab_status` / `expected_confirmed_at` (`409 CONFLICT_STALE_RECORD`) to prevent late sync overwrites.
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
  - **WHONET Parser (`parse_whonet_text`):** Normalizes comma- or tab-delimited WHONET isolate rows via `glass_mappings`, rejecting records missing required `COUNTY` values instead of falling back to defaults, and supporting pre-flight `dry_run` CLSI validation.
  - **HL7 FHIR R4 Parser (`parse_fhir_bundle`):** Extracts pseudonymized patient hash, organism, specimen, and MIC/zone/SIR observations from FHIR payloads, rejecting missing `subject.reference` or missing county fields instead of inventing placeholder identities.
  - **Kenya KHIS / DHIS2 Exporter (`build_dhis2_payload`):** Generates `KE_MOH_AMR_GLASS_MONTHLY` indicator sets mapped to Kenya county org units (`KE_COUNTY_*`), filterable by reporting period and county.

---

## 4. Machine Learning & Explainability (`backend/ml/`)

### Leak-Free Pre-AST Empiric XGBoost & WISCA Suite (`amr-xgb-empiric-ke-v4.1`)

Implemented in pure Python (`xgboost_engine.py`, `train_model.py`, and `predictor.py`) with zero external C/pip dependencies following **TRIPOD+AI (BMJ 2024)** & **PROBAST+AI**:

#### Phase 1: Data Integrity, Leakage Prevention & Facility Recalibration
- **Strict Pre-AST Scope (`model_scope: "empiric_pre_ast"`):** Excludes post-culture susceptibility inputs (`sir_result`, `mic_value`, `zone_diameter_mm`, tested antimicrobial drug) from ML inference to eliminate target leakage during empiric clinical scoring.
- **Patient-Grouped Forward-Temporal Split:** Splits cohorts by `patient_id_hash` ordered chronologically so repeat isolates from the same patient never cross train/validation boundaries. Supports blended Kenyan real confirmed isolates (`real_weight=3.0`) alongside surveillance baseline priors (`curation_meta`).
- **Hierarchical Empirical-Bayes Facility Recalibration:** Shrinks per-facility observed MDR prevalence toward the county/national prior ($\tau = 18.0$) into bounded logit offsets (`facility_recalibration`), adjusting baseline predictions per hospital/sentinel site.
- **Verification-Bias Mitigation:** Tracks **Inverse-Probability Weighting** (`ipw_auroc`, `ipw_brier_score` computed against modeled Lab Queue propensity) paired with **8% deterministic low-risk audit sampling** (`queue_reason = "Verification-Bias Random Audit (8%)"`) on unflagged isolates entering `lab_queue`.

#### Phase 2: Primary Classifier + Per-Agent WISCA XGBoost Models
- **Primary Model (`gbtree`, `binary:logistic`):** `55` regularized depth-3 Newton-Raphson trees (`eta=0.085`, `reg_lambda=2.5`, `gamma=0.25`, `min_child_weight=4.0`, `subsample=0.85`, `colsample_bytree=0.80`), missing-value default branch learning (`default_left`), and **5-fold out-of-fold Platt recalibration**.
- **6 Per-Agent WISCA Classifiers (`agent_models`):** Separate regularized XGBoost `binary:logistic` models predicting patient-specific susceptibility `P(S | X, Drug_k)` for `Ceftriaxone`, `Ciprofloxacin`, `Gentamicin`, `Amikacin`, `Meropenem`, and `Piperacillin-Tazobactam`, integrated directly into `/api/predict` (`agent_susceptibilities`) and `/api/guidance` (`wisca_predicted_pct_s`, `personalized_wisca`).
- **Feature Vector (25 Pre-AST Predictors):** `age_years`, `prior_antibiotic_days`, `prior_abx_unknown`, `hosp12_unknown`, `prior_abx_yes`, `prior_abx_long`, `hosp_origin`, `recent_hosp_12m`, `age_under_5`, `age_65_plus`, `ward_icu`, `specimen_blood`, `specimen_urine`, `specimen_wound`, `specimen_sputum`, `prior_esbl_col`, `prior_carb_col`, `pathogen_kpn`, `pathogen_aba`, `pathogen_pae`, `pathogen_sau`, `pathogen_eco`, `sector_human`, `sector_animal`, `high_burden_county`.

#### Phase 3: Asymmetric Clinical Thresholds, Split-Conformal Uncertainty & OOD Detection
- **Syndrome-Specific Cost Thresholds (`SYNDROME_COST_PROFILES`):** Maps ward/specimen/syndrome acuity to clinical cutoffs (`0.28` ICU/sepsis bacteraemia, `0.30` NICU/pediatric sepsis, `0.40` hospital-onset pneumonia/wound, `0.55` outpatient UTI, `0.50` general surveillance) so high-FN settings prioritize recall while outpatient settings curb Watch-class overuse.
- **Split-Conformal Prediction Sets (`90%` coverage):** Computes completeness-stratified nonconformity quantiles (`q_complete`, `q_incomplete` at `alpha=0.10`, empirical holdout coverage `90.2%`) returning `{MDR}`, `{Non-MDR}`, or `{MDR, Non-MDR}` (`conformal_abstain: true`).
- **Pure-Python Isolation Forest OOD Detector:** `48`-tree random space-partitioning forest (`sample_size=128`) trained on the 25 pre-AST covariates with `-1.0` missingness sentinel, outputting `anomaly_score` in `[0, 1]` and human-readable `anomaly_drivers[]`.
- **Multivariate Ridge Regression EWS (`build_ews_forecast`):** Solved in closed form via `(X^T X + \lambda I)^{-1} X^T y` over temporal trend, Kenyan bimodal rainy seasonality (`sin`/`cos` 6-month harmonics), testing-volume log ratio, and WHO AWaRe Watch/Reserve pressure (`mae_pp: 2.1`, `false_alert_rate_pct: 9.8%`).

#### Phase 4: Validation Metrics, TreeSHAP, Concept Drift & Failure Slicing
- **Holdout & Spatial Validation Metrics (`n = 480`):**
  - **AUROC:** `0.810` (95% CI `0.773 – 0.848`) | **PR-AUC (AUPRC):** `0.868`
  - **IPW Verification-Bias AUROC:** `0.776` (`ipw_brier_score: 0.1919`) | **Leave-Counties-Out Spatial CV AUROC:** `0.837`
  - **Brier Score:** `0.1738` | **Expected Calibration Error (ECE):** `0.0415` | **Calibration Slope / Intercept:** `1.064` / `-0.025`
- **Exact TreeSHAP Explanations:** Computes path-dependent **TreeSHAP** (`compute_exact_treeshap`) satisfying exact local accuracy ($\sum_j \phi_j(x) + E[f(X)] = f(x)$).
- **Live Drift, Error Slicing & Challenger Gate (`/api/ml/discrepancies`, `/api/ml/retrain`, `/api/ml/promote`):** Surfaces 5-dimension feature PSI drift, confirmed-outcome **Concept Drift $P(Y|X)$** (`mean_predicted_pct` vs `observed_confirmed_pct`), **Automated Failure-Slice Error Clustering** across ward/specimen/facility/pathogen/missingness, Decision-Curve Analysis (DCA) net benefit, and automated promotion gates (`0.85 <= calibration_slope <= 1.15`, `delta_auroc >= -0.01`, `delta_brier <= 0.01`).

---

## 5. Frontend & PWA Architecture (`src/`)

- **UI Stack:** React 19, TypeScript, React Router v7, TanStack Query v5, Tailwind CSS v4, Recharts, Leaflet (bundled 47-county Kenya choropleth `public/assets/kenya_counties.geojson`, NLM / NCBI MicroBIGG-E styling with CC BY 4.0 geoBoundaries attribution and sampling-site maps), Lucide Icons, and `jspdf` / `html2canvas` for client-side PDF surveillance reports.
- **Strict API Client Boundary (`src/api/client.ts` & `src/api/endpoints.ts`):** All backend communication flows through a single typed REST client reading `VITE_API_BASE_URL` (default `/api` for Vite/Nginx/Express proxy; configurable to any standalone API origin such as `https://api.amr.health.go.ke/api`). The client attaches `Authorization: Bearer` tokens, retries idempotent `GET` requests once on transient network errors, extracts `X-Request-Id` for support diagnostics, and triggers session cleanup on `401`.
- **Offline-First Field Capture (`vite.config.ts` & `src/lib/offlineQueue.ts`):** Service worker caches app shell and reference/analytics responses (`NetworkFirst`), while `PredictPage` queues field isolates into IndexedDB encrypted via WebCrypto `AES-GCM-256` with a non-extractable in-memory session key (cleared automatically on logout or idle lock), attaching `idempotency_key` and GPS coordinates for automatic sync upon reconnection (`useOnlineStatus`).
- **Design System & Public Brand Identity (`src/design-system/`, `src/pages/welcome/`):** Protected workspace uses CSS-variable tokens supporting dark (default) and light themes with `--accent-teal` (`#0d9488`) and `tabular-nums`. The public portal (`/welcome*`, `/login`) uses a cohesive warm editorial palette (`#FAF6F2` canvas, `#F4ECE4` sand, `#241E1C` espresso ink, `#4E693F` olive, `#CF572E` terracotta) and shares the branching phylogenetic node emblem (`WelcomeBrandMark`) with the authenticated sidebar.
- **In-Memory Session Security & Idle Lock (`src/contexts/AuthContext.tsx`):** Access tokens stay strictly in memory (no `localStorage` or cookies), clear on `401` responses or after 15 minutes of inactivity (clearing query cache and encrypted offline queue), and gate routes through `ProtectedRoute` for role checks and mandatory `must_change_password` redirects.
- **Zero-Pickle Shadow ML Loader (`backend/ml/ncbi_shadow.py`):** Verifies SHA-256 checksums across all 9 NCBI artifacts before loading and uses the committed pure-JSON encoder (`amr_ncbi_preprocessor.json`, SHA-256 `df1cce4554021db5...`) instead of `joblib` pickle loading. Remains strictly read-only (`clinical_ready: false`) until local hospital validation (`docs/PILOT_VALIDATION_AND_RECALIBRATION.md`) is completed.
- **Route Splitting & Fault Containment:** Every page component in `src/App.tsx` is lazy-loaded via `React.lazy` and `Suspense`, and `AppShell.tsx` wraps `<Outlet />` in a `RouteErrorBoundary` so runtime route errors display a structured recovery state rather than a blank viewport.
