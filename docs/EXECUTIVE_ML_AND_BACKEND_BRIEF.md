# AMR Nexus: Executive Technical Brief (Machine Learning & Backend Architecture)

**Document Version:** 2.0  
**Date:** December 31, 2026  
**Status:** Pre-Pilot Ready (Shadow-Mode Surveillance Baseline)  
**Clinical Readiness Flag:** `clinical_ready: false` (`deployment_mode: shadow_only_requires_local_clinical_recalibration`)  
**Repository:** `Lowellowuor/AMR_Nexus_improved-versin` (`main`, CI Green)  
**Audience:** Core project team (including Dr. Samuel Wanjohi, One Health / AFROHUN Kenya), clinical & laboratory leads, engineering team, and ethics/governance reviewers

---

## 1. Executive Summary

AMR Nexus is a One Health antimicrobial resistance (AMR) surveillance, laboratory stewardship, and pre-AST machine learning platform built to sit at the **Kenyan health-facility layer** and feed existing national tools (WHONET, OHAMRS, KHIS/DHIS2, and HL7 FHIR R4) rather than replace them.

All **P0 (10/10)** and **P1 (11/11)** security, architecture, and ML-governance remediation items are now **complete and verified**: **41/41 backend tests** pass across 7 isolated modules, **7/7 frontend tests** pass, TypeScript compiles with 0 errors, Vite builds with zero `>500 kB` chunk warnings, **GitHub Actions CI is green on `main`**, and the **live Docker PostgreSQL 16 + native `xgboost-cpu` smoke test passed** (`22` public tables, zero `scikit-learn`/`scipy` runtime dependency).

**Important Governance Boundary:** AMR Nexus is engineered and ready for **live surveillance operations and a supervised shadow-mode pilot**. Neither ML engine is cleared for standalone clinical diagnosis or antibiotic dosing until **>= 100 real paired Kenyan lab-AST cases** with bedside covariates are collected under ODPC/DPA/IRB approvals and pass every pre-registered validation gate.

---

## 2. Machine Learning Architecture & Verified Baselines

### 2.1 Dual-Layer Safety-First Inference Design
1. **Deterministic Clinical & Rule Safety Layer (Always Active)**
   - CLSI M100 intrinsic resistance checking, specimen-to-drug validity rules, and alert escalation run deterministically before any ML output. Rules never defer to probabilistic predictions.
2. **NCBI Surveillance Shadow Baseline (`backend/ml/ncbi_shadow.py`)**
   - Runs strictly in shadow mode by default (`AMR_NCBI_SHADOW_MODE=false` unless enabled).
   - Uses **native `xgb.Booster` + `xgb.DMatrix`** and a **zero-pickle pure-JSON encoder** (`amr_ncbi_preprocessor.json`), removing `scikit-learn`, `scipy`, and `joblib` deserialization from the runtime container (`xgboost-cpu` ~6.3 MB).
   - Verifies SHA-256 checksums for all **9 frozen `ncbi_v1` artifacts** at startup; any missing or altered file fails closed.

### 2.2 Public NCBI Baselines: `v1` (Frozen Runtime) vs. `v2` (No `collection_year` Benchmark)

Both baselines are trained on Google BigQuery `ncbi-pathogen-detect.pdbrowser.isolates` (`AST_phenotypes`) with `forbidden_post_ast_fields_used: false`. Only **3 Kenyan isolates** with AST phenotypes appeared in the entire NCBI query, and all African isolates combined (`n = 369`) show **`90.0%` MDR** vs. **`29.0%`** outside Africa (`30.7%` overall) — severe referral/outbreak selection bias.

| Metric | `v1` (`amr-ncbi-xgb-portable-v1`, Frozen) | `v2` (`amr-ncbi-xgb-portable-v2`, No Year) | Pilot Gate |
| --- | ---: | ---: | --- |
| Cohort size | `13,345` | `13,343` | — |
| Portable features | 6 (`+ collection_year`, 27 cols) | 5 (no year, 26 OHE cols) | — |
| CV AUROC (95% CI) | `0.842 +/- 0.007` | `0.815` (`[0.8067, 0.8232]`) | — |
| CV AUPRC (95% CI) | `0.746` | `0.6996` (`[0.6855, 0.7142]`) | — |
| CV Brier / ECE | `0.1339` / `0.0243` | `0.1454` / `0.0094` | `ECE < 0.05` (Pass) |
| **Temporal holdout AUROC (raw, `n=2,671`)** | `0.705` | **`0.7539`** (`+0.049`) | `>= 0.75` (Pass) |
| Temporal holdout Brier / ECE (raw) | `0.2442` / `0.1881` | **`0.2119` / `0.1277`** | `ECE < 0.05` (Fail) |
| Exact 5-feature duplicates | Not counted | **`13,154 / 13,343`** (~189 combos) | Metadata ceiling |
| Artifact status | Frozen active shadow (`9/9` SHA-256) | Archived benchmark (`609674f`, `271aeaa1...`) | — |

