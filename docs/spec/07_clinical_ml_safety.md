# 07: Clinical Safety, Breakpoint Governance & ML Governance Checklist

> **Authority Trace:** `[CLSI/EUCAST]` breakpoint & expert-rule standards · `[AWaRe]` classification & cascade reporting · `[FAIR/AI]` reproducibility, interpretability, external validation, model cards, error-cost analysis · `[OHAMRS]` strict One Health sector separation.  
> **Hard Boundary:** Zero breakpoint thresholds, clinical dosing rules, intrinsic-resistance tables, or legal claims are invented here. Every clinical value and threshold requires sign-off from authorized microbiology / AMS reviewers (**OQ-3, OQ-7**).

---

## 1. Breakpoint & Expert-Rule Governance (`domain/clinical/breakpoints.py`, `clsi_rules.py`)

- [ ] **Authoritative citations only:** Every `breakpoint_entries` and `clsi_rules` row must carry a `source_citation` (published CLSI M100 / EUCAST / CLSI VET01 / EUCAST ECOFF edition) and license clearance (**OQ-3**).
- [ ] **Strict scope isolation (no cross-sector fallback):**
  - Separate scopes enforced via DB constraint: `human_clinical` · `vet_clinical` · `ecoff`.
  - **PROHIBITED:** Falling back from `Animal` or `Environment` isolates to human clinical breakpoints (fixes current defect in `backend/services/clsi_rules.py:101–125`).
  - When no approved `vet_clinical` or `ecoff` entry exists, return `interpreted_sir: null`, `status: 'unmapped_quarantined'`, and code `NO_APPROVED_VET_OR_ECOFF_BREAKPOINT`.
- [ ] **Explicit category semantics:** Model `S/I/R`, `S/SIE/R` (EUCAST Susceptible, Increased Exposure), `SDD`, `WT/NWT` (ECOFF), and `no_susceptible_category` explicitly in schema. Remove numeric hacks (`64.1`, `4.1`, `2.1`, `0.001`, `zone_s_ge: 50.0`).
- [ ] **Zero silent defaulting:** Unparseable, missing, or unmapped AST values must **never** default to `R`, `I`, or `S`. Quarantine and route to `lab_queue` for manual microbiology review.
- [ ] **Dual-approval release workflow:**
  1. `draft`: authored from licensed source (by `ADM` or reference lab curator).
  2. Automated golden-fixture regression suite runs all boundary, intrinsic, rare-phenotype, and scope-isolation cases.
  3. `under_review`: immutable diff summary presented to reviewers.
  4. `approved`: requires **both** `micro_approver` (Clinical Microbiologist) **and** `ams_approver` (AMS Lead) with step-up MFA. `system_admin` alone cannot approve.
  5. Signed bundle generated (SHA-256 checksum + Ed25519 signature) and published to `/api/v1/breakpoints/bundle`.
- [ ] **Single source of truth:** Delete authoritative rule tables from `src/lib/clsiRules.ts` and `src/lib/standards.ts`. Frontend offline preview uses only the signed read-only bundle clearly tagged **`"Offline Provisional: Server Re-Verification Required"`**.
- [ ] **No blank-override pre-fill on bench intake:** Remove `default_sir` pre-population in `src/pages/LabQueuePage.tsx:56` so technicians record actual observed values without anchoring bias.

## 2. Clinical Decision Support & One Health Safety Controls

- [ ] **No hardcoded sector inference:** Remove `pathogenName.includes('Salmonella') ? 'Animal' : 'Human'` from `src/pages/GuidancePage.tsx:54`. Require explicit `sector`, validated server-side against `sampling_sites.sector`.
- [ ] **AWaRe & consumption integrity:**
  - Unknown/unmapped antimicrobials receive `aware_class = 'Unclassified'` (never default to `'Watch'`).
  - Remove fabricated AWaRe formula (`74.0 - mdr_rate * 0.38`) from `backend/services/analytics.py:1107–1108`. Return `null` / `"Consumption data not available"` when DDD/pharmacy data is absent.
  - Label tested AST panel distribution clearly as *diagnostic panel mix*, never as *antibiotic consumption* (`[AWaRe]`).
