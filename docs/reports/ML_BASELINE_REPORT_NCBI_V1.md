# Technical Baseline Report: Portable NCBI Surveillance AMR Model (`amr-ncbi-xgb-portable-v1`)

**Status:** Shadow-mode baseline only (`clinical_ready: false`)  
**Deployment Mode:** `shadow_only_requires_local_clinical_recalibration`  
**Trained At:** `2026-12-27T19:55:41.644035+00:00`  
**Data Source:** Google BigQuery `ncbi-pathogen-detect.pdbrowser.isolates` (`AST_phenotypes`)  
**Primary Artifact:** `amr_ncbi_mdr_portable.ubj`  
**Primary Artifact SHA-256:** `76cf71fe15fdf901ffdc6932cf82c05029c59829ff6282d4a66cdb6b2e6a0bd0`  
**Reproducible Notebook:** `ml/notebooks/amr_ncbi_portable_v1.ipynb`  
**Model Card:** `ml/artifacts/ncbi_v1/amr_ncbi_model_card.json`

---

## 1. Executive Summary

This report documents the first real-data antimicrobial resistance (AMR) machine-learning baseline trained for AMR Nexus on public NCBI Pathogen Detection isolate records with phenotypic antimicrobial susceptibility testing (AST) results. The suite consists of a portable XGBoost multidrug-resistance (MDR) classifier, a split-conformal prediction layer at 90% nominal coverage, an Isolation Forest out-of-distribution (OOD) detector, and six per-drug WISCA susceptibility models.

Across a filtered cohort of `13,345` isolates (`30.7%` MDR overall), the portable MDR model (excluding country identifiers) achieved **5-fold stratified CV AUROC = 0.842 +/- 0.007**, **Brier score = 0.1339**, and **ECE = 0.0243**. Removing `country_grp` reduced CV AUROC by only `0.013` compared with the country-aware model (`0.855 +/- 0.007`), confirming that most cross-sectional signal comes from organism taxonomy, specimen source, host, and collection year rather than memorized geographic labels.

However, three critical validation findings keep this model strictly **non-clinical**:

1. **Temporal distribution shift:** On a strict within-pathogen chronological holdout (`n = 2,671`), portable MDR AUROC dropped from `0.842` to **`0.705`**, and calibration degraded sharply (**ECE = 0.1881**, **Brier = 0.2442**) as MDR prevalence rose from `28.7%` in training to `38.6%` in testing.
2. **Severe regional underrepresentation and bias:** Only **3** Kenyan isolates with AST phenotypes appeared in the NCBI query, and all African isolates combined (`n = 369`) exhibited **90.0% MDR** (`332` MDR vs. `37` Non-MDR) compared with **29.0% MDR** outside Africa (`n = 12,976`).
3. **Species-prior inflation in pooled WISCA scores:** High pooled AUROCs (up to `0.968` for Meropenem) mask weaker within-species discrimination. In particular, **Ceftriaxone in *Klebsiella pneumoniae* scored AUROC = 0.559**, and **Piperacillin-Tazobactam in *Acinetobacter baumannii* scored AUROC = 0.457** (worse than random).

---

## 2. Dataset and Cohort Construction

The extraction queried six priority bacterial groups from `ncbi-pathogen-detect.pdbrowser.isolates` where `AST_phenotypes` was populated (`28,184` raw isolates total, including `378` from Africa). Isolates were retained if tested across at least `3` distinct antimicrobial classes. To preserve African representation while keeping training tractable, all qualifying African isolates were kept alongside a reproducible `50%` sample of non-African isolates, yielding a final modeling cohort of **`13,345` isolates**.

| Taxgroup | Raw AST Total | Raw Africa | Final Cohort `n` | Cohort MDR % |
| --- | ---: | ---: | ---: | ---: |
| *E.coli and Shigella* | 11,106 | 79 | 5,362 | 29.1% |
| *Salmonella enterica* | 9,976 | 14 | 4,968 | 18.9% |
| *Staphylococcus aureus* | 2,314 | 0 | 1,074 | 8.8% |
| *Klebsiella pneumoniae* | 2,642 | 240 | 940 | 76.4% |
| *Acinetobacter baumannii* | 1,166 | 10 | 569 | 86.1% |
| *Pseudomonas aeruginosa* | 980 | 35 | 432 | 67.1% |
| **Total** | **28,184** | **378** | **13,345** | **30.7%** |

### Kenya-Specific Data Gap

