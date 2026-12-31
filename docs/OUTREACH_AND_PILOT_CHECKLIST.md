# AMR Nexus — Shadow Pilot Outreach & Readiness Checklist

> **Framing:** Always present AMR Nexus accurately as **Pre-Pilot / Shadow-Mode Ready** (`clinical_ready: false` for ML outputs). Position it as a **facility-level workflow that feeds existing WHONET, OHAMRS, and KHIS/DHIS2 infrastructure**, never as a replacement for Ministry of Health systems.

---

## 1. Internal Team Brief — Dr. Samuel Wanjohi (AFROHUN Kenya / Core Team)

**Updated Executive PDF:** `docs/AMR_Nexus_Executive_ML_Backend_Brief.pdf` (also downloadable at `/downloads/AMR_Nexus_Executive_ML_Backend_Brief.pdf`)  
**Source Markdown:** `docs/EXECUTIVE_ML_AND_BACKEND_BRIEF.md` (Version 2.0, December 31, 2026)

**Suggested Share Note (Internal Team Sync):**

Hi Dr. Wanjohi,

I have attached the updated **AMR Nexus Executive Technical Brief (v2.0)** reflecting our completed engineering, CI, live Docker PostgreSQL 16 + `xgboost-cpu` verification, and both NCBI surveillance runs (`v1` frozen runtime + `v2` no-year benchmark and honest out-of-fold calibration check).

Key highlights for our next pilot-planning call:
- **Deterministic CLSI/EUCAST rules run first:** ML remains strictly in **shadow mode** (`clinical_ready: false`) until local Kenyan validation passes every gate (`>= 100` paired real lab-AST cases, temporal `AUROC >= 0.75`, `ECE < 0.05`, abstention `< 25%`, per-pathogen `AUROC >= 0.65`).
- **Public NCBI metadata ceiling confirmed:** Only **3 Kenyan AST isolates** exist in NCBI, and `13,154 / 13,343` rows share duplicate 5-feature combinations — real bedside covariates from a Kenyan partner lab are the clear next unlock.
- **Partner lab intake kit ready:** `ml/templates/kenyan_pilot_ast_intake_template.csv` + PII-checking validator (`ml/scripts/validate_kenyan_pilot_csv.py`) are ready for WHONET/LIS handoff once ODPC/DPA/IRB paperwork is in motion.

Let's align on which teaching-hospital microbiology lead or county AMR committee (e.g., UoN or Moi networks) we should bring into a supervised shadow-mode pilot first.

Warm regards,  
Lowell Owuor  
Email: owuorlowell0@gmail.com

---

## 2. Shadow-Mode Pilot Readiness Checklist

### Technical (Done / Verify Before Pilot Day 1)
- [x] Security remediation P0 completed (fail-fast `AMR_PSEUDONYM_KEY`, `interop_admin` gate, `503` fail-closed ML guard, timeouts, TLS/CSP Nginx config, rate limiting, `psycopg_pool`, WAL archiving, backup scheduler, DPA erasure).
- [x] Automated verification passing: backend `41/41`, frontend `7/7`, TypeScript `0` errors, Vite build warning-free (`pdfExport` lazy-split), 9/9 ML artifact SHA-256 verified.
- [x] Live PostgreSQL 16 + `psycopg_pool` (22 public tables) and real `.ubj` XGBoost inference verified locally via Docker.
- [x] `Dockerfile.frontend`, `package.json`, `package-lock.json`, `.gitattributes`, and `README.md` synced to GitHub with green `.github/workflows/ci.yml` run (`trivy-action@v0.36.0`).
- [x] Live Docker smoke test verified with `xgboost-cpu` + PostgreSQL 16 (zero `scikit-learn` / `nvidia-nccl`, 22 public tables, `ncbi_sha256_verified: true`, `mdr_probability: 0.779`).
- [x] De-identified Kenyan pilot lab-AST / WHONET intake template and PII-checking validator ready (`ml/templates/kenyan_pilot_ast_intake_template.csv`, `ml/scripts/validate_kenyan_pilot_csv.py`).
- [ ] Provision hospital TLS certificates in `./certs/` and set real `AMR_JWT_SECRET`, `AMR_PSEUDONYM_KEY`, `POSTGRES_PASSWORD`, `AMR_TRUSTED_PROXIES`, and `AMR_BACKUP_PASSPHRASE` / offsite target.

### Governance & Regulatory (External — Start Early)
- [ ] **ODPC registration** / Data Protection Impact Assessment (DPIA) review under Kenya Data Protection Act 2019.
- [ ] Signed **Data Processing Agreement (DPA)** and scope memo with the host hospital/county.
- [ ] **Ethics / IRB approval** (if pairing retrospective or prospective patient-level AST records for publication/validation).
- [ ] Independent **penetration test** prior to moving beyond internal shadow evaluation.

### Clinical & ML Validation (During Shadow Pilot)
- [x] Run `ml/scripts/retrain_ncbi_v2_pipeline.py` offline on extracted BigQuery CSV (`13,343` rows; `ml/artifacts/ncbi_v2/` verified & pushed in `609674f`; temporal holdout AUROC `0.7539`, raw ECE `0.1277`; `v1` frozen `9/9`).
- [x] Re-run the updated `retrain_ncbi_v2_pipeline.py` in Colab (`2026-12-31T16:48Z`, exact SHA-256 match): raw (`AUROC 0.7539`, `ECE 0.1277`) beat intercept-shift (`0.1692`), Platt (`0.1776`), and isotonic (`0.1803`, `AUROC 0.7215`); honest OOF per-pathogen ECE logged (`0.0009–0.0538`).
- [ ] Collect **`>= 100`–`500+` real paired Kenyan hospital AST cases** using `ml/templates/kenyan_pilot_ast_intake_template.csv`, capturing bedside covariates absent from NCBI (age, ward/ICU, hospital-onset `> 48h`, prior antibiotic exposure, comorbidities, local unit antibiogram).
- [ ] Run `backend/scripts/validate_shadow_vs_lab.py` and keep ML strictly in shadow mode until **every** pre-set gate passes:
  - `paired_count >= 100`
  - `local_temporal_auroc >= 0.75`
  - `ece < 0.05`
  - `abstention_pct < 25.0%`
  - `per_pathogen_auroc >= 0.65` for every reported species

---

## 3. Pitch Framing Cheat Sheet
- **Do say:** *"Pre-pilot, shadow-mode ready facility workflow that feeds WHONET/OHAMRS/KHIS with rules-first AI and Kenya DPA-oriented audit controls."*
- **Do not say:** *"AI replaces microbiology labs"*, *"nationally certified clinical AI"*, or any unverified accuracy/pass-rate claim before paired local lab-AST data exists.
- **If asked about the ML baseline:** Disclose clearly that `amr-xgb-empiric-ke-v4.1` currently uses synthetic Kenyan priors (`real_confirmed_used: 0`) to prove the pipeline; `amr-ncbi-xgb-portable-v1` is trained on `13,345` public NCBI isolates (`CV AUROC 0.842`, temporal holdout `0.705`, only `3` Kenyan isolates); and `amr-ncbi-xgb-portable-v2` (no `collection_year`, `n = 13,343`) reached temporal holdout `AUROC 0.7539` with raw `ECE 0.1277` (`13,154` exact 5-feature duplicates — still `clinical_ready: false`).
