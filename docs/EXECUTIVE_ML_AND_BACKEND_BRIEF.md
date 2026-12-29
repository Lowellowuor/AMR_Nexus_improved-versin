# AMR Nexus: Executive Technical Brief (Machine Learning & Backend Architecture)

**Document Version:** 1.0  
**Date:** December 28, 2026  
**Status:** Pre-Pilot Ready (Shadow Mode Surveillance Baseline)  
**Clinical Readiness Flag:** `clinical_ready: false` (`deployment_mode: shadow_only_requires_local_clinical_recalibration`)  
**Repository:** `AMR_Nexus_improved-versin`  
**Audience:** Project leadership, clinical & laboratory leads, engineering team, research collaborators, and ethics/governance reviewers

---

## 1. Executive Summary

AMR Nexus is a One Health antimicrobial resistance (AMR) surveillance, laboratory stewardship, and pre-AST machine learning platform designed for Kenyan health facilities, county health departments, and public-health laboratories.

The backend and machine learning foundation have completed **four engineering hardening phases** covering security, clinical auditability, zero-pickle ML integrity, optimistic concurrency, and PostgreSQL 16 migration readiness. All **9 ML artifacts** are SHA-256 verified against the model card, all **32 automated backend unit and integration tests** pass across 7 suites, and the frontend builds cleanly with full UI wiring for MFA, break-glass review, conflict handling, offline encryption, and a 47-county Kenya choropleth map.

**Important Governance Boundary:** AMR Nexus is engineered and ready for **live surveillance operations and a 12-week silent shadow-mode pilot**. The ML baseline (`amr-ncbi-xgb-portable-v1`) is **not cleared for standalone clinical diagnosis or antibiotic dosing** until local prospective validation, bedside covariate integration, and regulatory approvals are complete.

---

## 2. Machine Learning Architecture & Verified Baseline

### 2.1 Dual-Layer Inference Design
1. **Deterministic Clinical & Rule Safety Layer (Always Active)**
   - CLSI M100 intrinsic resistance checking, specimen-to-drug validity rules, and alert escalation run deterministically before any ML output.
   - Rules never defer to probabilistic predictions.
2. **NCBI Surveillance Shadow Baseline (`backend/ml/ncbi_shadow.py`)**
   - Runs strictly in shadow mode by default (disabled unless explicitly enabled via server configuration).
   - Uses a **zero-pickle pure-JSON preprocessor** (`ml/artifacts/ncbi_v1/amr_ncbi_preprocessor.json`) alongside native XGBoost Universal Binary JSON (`.ubj`) model files, eliminating unsafe `pickle`/`joblib` deserialization during runtime inference.
   - Every startup verifies SHA-256 checksums for all 9 artifacts listed in `ml/artifacts/ncbi_v1/amr_ncbi_model_card.json`. Any missing or tampered file blocks model loading and degrades gracefully.

### 2.2 Training Cohort & Model Scope
- **Model ID:** `amr-ncbi-xgb-portable-v1`
- **Scope:** `surveillance_metadata_baseline`
- **Trained At:** `2026-12-27T19:55:41Z` (Python `3.13.18`, XGBoost `3.4.1`, scikit-learn `1.6.1`, pandas `2.2.3`)
- **Data Source:** Google BigQuery `ncbi-pathogen-detect.pdbrowser.isolates` (`AST_phenotypes`)
- **Cohort Size:** `13,345` isolates (global MDR prevalence: `30.7%`)
- **Africa Subset:** `n = 369` isolates (MDR prevalence: **`90.0%`**, demonstrating severe submission/selection bias that motivates local Kenyan recalibration)
- **Pre-AST Features Used (6 fields, 27 encoded columns):** `taxgroup`, `sector`, `epi_type`, `spec_grp`, `host_grp`, `collection_year`
- **Data Leakage Guard:** `forbidden_post_ast_fields_used: false` (no post-AST susceptibility results or drug flags enter the feature vector)

### 2.3 Multidrug Resistance (MDR) Performance

| Validation Split | Sample Size | MDR Prevalence | AUROC | AUPRC | Brier Score | ECE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5-Fold CV (with country) | 13,345 | 30.7% | `0.855 +/- 0.007` | `0.772` | `0.1283` | `0.0231` |
| 5-Fold CV (portable, no country) | 13,345 | 30.7% | `0.842 +/- 0.007` | `0.746` | `0.1339` | `0.0243` |
| **Temporal Holdout (portable)** | **2,671** | **Train 28.7% / Test 38.6%** | **`0.705`** | n/a | **`0.2442`** | **`0.1881`** |

*Key Takeaway:* Removing country retains strong internal discrimination (`0.842` AUROC), while the **temporal holdout drop (`0.842 -> 0.705` AUROC and `0.0243 -> 0.1881` ECE)** confirms distribution shift over time and justifies mandatory local recalibration before clinical display.