Querying Kenya alone returned only **3 BioSamples** with AST phenotypes (`SAMN51434932`, `SAMN51434933`, and `SAMN51434934`), all *Pseudomonas aeruginosa* isolates collected in 2019 (`66.7%` MDR). A Kenya-only clinical model cannot be trained on public NCBI AST data alone.

### Africa Selection Bias

| Subset | Isolates `n` | MDR Count | Non-MDR Count | MDR % |
| --- | ---: | ---: | ---: | ---: |
| Africa | 369 | 332 | 37 | **90.0%** |
| Non-Africa | 12,976 | 3,763 (approx.) | 9,213 (approx.) | **29.0%** |

Public genomic repositories disproportionately accept outbreak investigations, carbapenem-resistant referrals, and tertiary-hospital surveillance isolates from African laboratories. Using raw NCBI African MDR rates directly as a local hospital prior would systematically overestimate resistance and encourage unnecessary broad-spectrum prescribing.

---

## 3. Feature Set, Target Definition, and Leakage Controls

### Portable Pre-AST Features (6 Fields)

The portable model (`amr-ncbi-xgb-portable-v1`) uses only pre-AST isolate metadata available prior to laboratory susceptibility readout:

- `taxgroup`: Pathogen group (6 categories: `Acinetobacter baumannii`, `E.coli and Shigella`, `Klebsiella pneumoniae`, `Pseudomonas aeruginosa`, `Salmonella enterica`, `Staphylococcus aureus`)
- `sector`: Broad surveillance sector (`Animal`, `Environment`, `Human`)
- `epi_type`: Normalized epidemiological type (`clinical`, `environmental/other`, `unknown`)
- `spec_grp`: Grouped isolation source (`blood`, `dairy`, `environment`, `meat_poultry`, `other`, `respiratory`, `stool_gut`, `urine`, `wound_swab`)
- `host_grp`: Grouped host (`cattle`, `human`, `other_or_unknown`, `poultry`, `swine`)
- `collection_year`: Numeric collection year clipped to `[2000, 2026]` (column 27 alongside 26 one-hot columns)

### Excluded Post-AST and Bedside Features

- **Leakage prevention (`forbidden_post_ast_fields_used: false`):** All phenotypic and genotypic resistance columns (`AST_phenotypes`, `amr_genotypes`, `amr_genotypes_core`, `stress_genotypes`, `virulence_genotypes`, MICs, disk zones) are strictly excluded from the feature matrix and checked via assertion in Cell 3 of the reproducible notebook.
- **Absent clinical covariates:** The full AMR Nexus target schema specifies bedside pre-AST fields that do not exist in public NCBI metadata, including patient age, sex, ward/ICU admission, hospital-onset duration (`>48h`), prior antibiotic exposure and days, indwelling devices, comorbidities, and local unit antibiogram rates.

### Provisional MDR Label

MDR is defined provisionally as **non-susceptible in >= 3 distinct antimicrobial classes**, matching `amr_ncbi_model_card.json`. Before formal publication or clinical evaluation, this heuristic mapping must be reconciled against the formal species-specific Magiorakos et al. criteria (accounting for intrinsic resistance rules, such as *P. aeruginosa* and *K. pneumoniae* intrinsic resistance tables).

---

## 4. Validation Methodology and Key Fixes

Early exploratory splits uncovered two subtle evaluation flaws that were fixed before locking the baseline:

1. **Global chronological split distorted species composition:** Splitting the full dataset purely by date put `28.8%` *S. aureus* in the test window with almost none in training, and put `5.9%` *A. baumannii* in training with almost none in test, while overall MDR swung from `31.0%` to `20.3%` to `37.2%`. This was replaced by **within-pathogen chronological holdout** (holding out the newest `20%` of each species independently) alongside **5-fold stratified cross-validation**.
2. **Tied collection dates caused unstable shuffles:** Sorting only on `collection_dt` allowed arbitrary tie-breaking on identical dates/years, swinging overall AUROC between `0.815` and `0.878` and the African subset between `0.486` and `0.674`. All sorts now use a deterministic tie-break on `["collection_dt", "biosample_acc"]`.

---

## 5. MDR Model Results

### Country Ablation and Temporal Holdout

| Evaluation Regime | Feature Set | AUROC | AUPRC | Brier | ECE |
| --- | --- | ---: | ---: | ---: | ---: |
| 5-Fold Stratified CV | With `country_grp` | `0.855 +/- 0.007` | `0.772` | `0.1283` | `0.0231` |
| 5-Fold Stratified CV | **Portable (no country)** | **`0.842 +/- 0.007`** | **`0.746`** | **`0.1339`** | **`0.0243`** |
| Within-Pathogen Temporal Holdout (`n = 2,671`) | **Portable (no country)** | **`0.705`** | n/r | **`0.2442`** | **`0.1881`** |

