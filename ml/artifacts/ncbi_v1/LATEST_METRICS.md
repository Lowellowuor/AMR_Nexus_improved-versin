# Latest Verified Baseline Metrics

This file is regenerated automatically by `ml/scripts/update_metrics_summary.py`.

- **Model ID:** `amr-ncbi-xgb-portable-v1`
- **Scope:** `surveillance_metadata_baseline`
- **Deployment Mode:** `shadow_only_requires_local_clinical_recalibration`
- **Clinical Ready:** `false`
- **Trained At:** `2026-12-27T19:25:51.278647+00:00`
- **Cohort Size:** `13345` (MDR: `30.7%`)
- **Africa Subset:** `n=369` (MDR: `90.0%`)
- **Primary Binary Check:** `amr_ncbi_mdr_portable.ubj` not present in repo (expected SHA-256: `76cf71fe15fdf901ffdc6932cf82c05029c59829ff6282d4a66cdb6b2e6a0bd0`)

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
| Ceftriaxone | 9579 | 74.4% | 0.877 | 0.1036 | 0.0128 |
| Ciprofloxacin | 11232 | 75.7% | 0.903 | 0.1015 | 0.0221 |
| Gentamicin | 11640 | 78.1% | 0.779 | 0.1299 | 0.0109 |
| Amikacin | 5033 | 87.4% | 0.916 | 0.0736 | 0.009 |
| Meropenem | 7192 | 87.7% | 0.967 | 0.0472 | 0.0125 |
| Piperacillin-Tazobactam | 2541 | 65.7% | 0.912 | 0.1077 | 0.0198 |