Key Takeaway: Removing `collection_year` lifted forward temporal AUROC past `0.75` (`0.705 -> 0.7539`), confirming `v1` leaned on year as a shortcut. However, **`13,154` of `13,343` rows share duplicate 5-feature combinations**, proving public NCBI metadata alone has hit its ceiling without bedside patient covariates.

### 2.3 Leak-Free Temporal Recalibration Comparison (`v2` Rerun, Dec 31, 2026)

A clean Colab rerun (`2026-12-31T16:48:43Z`) reproduced the **exact same SHA-256 hashes** for both `.ubj` (`271aeaa1...`) and preprocessor JSON (`98e99451...`), using a strictly out-of-sample within-pathogen calibration window (`n_cal = 2,136`, `cal_window_in_sample: false`):

| Temporal Calibration Method | AUROC | AUPRC | Brier | ECE | Fit Details |
| --- | ---: | ---: | ---: | ---: | --- |
| **Raw (no recalibration)** | **`0.7539`** | **`0.6244`** | **`0.2119`** | **`0.1277`** | Baseline |
| Intercept shift | `0.7528` | `0.6158` | `0.2253` | `0.1692` | `intercept_shift = -0.6036` |
| Platt scaling (L2) | `0.7528` | `0.6158` | `0.2272` | `0.1776` | `slope = 1.1538`, `intercept = -0.5274` |
| Isotonic regression | `0.7215` | `0.5703` | `0.2328` | `0.1803` | Non-parametric |

**Interpretation:** The negative `intercept_shift (-0.6036)` reflects non-stationary prevalence swing — MDR prevalence dipped in the late-training calibration slice before rising again in the test window. **Raw probabilities won on every metric**, and Platt/intercept-shift preserved AUROC (`0.7528`) whereas isotonic dropped it (`0.7215`). Local recalibration must be fit on the **target Kenyan hospital's recent cohort**, never old NCBI slices.

### 2.4 Per-Pathogen `v2` Audit, Out-of-Fold Calibration & Mondrian Conformal (90%)

Evaluated with `out_of_fold_groupkfold_5` (eliminating the in-sample `ece_isotonic: 0.0` bug from the initial `v2` run):

| Pathogen (`taxgroup`) | `n` | `v2` AUROC (95% CI) | Gate (`>= 0.65`) | ECE Raw | ECE Platt OOF | ECE Iso OOF | Mondrian Cov / Abstain |
| --- | ---: | ---: | --- | ---: | ---: | ---: | --- |
| *E. coli* and *Shigella* | 5,362 | `0.7883` `[0.7759, 0.8016]` | PASS | `0.0168` | **`0.0127`** | `0.0260` | `90.68%` / `36.05%` |
| *Klebsiella pneumoniae* | 940 | `0.7374` `[0.6964, 0.7774]` | PASS | `0.0290` | `0.0394` | **`0.0169`** | `90.64%` / `27.87%` |
| *Pseudomonas aeruginosa* | 432 | `0.7071` `[0.6535, 0.7562]` | PASS | **`0.0309`** | `0.0451` | `0.0538` | `90.28%` / `45.37%` |
| *Staphylococcus aureus* | 1,074 | `0.6651` `[0.6022, 0.7224]` | Borderline | `0.0047` | `0.0116` | **`0.0009`** | `90.41%` / `0.00%` |
| *Salmonella enterica* | 4,968 | **`0.5808`** `[0.5630, 0.5991]` | **FAIL** | **`0.0027`** | `0.0030` | `0.0029` | `90.86%` / `42.03%` |
| *Acinetobacter baumannii* | 567 | **`0.5656`** `[0.4885, 0.6395]` | **FAIL** | `0.0169` | `0.0192` | `0.0206` | `90.48%` / `23.81%` |

All 6 pathogens met 90% nominal Mondrian coverage (`90.28%-90.86%`, `below_target_flag: false`), though 4/6 exceeded the `<25%` abstention gate.

### 2.5 Per-Drug WISCA Models (`v1` Frozen Active Set)

High pooled AUROC reflects species separation; within-species AUROC reveals true single-pathogen discrimination and triggers automated safety flags:

