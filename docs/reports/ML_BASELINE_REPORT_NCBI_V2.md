# Technical Retraining Report: Portable NCBI Surveillance AMR Model (`amr-ncbi-xgb-portable-v2`)

**Status:** Shadow-mode baseline only (`clinical_ready: false`)  
**Trained At:** `2026-12-31T16:12:45.789853+00:00`  
**Pipeline Script:** `ml/scripts/retrain_ncbi_v2_pipeline.py`  
**Frozen `v1` Baseline:** `ml/artifacts/ncbi_v1/` (untouched, 9/9 SHA-256 verified)  
**Model Card:** `ml/artifacts/ncbi_v2/amr_ncbi_model_card_v2.json`  
**Preprocessor Artifact:** `ml/artifacts/ncbi_v2/amr_ncbi_preprocessor_v2.json` (SHA-256 verified: `98e994516e02916d347bddbd0a0d42e24c4deadf5b62d72b74b645c84e9b128f`)  
**Primary Binary Artifact:** `ml/artifacts/ncbi_v2/amr_ncbi_mdr_portable_v2.ubj` (`301,629` bytes, SHA-256 verified & pushed in commit `609674f`: `271aeaa1aa96fcbd8d90c9d04e6b91ff624dfa162d764fdbc2ab88dd7ce12292`)

---

## 1. Executive Summary

Removing `collection_year` (and `country`) in `v2` improved forward temporal generalization substantially over `v1`, lifting within-pathogen temporal holdout AUROC from **`0.705` to `0.7539`** (`+0.049`, crossing the `>= 0.75` shadow gate) and cutting temporal Brier (`0.2442 -> 0.2119`) and ECE (`0.1881 -> 0.1277`). Expectedly, cross-sectional CV AUROC dipped modestly (`0.842 -> 0.815`) because the model can no longer exploit `collection_year` as a shortcut.

However, **four honest limitations keep `v2` strictly non-clinical (`clinical_ready: false`)**:

1. **Temporal calibration still fails `< 0.05`:** Raw temporal ECE is **`0.1277`**, and the pipeline's rolling isotonic recalibrator **worsened** it to **`0.1985`** under prevalence shift.
2. **Metadata ceiling (`13,154` exact feature duplicates):** Out of `13,343` unique BioSamples, only **~189** distinct `(taxgroup, sector, epi_type, spec_grp, host_grp, mdr_label)` combinations exist. Public NCBI metadata cannot separate individual patients without bedside clinical covariates.
3. **Two priority pathogens fail the `>= 0.65` per-pathogen shadow gate:** *Acinetobacter baumannii* (`0.5656`, 95% CI `[0.4885, 0.6395]`) and *Salmonella enterica* (`0.5808`, 95% CI `[0.563, 0.5991]`).
4. **High abstention for Mondrian 90% coverage:** All 6 pathogens hit `90.28%–90.86%` empirical coverage, but 4 of 6 exceed the `< 25%` shadow abstention gate (*P. aeruginosa* `45.37%`, *S. enterica* `42.03%`, *E. coli/Shigella* `36.05%`, *K. pneumoniae* `27.87%`).

---

## 2. Overall Comparison: `v1` (Frozen) vs. `v2` (No `collection_year`)

| Metric | `v1` (`amr-ncbi-xgb-portable-v1`) | `v2` (`amr-ncbi-xgb-portable-v2`) | Delta | Shadow Gate |
| --- | ---: | ---: | ---: | --- |
| Cohort size | `13,345` | `13,343` | `-2` | — |
| Portable features | 6 (`+ collection_year`, 27 OHE/num) | 5 (`no year`, 26 OHE) | `-1` | — |
| Forbidden post-AST fields used | `false` | `false` | — | `false` |
| CV AUROC (95% CI) | `0.842 +/- 0.007` | `0.815` (`[0.8067, 0.8232]`) | `-0.027` | — |
| CV AUPRC (95% CI) | `0.746` | `0.6996` (`[0.6855, 0.7142]`) | `-0.046` | — |
| CV Brier | `0.1339` | `0.1454` | `+0.0115` | — |
| CV ECE | `0.0243` | `0.0094` | **`-0.0149`** | `< 0.05` (Pass) |
| **Temporal holdout AUROC (raw, `n=2,671`)** | `0.705` | **`0.7539`** | **`+0.0489`** | `>= 0.75` (Pass) |
| Temporal holdout AUPRC (raw) | n/r | `0.6244` | — | — |
| Temporal holdout Brier (raw) | `0.2442` | **`0.2119`** | **`-0.0323`** | — |
| Temporal holdout ECE (raw) | `0.1881` | **`0.1277`** | **`-0.0604`** | `< 0.05` (Fail) |
| Temporal holdout AUROC (isotonic) | n/a | `0.7449` | `-0.0090` vs raw | — |
| Temporal holdout Brier (isotonic) | n/a | `0.2367` | `+0.0248` vs raw | — |
| Temporal holdout ECE (isotonic) | n/a | **`0.1985`** | **`+0.0708` vs raw** | `< 0.05` (Fail) |

*Note:* The 2-row difference (`13,345` vs. `13,343`) reflects the *A. baumannii* cohort (`569` in `v1` vs. `567` in `v2`).

---

## 3. Per-Pathogen Performance & Mondrian Conformal Coverage (`v2`)