*Note:* The earlier CV run also reported fold standard deviations of `Brier +/- 0.0033` and `ECE +/- 0.0049` (with country) and `Brier +/- 0.0033` and `ECE +/- 0.0063` (portable). In the temporal holdout, MDR prevalence increased from `28.7%` (train) to `38.6%` (test), driving miscalibration (`ECE = 0.1881`).

### Split-Conformal Uncertainty (`alpha = 0.10`)

- **Quantile threshold (`q_90`):** `0.759`
- **Out-of-fold abstention rate (set size != 1):** `22.8%`

Roughly one in five isolates lacks sufficient certainty for a single-label prediction under 90% nominal coverage and should trigger abstention/clinical review rather than an overconfident label.

### Per-Pathogen 5-Fold OOF Audit

| Taxgroup | `n` | MDR % | Portable AUROC | Portable ECE | With-Country AUROC | With-Country ECE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| *Acinetobacter baumannii* | 569 | 86.1% | 0.669 | 0.0218 | 0.787 | 0.0495 |
| *E.coli and Shigella* | 5,362 | 29.1% | 0.838 | 0.0323 | 0.870 | 0.0287 |
| *Klebsiella pneumoniae* | 940 | 76.4% | 0.840 | 0.0535 | 0.837 | 0.0472 |
| *Pseudomonas aeruginosa* | 432 | 67.1% | 0.769 | 0.1283 | 0.738 | 0.1024 |
| *Salmonella enterica* | 4,968 | 18.9% | 0.620 | 0.0135 | 0.622 | 0.0118 |
| *Staphylococcus aureus* | 1,074 | 8.8% | 0.688 | 0.0042 | 0.735 | 0.0082 |

Performance varies substantially by organism. *K. pneumoniae* (`0.840`) and *E. coli/Shigella* (`0.838`) carry usable metadata separation, whereas *S. enterica* (`0.620`), *A. baumannii* (`0.669`), and *S. aureus* (`0.688`) remain weak without clinical or exposure history. *A. baumannii* benefited most from `country_grp` (`+0.118` AUROC), reflecting strong country-level submission clustering rather than portable biological signal. *P. aeruginosa* showed notable miscalibration (`ECE = 0.1283`).

### Diagnostic Plots and SHAP Feature Attribution

The high-resolution figures below are exported directly from the verified 5-fold out-of-fold (OOF) Colab run for the portable XGBoost MDR model (`amr-ncbi-xgb-portable-v1`). Machine-readable run metrics are tracked in `docs/reports/metrics_summary.json`.

![5-Fold OOF ROC Curve for Portable XGBoost MDR Model](figures/roc_curve_portable_xgb.png)

*Figure 1: 5-fold out-of-fold ROC curve for the portable XGBoost model (`AUROC = 0.842`). Note that strong cross-sectional discrimination reflects pooled species separation and drops to `0.705` on the within-pathogen temporal holdout.*

![5-Fold OOF Calibration Reliability Diagram](figures/calibration_portable_xgb.png)

*Figure 2: 5-fold out-of-fold calibration reliability curve (`ECE = 0.0243`, uniform 10-bin curve). Predictions track the diagonal closely in-distribution, with a mild upward offset between `0.30` and `0.85` (slightly underpredicting observed MDR rates in the middle-high risk band). Together with `Split-Conformal (90% target) -> q = 0.7590`, this yields a `22.8%` abstention rate where uncertain predictions return `{Non-MDR, MDR}` rather than forcing a single label.*

![SHAP Feature Importance Summary for Portable XGBoost MDR Model](figures/shap_summary_portable_xgb.png)

*Figure 3: Full top-15 SHAP beeswarm summary of MDR log-odds drivers (red = high/present, blue = low/absent). `num__collection_year` ranks first overall with strong bidirectional variance, which helps explain the sensitivity seen on the temporal holdout (`AUROC = 0.705`, `ECE = 0.1881`). Presence of `Klebsiella pneumoniae`, `Acinetobacter baumannii`, `sector_Human`, and `spec_grp_blood` pushes predicted MDR risk up, while `Staphylococcus aureus`, `Salmonella enterica`, `sector_Environment`, `epi_type_environmental/other`, and `spec_grp_urine` shift predictions lower. The positive tail on `spec_grp_other` likely reflects incomplete metadata and referral bias in public NCBI submissions rather than intrinsic biology.*

