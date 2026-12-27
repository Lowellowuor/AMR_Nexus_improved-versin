# Latest Verified Baseline Metrics

This file is regenerated automatically by `ml/scripts/update_metrics_summary.py`.

- **Model ID:** `amr-ncbi-xgb-portable-v1`
- **Scope:** `surveillance_metadata_baseline`
- **Deployment Mode:** `shadow_only_requires_local_clinical_recalibration`
- **Clinical Ready:** `false`
- **Trained At:** `2026-12-27T19:55:41.644035+00:00`
- **Cohort Size:** `13345` (MDR: `30.7%`)
- **Africa Subset:** `n=369` (MDR: `90.0%`)
- **Primary Binary Check:** `amr_ncbi_mdr_portable.ubj` verified (`76cf71fe15fd...`)

## Portable MDR 5-Fold CV

| Metric | Value |
| --- | ---: |
| AUROC | 0.842 +/- 0.007 |
| Brier | 0.1339 |
| ECE | 0.0243 |
| Conformal `q_90` | 0.759 |
| OOF Abstention | 22.8% |

## Temporal Holdout (Portable)

| Metric | Value |
| --- | ---: |
| Test `n` | 2671 |
| Train MDR % | 28.7% |
| Test MDR % | 38.6% |
| AUROC | 0.705 |
| Brier | 0.2442 |
| ECE | 0.1881 |

## WISCA Per-Drug Models (Model Card)

| Antibiotic | `n` | % Susceptible | Pooled AUROC | Brier | ECE |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ceftriaxone | 9579 | 74.4% | 0.875 | 0.1041 | 0.0169 |
| Ciprofloxacin | 11232 | 75.7% | 0.903 | 0.1014 | 0.0192 |
| Gentamicin | 11640 | 78.1% | 0.781 | 0.1298 | 0.0111 |
| Amikacin | 5033 | 87.4% | 0.916 | 0.0734 | 0.0079 |
| Meropenem | 7192 | 87.7% | 0.968 | 0.0467 | 0.0114 |
| Piperacillin-Tazobactam | 2541 | 65.7% | 0.91 | 0.1075 | 0.0161 |
