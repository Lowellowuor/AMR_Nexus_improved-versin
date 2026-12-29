# Local Kenyan Hospital Pilot Validation and Recalibration Protocol

Status: Pre-Pilot Gate (Model Remains `clinical_ready: false` / Shadow Mode Only)
Target Model Family: `amr-ncbi-xgb-portable-v1` (MDR risk + 6 WISCA per-antibiotic models)
Applicable Standards: Kenya Digital Health Act 2023, Kenya Data Protection Act 2019, ISO 14971 (clinical risk management), IEC 62304 (medical software lifecycle alignment), Pharmacy and Poisons Board (PPB) / institutional ethics guidance.

## 1. Purpose

Global surveillance weights trained on NCBI Pathogen Detection isolates do not automatically generalize to Kenyan hospital antibiograms, patient acuity, or specimen mix. This protocol defines the governance, data, statistical acceptance gates, and staged rollout required before any site may move beyond read-only shadow mode.

## 2. Regulatory and Ethics Prerequisites

Before enrolling live patient isolates:
1. Obtain Institutional Ethics Review Committee (ERC) approval (e.g., KNH-UoN ERC, MTRH/Moi IREC, or KEMRI SERU) and NACOSTI research permit where applicable.
2. Execute a Facility Data Sharing Agreement and Data Processing Agreement (DPA) per the tracker in `docs/CLINICAL_CONTINUITY_AND_COMPLIANCE.md`.
3. Confirm data residency and pseudonymization key isolation (`AMR_PSEUDONYM_KEY` stored separately from `AMR_JWT_SECRET`, never shared with external analytics).
4. Complete the ISO 14971 hazard analysis sign-off covering false-negative MDR predictions, antibiotic under-treatment, and over-reliance on automated scores.
5. Run live Docker smoke tests for the PostgreSQL 16 runtime adapter (`backend/db_postgres.py`, `backend/migrations/postgres/001_initial_schema.sql`), backup restore drill (`backend/scripts/verify_backup_restore.py`), and XGBoost shadow inference using the committed zero-pickle JSON encoder (`amr_ncbi_preprocessor.json`, verified `9/9`).

## 3. Pilot Study Design and Minimum Sample Sizes

| Dimension | Minimum Requirement | Rationale |
| --- | --- | --- |
| Sites | At least 2 Kenyan Level 5 or Level 6 facilities (e.g., 1 referral hospital + 1 county teaching hospital) | Prevents overfitting to a single laboratory or ward case mix |
| Prospective Duration | 12 weeks minimum silent shadow run | Captures workflow friction, downtime events, and reagent stockouts |
| Total Human Diagnostic Isolates | >= 500 unique first-per-patient clinical isolates with confirmed AST | Sufficient power for overall calibration and subgroup checks |
| Per-Species Minimum | >= 60 confirmed isolates per target pathogen (*K. pneumoniae*, *E. coli*, *S. aureus*, *P. aeruginosa*, *A. baumannii*, *Salmonella enterica*) | Required to compute reliable within-species AUROC and confidence intervals |
| Split Strategy | Strict temporal split (Weeks 1-8 recalibration/tuning, Weeks 9-12 locked holdout evaluation) | Prevents optimistic leakage across concurrent ward outbreaks |
| De-duplication | First isolate per patient per organism per 30-day episode (`isolate_eligibility='diagnostic'`) | Matches WHO GLASS surveillance and clinical decision timing |

Separate Human, Animal, and Environment isolates during all clinical evaluations. Veterinary and wastewater samples must never dilute human clinical performance metrics.

## 4. Statistical Acceptance Gates (Locked Holdout Set)

No pathogen-drug pair may exit shadow mode unless every gate below is met on the locked Weeks 9-12 local holdout:

| Metric | Minimum Gate | Action if Missed |
| --- | --- | --- |
| Within-species AUROC (MDR and WISCA) | >= 0.70 (lower 95% CI >= 0.62) | Suppress output (`suppressed_low_auroc`) and rely on local antibiogram |
| Calibration Slope | 0.85 to 1.15 | Apply Platt scaling or isotonic recalibration on local Weeks 1-8 split |
| Calibration-in-the-Large (Intercept) | -0.25 to +0.25 | Recalibrate baseline log-odds to facility prevalence |
| Expected Calibration Error (ECE) | <= 0.08 | Hold in shadow mode until recalibrated |
| Conformal 90% Empirical Coverage | 87% to 95% on holdout | Recompute local non-conformity quantile `q_90` |
| Out-of-Distribution (OOD) Abstention | Flagged whenever site/specimen/species falls outside training support | Display caution badge and withhold numeric recommendation |
| Pre-Existing Hard Suppression | *Acinetobacter baumannii* + Piperacillin-Tazobactam remains suppressed (`within_species_auroc: 0.457`) | Do not re-enable without fresh local validation >= 0.70 AUROC |
| Caution Flagged Pair | *Klebsiella pneumoniae* + Ceftriaxone remains flagged (`within_species_auroc: 0.559`) | Keep caution warning until locally validated |

## 5. Staged Rollout and Safety Stop-Rules

### Stage 0: Silent Shadow Mode (Current)
- Clinicians never see shadow scores in prescribing screens; outputs are logged strictly for retrospective comparison against finalized AST.

### Stage 1: Supervised Stewardship Review (Weeks 13-20 after passing Section 4)
- Visible only to the Antimicrobial Stewardship (AMS) pharmacist, infectious disease lead, and consultant microbiologist during daily ward rounds.
- Every discrepancy between model risk tier and confirmed AST is logged with root-cause notes using the optimistic-concurrency outcome endpoint.

### Stage 2: Guardrailed Clinician Decision Support
- Shown strictly as adjunctive risk context alongside the facility cumulative antibiogram, never as an automated prescription.
- Mandatory clinician override and reason capture when therapy diverges from stewardship guidance.

### Automatic Stop-Rules (Immediate Revert to Stage 0)
Trigger immediate pause and Clinical Safety Officer review if any occur:
- Any patient safety incident linked to delayed escalation or inappropriate de-escalation.
- Rolling 30-day within-species AUROC drops below 0.65 on any active pathogen.
- Conformal 90% coverage drops below 82% for two consecutive weeks.
- Two or more unresolved `CONFLICT_STALE_RECORD` reconciliation discrepancies in a single shift.
- Any reagent stockout disabling confirmatory AST for > 72 hours without documented escalation.

## 6. Go-Live Sign-Off Record

| Role | Name / License | Facility | Decision | Date |
| --- | --- | --- | --- | --- |
| Principal Investigator / Clinical Safety Officer | Pending | Pending | Pending | Pending |
| Consultant Medical Microbiologist | Pending | Pending | Pending | Pending |
| Antimicrobial Stewardship Pharmacist Lead | Pending | Pending | Pending | Pending |
| Facility Data Protection Officer (DPO) | Pending | Pending | Pending | Pending |
| Platform Engineering Lead | Pending | Pending | Pending | Pending |