| Antibiotic | `n` | % Susc. | Pooled AUROC | ECE | Key Within-Species AUROC & Safety Gate |
| --- | ---: | ---: | ---: | ---: | --- |
| Meropenem | 7,192 | 87.7% | `0.968` | `0.0114` | *E. coli* `0.946`, *A. baumannii* `0.780`, *K. pneumoniae* `0.745`, *P. aeruginosa* `0.621` |
| Amikacin | 5,033 | 87.4% | `0.916` | `0.0079` | *E. coli* `0.816`, *A. baumannii* `0.695`, *K. pneumoniae* `0.661`, *P. aeruginosa* `0.658` |
| Piperacillin-Tazobactam | 2,541 | 65.7% | `0.910` | `0.0161` | *E. coli* `0.825`, *K. pneumoniae* `0.676`, *P. aeruginosa* `0.634`, ***A. baumannii* `0.457` (Suppress)** |
| Ciprofloxacin | 11,232 | 75.7% | `0.903` | `0.0192` | *E. coli* `0.875`, *P. aeruginosa* `0.710`, *K. pneumoniae* `0.696`, *A. baumannii* `0.622` |
| Ceftriaxone | 9,579 | 74.4% | `0.875` | `0.0169` | *E. coli* `0.896`, *A. baumannii* `0.609`, ***K. pneumoniae* `0.559` (Caution)** |
| Gentamicin | 11,640 | 78.1% | `0.781` | `0.0111` | *P. aeruginosa* `0.724`, *A. baumannii* `0.682`, *E. coli* `0.684`, *K. pneumoniae* `0.643` |

### 2.6 Built-In Pre-AST Engine Disclosure (`amr-xgb-empiric-ke-v4.1`)

The backend also ships a separate pure-Python workflow engine (`backend/ml/model_artifact.json`) trained on `2,400` synthetic Kenyan-prior records (`train_size: 1,920`, `validation_size: 480`, holdout `AUROC 0.810`, `AUPRC 0.868`, `Brier 0.1738`, `ECE 0.0415`, conformal coverage `0.902` with `41.9%` abstention). Because **`real_confirmed_used: 0` (`synthetic_prior_weight: 1.0`)**, it is strictly a **workflow-readiness demonstration engine**, not a clinically validated model. Missing or incompatible artifacts fail closed with `HTTP 503 MODEL_UNAVAILABLE`.

---

## 3. Backend, Security & Kenya DPA Readiness

| Layer | Implemented & Verified Controls |
| --- | --- |
| **Runtime & Packaging** | Python `3.13` pure-stdlib REST API (`backend/main.py`), `Dockerfile.frontend` on `node:22-slim` -> `nginx:1.27-alpine`, pinned `package-lock.json` (`0` critical/high/low `npm audit` findings) |
| **Secrets & Role Guards** | Fail-fast `AMR_PSEUDONYM_KEY` (distinct from `AMR_JWT_SECRET`); `interop_admin` gate rejects caller-supplied `pt_ke_`/`pt_hmac_` prefixes (`400 INVALID_PSEUDONYM`); `AMR_ALLOW_NODE_FALLBACK=false` in prod |
| **Transport & Abuse Protection** | TLS 1.2/1.3, HSTS, CSP, `15s` socket/Nginx timeouts, bounded thread pool (`64`), per-IP/user `429 RATE_LIMITED` + `Retry-After` on auth, MFA, break-glass, predictions, and outcomes |
| **Auth, MFA & Audit** | Pure-stdlib RFC 6238 TOTP MFA + recovery codes, server-enforced `must_change_password`, 2-hour break-glass with 24-hour admin review, immutable append-only `audit_events` triggers, optimistic concurrency (`409 CONFLICT_STALE_RECORD`) |
| **Database & Recovery** | SQLite (WAL, dev/edge) and **PostgreSQL 16** (`psycopg_pool.ConnectionPool`, `22` public tables verified live), WAL archiving, encrypted scheduled backups, offsite sync sidecar |
| **Kenya DPA 2019 Controls** | Server-enforced HMAC-SHA256 pseudonymization, small-cell (`n < 5`) suppression, AES-GCM-256 encrypted IndexedDB offline queue, and self-service **DPA erasure workflow** (`DPA_ERASURE_COMPLETED`) |
| **Interoperability** | WHONET and HL7 FHIR R4 `DiagnosticReport`/`Observation` validation, deterministic CLSI/EUCAST rules, AWaRe/BPPL/GLASS/Tricycle registry |