---

## 6. WISCA Per-Drug Susceptibility Results

Six binary XGBoost classifiers estimate susceptibility probability (`P(S)`) for key empiric antibiotics. Both the exported model card metrics (`amr_ncbi_model_card.json`) and the clean 9-cell rerun with within-species stratification are reported below for complete transparency.

### Exported Model Card (`amr_ncbi_model_card.json`)

| Antibiotic | `n` | % Susceptible | Pooled CV AUROC | Brier | ECE | Artifact |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Ceftriaxone | 9,579 | 74.4% | 0.875 | 0.1041 | 0.0169 | `wisca_ceftriaxone.ubj` |
| Ciprofloxacin | 11,232 | 75.7% | 0.903 | 0.1014 | 0.0192 | `wisca_ciprofloxacin.ubj` |
| Gentamicin | 11,640 | 78.1% | 0.781 | 0.1298 | 0.0111 | `wisca_gentamicin.ubj` |
| Amikacin | 5,033 | 87.4% | 0.916 | 0.0734 | 0.0079 | `wisca_amikacin.ubj` |
| Meropenem | 7,192 | 87.7% | 0.968 | 0.0467 | 0.0114 | `wisca_meropenem.ubj` |
| Piperacillin-Tazobactam | 2,541 | 65.7% | 0.910 | 0.1075 | 0.0161 | `wisca_piperacillin_tazobactam.ubj` |

### Clean 9-Cell Rerun: Pooled vs. Within-Species AUROC

| Antibiotic | Pooled AUROC | ECE | *E. coli* / *Shigella* | *K. pneumoniae* | *A. baumannii* | *P. aeruginosa* |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ceftriaxone | 0.875 | 0.0169 | 0.896 | **0.559 (Caution)** | 0.609 | n/a |
| Ciprofloxacin | 0.903 | 0.0192 | 0.875 | 0.696 | 0.622 | 0.710 |
| Gentamicin | 0.781 | 0.0111 | 0.684 | 0.643 | 0.682 | 0.724 |
| Amikacin | 0.916 | 0.0079 | 0.816 | 0.661 | 0.695 | 0.658 |
| Meropenem | 0.968 | 0.0114 | 0.946 | 0.745 | 0.780 | 0.621 |
| Piperacillin-Tazobactam | 0.910 | 0.0161 | 0.825 | 0.676 | **0.457 (Suppress)** | 0.634 |