- [ ] **Intrinsic resistance display:** For `n = 0` intrinsic-resistance cells in antibiograms, suppress `%S` / display `"Intrinsic R (n=0)"` rather than implying measured `0.0%` susceptibility.
- [ ] **Mandatory framing & provenance:** Every guidance screen, pre-AST prediction card, and exported PDF displays:
  - Persistent banner: **`"Decision support only. Not a diagnosis or autonomous prescription. Final clinical management requires review by a licensed clinician."`**
  - Visible `breakpoint_version`, `antibiogram_snapshot_id` (`dedup_profile`, date window, `n`), `model_version` (or `Deterministic fallback`), and `human_review_required: true`.
- [ ] **Human-in-the-loop gate & overrides:**
  - Critical AST flags (`INTRINSIC_RESISTANCE_CONFLICT`, `RARE_PHENOTYPE_VRSA`, `BREAKPOINT_INTERPRETATION_MISMATCH`, `RULE_VERSION_DRIFT_REVIEW`) hold release pending lab verification.
  - All overrides require `reason_code` (`clinical_judgment`, `local_resistance`, `allergy_intolerance`, `stockout`, `qc_repeat`, `rare_phenotype_confirmed`) + rationale logged to immutable `clinical_overrides`.
- [ ] **Confidence, low-`n`, and abstention UX:**
  - When `n < 30` (CLSI M39 caution), `conformal_abstain = true`, or Isolation Forest OOD `anomaly_score` exceeds the approved threshold (**OQ-7**): display prominent uncertainty warning and suppress confident drug rankings.
  - Forward `fq_intolerance` (currently dropped at `GuidancePage.tsx:38`) and all patient safety flags into `POST /guidance`.

## 3. ML Governance & Operations (`ml/predictor.py`, `ml/train_model.py`, `ml/xgboost_engine.py`)

- [ ] **Training data governance & de-identification:**
  - Train **strictly** on lab-confirmed, pseudonymised records covered by approved surveillance/ethics basis (**OQ-6**).
  - Hard-reject unverified/rejected isolates and any direct PII.
- [ ] **Leakage prevention (`feature_schema.py`):** Explicit Pydantic allowlist permits **pre-AST empiric inputs only**; raises `422` / training-abort on any post-AST field (`sir_result`, `mic_value`, `zone_diameter_mm`, `antibiotic_tested`, `confirmed_mdr`, `lab_status`).
- [ ] **Synthetic-prior disclosure & gating:** Record exact `synthetic_weight` in `model_versions` and display prominently on `ModelCardPage`. Models with `synthetic_weight > 0` are restricted to **`shadow` / research-pilot mode** until replaced or explicitly cleared by clinical governance (**OQ-6**).
- [ ] **Required validation design:**
  1. Patient-grouped split (no same `subject_token` across train/test).
  2. Forward-temporal split (train earlier, test later).
  3. **External geographic validation** (held-out counties/facilities).
- [ ] **Required Model Card contents (`GET /models/{id}`):**
  - Model scope, `model_id`, `training_lineage_hash`, `feature_schema_version`, `synthetic_weight`, `training_cutoff_date`.
  - Discrimination & calibration: **AUROC, AUPRC, Brier score, calibration slope/intercept, ECE**, plus IPW verification-bias-adjusted metrics.
  - **Subgroup fairness** across county, sector, facility tier, age band (`<5`, `5–64`, `65+`), and sex.
  - **Error-cost analysis:** Syndrome-specific false-negative vs false-positive cost ratios and chosen thresholds (clinical sign-off required, **OQ-7**).
  - Known failure modes, non-causal SHAP notice, and intended/prohibited use statements.
- [ ] **Model registry, pinning & rollback:** Replace `backend/ml/registry.json` with `model_versions` DB table + immutable object storage URI + `artifact_sha256`. Active model pinned at service boot; promotion requires **dual approval** (`system_admin` + `ml_clinical_approver`) + MFA + passing gates. Rollback to prior `archived` artifact completes in `< 1 min` with audit log.
- [ ] **Hard ban on auto-training in serving path:** Remove `train_and_save_model()` call from `backend/ml/predictor.py:36–50`. On missing/corrupt/bad-checksum artifact: return `source: "fallback"`, `fallback_reason`, display `"ML unavailable. Using conservative guideline fallback only"`, and fire critical ops alert.
- [ ] **Drift & post-deployment monitoring:** Weekly async `ml_worker` job computes PSI on pathogen mix, specimen mix, county volume, and missingness, plus rolling calibration against newly confirmed lab outcomes; triggers `ML_DRIFT_ALERT_TRIGGERED` when thresholds (**OQ-7**) are crossed.