### 2.4 Uncertainty Quantification (Conformal Prediction)
- **Method:** 90% split-conformal prediction sets wrapping the portable MDR classifier.
- **Calibration Quantile (`q_90`):** `0.759` (`0.758975` stored in `amr_ncbi_preprocessor.json`).
- **Out-of-Fold Abstention Rate:** `22.8%`. When the model cannot meet its 90% coverage guarantee with a single label, it flags the case as uncertain/abstain rather than forcing an overconfident binary guess.

### 2.5 Per-Pathogen Out-of-Fold MDR Audit (Portable Model)

| Pathogen (`taxgroup`) | `n` | MDR % | AUROC | ECE |
| --- | ---: | ---: | ---: | ---: |
| *Klebsiella pneumoniae* | 940 | 76.4% | 0.840 | 0.0535 |
| *E. coli* and *Shigella* | 5,362 | 29.1% | 0.838 | 0.0323 |
| *Pseudomonas aeruginosa* | 432 | 67.1% | 0.769 | 0.1283 |
| *Staphylococcus aureus* | 1,074 | 8.8% | 0.688 | 0.0042 |
| *Acinetobacter baumannii* | 569 | 86.1% | 0.669 | 0.0218 |
| *Salmonella enterica* | 4,968 | 18.9% | 0.620 | 0.0135 |

### 2.6 Per-Drug WISCA Models (6 Priority Agents)

Pooled AUROC measures cross-organism separation; **within-species AUROC** reflects how well the model separates susceptible from resistant isolates inside a single pathogen. Both are tracked explicitly in the model card to avoid inflated interpretation.

| Antibiotic | `n` | % Susceptible | Pooled AUROC | Brier | ECE | Notable Within-Species AUROC |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Meropenem | 7,192 | 87.7% | 0.968 | 0.0467 | 0.0114 | *E. coli* `0.946`, *A. baumannii* `0.780`, *K. pneumoniae* `0.745`, *P. aeruginosa* `0.621` |
| Amikacin | 5,033 | 87.4% | 0.916 | 0.0734 | 0.0079 | *E. coli* `0.816`, *A. baumannii* `0.695`, *K. pneumoniae* `0.661`, *P. aeruginosa* `0.658` |
| Piperacillin-Tazobactam | 2,541 | 65.7% | 0.910 | 0.1075 | 0.0161 | *E. coli* `0.825`, *K. pneumoniae* `0.676`, *P. aeruginosa* `0.634`, *A. baumannii* `0.457` |
| Ciprofloxacin | 11,232 | 75.7% | 0.903 | 0.1014 | 0.0192 | *E. coli* `0.875`, *P. aeruginosa* `0.710`, *K. pneumoniae* `0.696`, *A. baumannii* `0.622` |
| Ceftriaxone | 9,579 | 74.4% | 0.875 | 0.1041 | 0.0169 | *E. coli* `0.896`, *A. baumannii* `0.609`, *K. pneumoniae* `0.559` |
| Gentamicin | 11,640 | 78.1% | 0.781 | 0.1298 | 0.0111 | *P. aeruginosa* `0.724`, *A. baumannii* `0.682`, *E. coli* `0.684`, *K. pneumoniae* `0.643` |

### 2.7 Verified Artifact Integrity Inventory (`ml/artifacts/ncbi_v1/`)

All 9 artifacts pass SHA-256 verification against `amr_ncbi_model_card.json`:

| Artifact | Role | SHA-256 (Prefix) |
| --- | --- | --- |
| `amr_ncbi_mdr_portable.ubj` | Portable MDR XGBoost model | `76cf71fe15fdf901...` |
| `amr_ncbi_preprocessor.json` | **Zero-pickle safe JSON encoder** (26 OHE cols + year + medians) | `df1cce4554021db5...` |
| `amr_ncbi_preprocessors.joblib` | Retained reference joblib bundle (not required for JSON inference) | `0a9b2e08e15141e9...` |
| `wisca_ceftriaxone.ubj` | Ceftriaxone WISCA model | `772368304c6179d1...` |
| `wisca_ciprofloxacin.ubj` | Ciprofloxacin WISCA model | `6b24b743415f8c1d...` |
| `wisca_gentamicin.ubj` | Gentamicin WISCA model | `5d0f8fc11cf31d1f...` |
| `wisca_amikacin.ubj` | Amikacin WISCA model | `d63dc356c0e24bc1...` |
| `wisca_meropenem.ubj` | Meropenem WISCA model | `d09f5debd5189e6f...` |
| `wisca_piperacillin_tazobactam.ubj` | Piperacillin-tazobactam WISCA model | `cdede60a60458d1d...` |