| Taxgroup | `n` | `v1` AUROC | `v2` AUROC (95% CI) | AUPRC | `v2` ECE (raw)* | Gate (`>= 0.65`) | Mondrian `q_90` | Coverage | Abstention % |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| *Acinetobacter baumannii* | 567 | 0.669 | **`0.5656`** `[0.4885, 0.6395]` | 0.8763 | 0.0169 | **FAIL** | 0.8531 | 90.48% | 23.81% |
| *E.coli and Shigella* | 5,362 | 0.838 | `0.7883` `[0.7759, 0.8016]` | 0.6192 | 0.0168 | PASS | 0.6893 | 90.68% | 36.05% |
| *Klebsiella pneumoniae* | 940 | 0.840 | `0.7374` `[0.6964, 0.7774]` | 0.8702 | 0.0290 | PASS | 0.7434 | 90.64% | 27.87% |
| *Pseudomonas aeruginosa* | 432 | 0.769 | `0.7071` `[0.6535, 0.7562]` | 0.7908 | 0.0309 | PASS | 0.7438 | 90.28% | 45.37% |
| *Salmonella enterica* | 4,968 | 0.620 | **`0.5808`** `[0.5630, 0.5991]` | 0.2304 | 0.0027 | **FAIL** | 0.7727 | 90.86% | 42.03% |
| *Staphylococcus aureus* | 1,074 | 0.688 | `0.6651` `[0.6022, 0.7224]` | 0.2012 | 0.0047 | PASS (borderline CI) | 0.4454 | 90.41% | 0.00% |

\*Always report **`ece_raw`** — see Section 4.

### Decision-Curve Net Benefit (Threshold `t = 0.2` to `0.6`)

| Taxgroup | `0.2` | `0.3` | `0.4` | `0.5` | `0.6` |
| --- | ---: | ---: | ---: | ---: | ---: |
| *Acinetobacter baumannii* | 0.8289 | 0.8068 | 0.7778 | 0.7372 | 0.6764 |
| *E.coli and Shigella* | 0.1682 | 0.1174 | 0.0814 | 0.0584 | 0.0427 |
| *Klebsiella pneumoniae* | 0.7210 | 0.6922 | 0.6539 | 0.6032 | 0.5144 |
| *Pseudomonas aeruginosa* | 0.5891 | 0.5304 | 0.4583 | 0.3958 | 0.3461 |
| *Salmonella enterica* | 0.0229 | 0.0014 | -0.0001 | 0.0000 | 0.0000 |
| *Staphylococcus aureus* | 0.0161 | 0.0102 | 0.0025 | 0.0000 | 0.0000 |

---

## 4. Pipeline Findings (`ml/scripts/retrain_ncbi_v2_pipeline.py`)

Two calibration bugs in the `v2` run script were identified from this run and subsequently fixed in `ml/scripts/retrain_ncbi_v2_pipeline.py` (without modifying the archived `v2` artifacts in `ml/artifacts/ncbi_v2/`):

1. **In-sample overfit `ece_isotonic: 0.0` (original run):** `IsotonicRegression` was fit on `(p_oof, p_y)` and evaluated on the exact same `p_oof` array, forcing `ece_isotonic` to `0.0` for all 6 pathogens. Treat `ece_isotonic` in the archived `v2` model card as invalid; use **`ece_raw`** (`0.0027–0.0309`). The updated script now evaluates both `ece_platt_oof` and `ece_isotonic_oof` via out-of-fold `GroupKFold`.
2. **Temporal isotonic degraded calibration (original run):** Fitting isotonic regression on an in-sample global tail of the training window and applying it to a prevalence-shifted test window increased ECE (`0.1277 -> 0.1985`), increased Brier (`0.2119 -> 0.2367`), and lowered AUROC (`0.7539 -> 0.7449`). The updated script uses a **leak-free within-pathogen calibration split** (`cal_window_in_sample: false`) and compares **intercept-shift**, **L2-regularized Platt scaling**, and **isotonic regression** side by side.

---

## 5. Artifact Verification Status

| Artifact | SHA-256 | Status |
| --- | --- | --- |
| `ml/artifacts/ncbi_v2/amr_ncbi_model_card_v2.json` | — | Verified & pushed (`609674f`) |
| `ml/artifacts/ncbi_v2/amr_ncbi_preprocessor_v2.json` | `98e994516e02916d347bddbd0a0d42e24c4deadf5b62d72b74b645c84e9b128f` | Verified & pushed (`609674f`) |
| `ml/artifacts/ncbi_v2/amr_ncbi_mdr_portable_v2.ubj` | `271aeaa1aa96fcbd8d90c9d04e6b91ff624dfa162d764fdbc2ab88dd7ce12292` | Verified & pushed (`609674f`) |

---

## 6. Recommended Next Steps

1. Keep `ml/artifacts/ncbi_v1/` frozen as the active shadow runtime baseline (it retains the 6 WISCA per-drug models); keep `ml/artifacts/ncbi_v2/` archived as the no-year benchmark.
2. Proceed with ODPC/DPA/IRB approvals and partner outreach to collect `>= 100` paired Kenyan clinical isolates with bedside pre-AST covariates (age, ward/ICU, hospital-onset `>48h`, prior antibiotics, devices) — public NCBI metadata alone has hit its ceiling (`13,154 / 13,343` duplicate rows).
3. Use the updated `ml/scripts/retrain_ncbi_v2_pipeline.py` (with out-of-fold Platt/intercept calibration) when retraining on the real Kenyan dataset.