**Interpretation:** Pooled WISCA scores appear strong largely because the model separates inherently susceptible organisms (e.g., most *E. coli*/*Salmonella*) from heavily resistant hospital organisms (*A. baumannii*, *K. pneumoniae*). Once species is already known, discrimination drops materially for non-fermenters and *K. pneumoniae*. Before any shadow-to-clinical transition, enforce per-species minimum AUROC gates and suppress **Piperacillin-Tazobactam for *A. baumannii* (`0.457`)** and flag **Ceftriaxone for *K. pneumoniae* (`0.559`)**.

---

## 7. End-to-End Inference Smoke Test

Reloading the exported `.ubj` and `.joblib` artifacts from disk verified inference integrity on a synthetic clinical query (`taxgroup = "Klebsiella pneumoniae"`, `sector = "human_clinical"`, `epi_type = "clinical"`, `spec_grp = "blood"`, `host_grp = "human"`, `collection_year = 2025`). Runtime shadow inference in `backend/ml/ncbi_shadow.py` now uses the zero-pickle `amr_ncbi_preprocessor.json` export (`27` columns, SHA-256 `df1cce4554021db5...`):

```json
{
  "mdr_probability": 0.779,
  "conformal_set_90": ["MDR"],
  "abstain": false,
  "ood_warning": false,
  "wisca_pct_susceptible": {
    "Ceftriaxone": 8.0,
    "Ciprofloxacin": 27.5,
    "Gentamicin": 31.4,
    "Amikacin": 79.6,
    "Meropenem": 58.9,
    "Piperacillin-Tazobactam": 41.8
  }
}
```

The smoke test confirms pipeline serialization and execution consistency, **not** clinical accuracy for a real blood-culture patient in Kenya.

---

## 8. Limitations and Risks

1. **Missing patient-level covariates:** Age, prior antibiotic use, ICU exposure, ward, and hospital-onset timing drive individual MDR risk more strongly than submission metadata.
2. **Severe Kenyan/African data sparsity and bias:** Only 3 Kenyan AST isolates and 369 African isolates (`90.0%` MDR) exist in this extraction.
3. **Temporal drift:** Holdout AUROC (`0.705`) and ECE (`0.1881`) demonstrate that static metadata models lose calibration over time and require rolling recalibration.
4. **Provisional MDR labeling:** Needs formal alignment with Magiorakos et al. intrinsic resistance rules per organism.
5. **Within-species WISCA weaknesses:** Pooled metrics overstate discrimination; species-drug pairs below threshold (e.g., *A. baumannii* Piperacillin-Tazobactam `0.457`, *K. pneumoniae* Ceftriaxone `0.559`) must be gated out.
6. **Artifact integrity and provenance:** All 9 artifacts (7 `.ubj` XGBoost models, zero-pickle `amr_ncbi_preprocessor.json`, and retained reference `amr_ncbi_preprocessors.joblib`) are committed under `ml/artifacts/ncbi_v1/` and SHA-256 verified against `amr_ncbi_model_card.json` at load time and via `ml/scripts/update_metrics_summary.py`.

---

## 9. Roadmap to Clinical Readiness

1. **Local Kenyan hospital dataset ingestion:** Collect de-identified, ethics-approved retrospective WHONET/LIS isolate records (including full susceptible, intermediate, and resistant panels) with pre-AST clinical covariates across participating counties (`OQ-3`).
2. **Formal antimicrobial class rules:** Replace provisional MDR counting with validated Magiorakos et al. intrinsic-resistance-aware criteria per organism.
3. **Rolling recalibration and drift monitoring:** Apply temperature/Platt/isotonic recalibration on recent local windows and trigger alerts when rolling prevalence or ECE crosses governance thresholds (`OQ-6`).
4. **Per-species WISCA gating:** Surface WISCA estimates only for species-drug cells meeting validated local AUROC and calibration floors; suppress weak pairs and require explicit abstention outside conformal certainty.
5. **Prospective silent-mode trial and clinical sign-off:** Run shadow-mode evaluation alongside infectious disease and microbiology leads with audited clinician override workflows before approving any patient-facing guidance (`OQ-7`).

---

## 10. Relationship to Built-In Pre-AST Engine (`amr-xgb-empiric-ke-v4.1`)

Alongside this frozen NCBI real-data shadow baseline (`amr-ncbi-xgb-portable-v1`), the backend includes a separate pure-Python pre-AST engine (`amr-xgb-empiric-ke-v4.1`) implemented in `backend/ml/xgboost_engine.py`, `backend/ml/predictor.py`, and `backend/ml/train_model.py`.

**Recorded repository artifact metadata (`backend/ml/model_artifact.json`):**

| Field | Value |
| --- | --- |
| `model_id` | `amr-xgb-empiric-ke-v4.1` |
| `model_scope` | `empiric_pre_ast` |
| `cohort_size` | `2,400` (`train_size: 1,920`, `validation_size: 480`) |
| `local_confirmed_used` | `0` |
| `curation_meta.real_confirmed_used` | `0` |
| `curation_meta.synthetic_prior_weight` | `1.0` |
| `split_strategy` | `patient_grouped_forward_temporal` |
| Holdout `AUROC` (95% CI) | `0.810` (`0.773 - 0.848`) |
| Holdout `AUPRC` | `0.868` |
| Holdout `Brier` / `ECE` | `0.1738` / `0.0415` |
| `ipw_auroc` / `ipw_brier_score` | `0.776` / `0.1919` |
| `spatial_cv_auroc` | `0.837` |
| `calibration_slope` / `calibration_intercept` | `1.064` / `-0.012` |
| `net_benefit` | `0.3125` |
| `conformal_calibration` (`alpha=0.10`, target `0.90`) | `q_complete: 0.6696`, `q_incomplete: 0.6944`, empirical coverage `0.902`, abstention `41.9%` |

**Validation status & intended use:** Because `real_confirmed_used: 0` (`synthetic_prior_weight: 1.0`), `amr-xgb-empiric-ke-v4.1` is strictly a **synthetic-prior demonstration / workflow-readiness engine**, not a clinically validated hospital model. Missing or incompatible `model_artifact.json` now fails closed with `HTTP 503 MODEL_UNAVAILABLE` (no auto-training on the serving path). Prospective local validation against confirmed laboratory AST outcomes must run via `backend/scripts/validate_shadow_vs_lab.py` before any clinical decision-support transition.