### 2.8 Documented ML Limitations
1. **No bedside patient covariates yet:** Age, prior antibiotic exposure/days, ICU ward, comorbidities, and hospital-onset (`>48h`) status are absent from the public NCBI baseline and must be added during local recalibration.
2. **Geographic selection bias:** African NCBI submissions are heavily skewed toward MDR isolates (`90.0%` vs `30.7%` global), making uncalibrated local risk estimates unsafe for bedside dosing.
3. **Provisional MDR labeling:** Uses `>=3` non-susceptible classes; formal alignment against Magiorakos et al. organism-specific tables is required prior to clinical sign-off.
4. **Pooled vs. within-species divergence:** High pooled WISCA AUROC can mask weaker within-species separation (e.g., Piperacillin-Tazobactam in *A. baumannii* at `0.457`).
5. **No prospective local validation yet:** Only retrospective and temporal NCBI splits have been evaluated to date.

---

## 3. Backend Platform Architecture

### 3.1 Core Stack & Design Principles
- **Runtime:** Pure-stdlib Python `3.13` HTTP/REST backend (`backend/main.py`) with minimal third-party dependencies for reduced supply-chain attack surface.
- **Configuration:** Centralized immutable `SETTINGS` (`backend/config.py`) reading strictly from environment variables with fail-fast production checks and zero hardcoded secrets.
- **Containerization:** Hardened `python:3.13-slim` image (`backend/Dockerfile`) with optional `ARG INSTALL_POSTGRES=false` build flag (`backend/requirements-postgres.txt` installs `psycopg[binary]>=3.2,<4.0`). Internal API port `:8001` is isolated behind the reverse proxy in `docker-compose.yml`.

### 3.2 Domain Service Modules (`backend/services/`)

| Module | Responsibility |
| --- | --- |
| `clsi_rules.py` | Deterministic CLSI M100 intrinsic resistance and specimen-agent safety checks |
| `interop.py` | Strict WHONET and HL7 FHIR `DiagnosticReport` / `Observation` validation (enforces county and `subject.reference` identity) |
| `antibiogram.py` | Cumulative facility and county antibiogram aggregation |
| `analytics.py` | Surveillance trend, hotspot, empirical Bayes smoothing, and KPI analytics |
| `clusters.py` | Space-time cluster detection and outbreak signal surfacing |
| `validation.py` | Input sanitization, schema enforcement, and Kenya DPA 2019 PII checks |
| `standards.py` | Versioned CLSI, EUCAST, WHO AWaRe, BPPL, GLASS, and Tricycle reference registry |
| `notifications.py` | SMTP alert delivery with retry plus SSRF-guarded webhook failover (`AMR_ALERT_WEBHOOK_URL`) |

### 3.3 Dual-Database Runtime Layer & Migration Tooling
- **Default Mode (Zero External Dependency):** SQLite with WAL mode, foreign keys, soft-delete columns, and append-only triggers on `audit_events` (`backend/db.py`).
- **Production PostgreSQL 16 Mode:** Enabled automatically when `AMR_DATABASE_URL` is set to a `postgres://` or `postgresql://` URL via `create_database_manager()` and `backend/db_postgres.py` (`psycopg` v3).
  - Quote-aware `?` to `%s` query translation, `BEGIN IMMEDIATE` to `BEGIN` translation, and `PRAGMA` compatibility handling.
  - `PostgresRow` normalization converts `jsonb` objects back to JSON strings and `timestamptz` values to UTC ISO-8601 `...Z` strings for exact parity with SQLite.
  - `pg_dump` backups pass credentials exclusively via `PG*` environment variables rather than command-line arguments to prevent password leakage in process listings.
- **Migration & Recovery Assets:**
  - `backend/migrations/postgres/001_initial_schema.sql` (verified schema parity with live SQLite)
  - `docker-compose.postgres.yml` (internal-only Postgres 16 profile with automatic `INSTALL_POSTGRES=true` backend build)
  - `backend/scripts/export_sqlite_to_postgres.py` (read-only export + manifest generation)
  - `backend/scripts/verify_backup_restore.py` (isolated restore integrity and trigger drill)

---

## 4. Security, Privacy & Clinical Governance Controls

| Control Area | Implementation |
| --- | --- |
| **Secrets & Transport** | Fail-fast startup without strong `AMR_JWT_SECRET` in production; dedicated 128-bit `AMR_PSEUDONYM_KEY`; disabled same-host CORS fallback in prod; trusted-proxy `X-Forwarded-For` validation |
| **Authentication & MFA** | Server-side `must_change_password` gate (`403 PASSWORD_CHANGE_REQUIRED`); pure-stdlib RFC 6238 **TOTP MFA** with 8 single-use hashed recovery codes; 15-minute idle screen lock on the client |
| **Emergency Access** | Audited **2-hour break-glass access** with mandatory **24-hour administrator review queue** |
| **Data Integrity & Audit** | Soft deletes (`deleted_at IS NULL`) on clinical predictions and cases; immutable append-only `audit_events` via DB triggers; optimistic concurrency guard on `POST /api/predictions/{id}/outcome` (`409 CONFLICT_STALE_RECORD`) |
| **Privacy & Offline Safety** | Keyed HMAC-SHA256 pseudonymization (no patient names/IDs); small-cell (`n < 5`) suppression and geomasking in public surveillance views; AES-GCM-256 encrypted IndexedDB offline queue on ward devices |
| **Alert Resilience** | SMTP retry with SSRF-guarded webhook failover blocking private/loopback/link-local targets |