---

## 4. Verification Summary (All Green on `main`)

| Check | Result |
| --- | --- |
| Backend unit tests (7 isolated modules) | **41 / 41 PASS** (`api_and_clinical`: 6, `ncbi_shadow`: 7, `phase4_migration`: 3, `postgres_adapter`: 7, `security_phase1`: 13, `security_phase2`: 3, `security_phase3`: 2) |
| Frontend unit tests (`npm run test:frontend`) | **7 / 7 PASS** |
| TypeScript & Vite production build | **PASS** (`0` errors, `0` `>500 kB` chunk warnings via lazy `pdfExport.ts` split) |
| Live Docker smoke test (`smoke_docker_postgres_xgb.py`) | **PASS** (PostgreSQL 16 `22` tables + `xgboost-cpu` inference, `ncbi_sha256_verified: true`, `mdr_probability: 0.779`) |
| Artifact SHA-256 integrity (`update_metrics_summary.py`) | **PASS** (`9/9` frozen `ncbi_v1`; `3/3` archived `ncbi_v2` verified) |
| GitHub Actions CI (`.github/workflows/ci.yml`) | **GREEN** (includes `trivy-action@v0.36.0`, `pip-audit`, `npm audit`, live Docker job) |
| Kenyan pilot intake validator (`validate_kenyan_pilot_csv.py`) | **PASS** (WHONET alias normalization, PII column & Kenyan phone/email hard block) |

---

## 5. Kenyan Pilot Intake Kit & Pre-Registered Pass Gates

To break the NCBI metadata ceiling, partner laboratories now have a ready-to-send intake kit in `ml/templates/`:
- **`kenyan_pilot_ast_intake_template.csv`** & **`ml/templates/README.md`**: De-identified schema covering the core NCBI fields plus 8 bedside covariates absent from public data (`ward_type`, `age_years`, `sex`, `hospital_onset_gt48h`, `prior_abx_90d`, `prior_abx_days`, `indwelling_device`, `comorbidity_flag`) and 6 AST susceptibility columns.
- **`ml/scripts/validate_kenyan_pilot_csv.py`**: Pure-Python validator that accepts WHONET aliases (`ECO`, `KPN`, `BL`, `UR`, `CRO`-`TZP`, `S/I/R`), scores covariate completeness, and **refuses to export** if any forbidden PII column, email, or Kenyan phone number is present.

**Mandatory gates enforced by `backend/scripts/validate_shadow_vs_lab.py` before any clinical display:**

| Gate | Threshold |
| --- | --- |
| Paired real Kenyan lab-AST cases | **`>= 100`** (target `300-500+` for recalibration) |
| Local temporal holdout AUROC | **`>= 0.75`** |
| Local calibration (10-bin ECE) | **`< 0.05`** |
| Conformal abstention rate | **`< 25.0%`** |
| Per-pathogen AUROC (every reported species) | **`>= 0.65`** |

---

## 6. Team Next Steps to Launch the Shadow-Mode Pilot

1. **Governance & Regulatory (Start Immediately):** Complete **ODPC registration / DPIA** review, sign hospital **Data Processing Agreement (DPA)** and scope memo, submit **IRB / ERC ethics** application for pairing retrospective/prospective AST outcomes, and schedule an independent **penetration test** prior to moving beyond internal shadow evaluation.
2. **Partner Site Onboarding (Team Lead + Microbiology):** Share `ml/templates/` with the host hospital microbiology lab and county AMR committee, emphasizing that AMR Nexus **feeds WHONET, OHAMRS, and KHIS/DHIS2** rather than replacing them.
3. **Production Deployment Prep:** Provision hospital TLS certificates in `./certs/` and set real `AMR_JWT_SECRET`, `AMR_PSEUDONYM_KEY`, `POSTGRES_PASSWORD`, `AMR_TRUSTED_PROXIES`, and `AMR_BACKUP_PASSPHRASE`.
4. **12-Week Silent Shadow Pilot & Recalibration:** Collect `>= 100-500+` de-identified paired cases, run `ml/scripts/retrain_ncbi_v2_pipeline.py` (with the verified out-of-fold Platt/intercept-shift calibration harness) and `backend/scripts/validate_shadow_vs_lab.py`, and keep `clinical_ready: false` until **every** gate passes.

---

*Prepared for the AMR Nexus core team (including Dr. Samuel Wanjohi, AFROHUN Kenya), clinical/laboratory leads, and governance reviewers. All metrics, checksums, and test counts reflect verified repository outputs as of December 31, 2026.*