---

## 5. Verification Status

| Check | Scope | Result |
| --- | --- | --- |
| `backend/tests/test_postgres_adapter.py` | Query translation, row normalization, rollback, `pg_dump` env safety, factory routing | **6 / 6 passed** |
| `backend/tests/test_phase4_migration.py` | SQLite/PostgreSQL schema parity, export manifest, backup restore drill | **3 / 3 passed** |
| `backend/tests/test_security_phase3.py` | Optimistic concurrency `409`, soft delete, safe JSON 27-column encoder | **2 / 2 passed** |
| `backend/tests/test_security_phase2.py` | TOTP MFA lifecycle, recovery codes, break-glass & review, webhook SSRF guard | **3 / 3 passed** |
| `backend/tests/test_security_phase1.py` | Prod secret guard, append-only audit log, password gate, XFF, pseudonymization, soft delete | **6 / 6 passed** |
| `backend/tests/test_ncbi_shadow.py` | Checksums (9/9), `safe_json_encoder`, disabled default, schema guard, WISCA gates | **6 / 6 passed** |
| `backend/tests/test_api_and_clinical.py` | Health/readiness, RBAC, CLSI rules, idempotency, CORS, TreeSHAP/leakage isolation | **6 / 6 passed** |
| `npm run test:frontend` | CLSI preview, MDR panel logic, API endpoints, RBAC navigation matrix | **7 / 7 passed** |
| `tsc --noEmit` & `vite build` | TypeScript strict check & production bundle | **Passed** |
| `ml/scripts/update_metrics_summary.py` | Model card & 9-artifact SHA-256 integrity validation | **Passed (9 / 9)** |

*Environment Caveat:* `xgboost`, `joblib`, `scikit-learn`, and `psycopg` are not installed in the build preview sandbox, so live XGBoost inference and live PostgreSQL server connectivity must be smoke-tested inside the target Docker/deployment environment.

---

## 6. Alignment with Clinical AI Research Standards

AMR Nexus follows core safety patterns recommended by **TRIPOD+AI**, **DECIDE-AI**, and silent-deployment clinical AI practice (as published by groups including Google DeepMind):
- **Silent Shadow Mode:** Decouples live infrastructure testing from clinical care while `clinical_ready` remains `false`.
- **Calibrated Abstention:** 90% conformal prediction sets quantify uncertainty instead of forcing overconfident binary recommendations.
- **Subgroup & Temporal Transparency:** Explicitly reports temporal drift, per-pathogen metrics, pooled vs. within-species WISCA AUROC, and African NCBI selection bias.
- **Human-in-the-Loop Governance:** Deterministic CLSI safety rules, MFA, break-glass review, immutable audit trails, and conflict detection protect human oversight.

---

## 7. Recommended Roadmap to Live Pilot

1. **Deployment & Smoke Verification (Week 1):** Sync repository to GitHub; provision HTTPS hosting with production secrets and automated backups; launch `docker compose -f docker-compose.yml -f docker-compose.postgres.yml up -d --build` and run live PostgreSQL and XGBoost shadow smoke tests; execute a ward-tablet offline queue drill.
2. **Governance & Regulatory Readiness (Weeks 1 to 3):** Complete Kenya Data Protection Act 2019 (ODPC) registration and site Data Processing Agreements (DPAs); secure ERC approval with pilot site(s); verify provisional MDR definitions against formal Magiorakos tables; complete an independent security review.
3. **12-Week Silent Shadow Pilot (Weeks 4 to 15):** Ingest live anonymized isolates alongside finalized lab AST results while keeping ML outputs hidden from dosing decisions. Measure local calibration, drift, latency, abstention rates, and subgroup equity.
4. **Local Recalibration & DECIDE-AI Transition (Week 16+):** Retrain/recalibrate with bedside covariates (age, ward, prior antibiotics, hospital-onset `>48h`). Only after meeting pre-specified clinical safety thresholds should the team initiate an IRB-approved **DECIDE-AI** clinician-in-the-loop pilot.

---

*Prepared for internal leadership, engineering, clinical, and research review. This document accurately reflects verified repository artifacts and test results as of December 28, 2026.*
