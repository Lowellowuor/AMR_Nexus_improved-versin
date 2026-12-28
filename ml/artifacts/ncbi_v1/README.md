# NCBI Baseline Model Artifacts (`amr-ncbi-xgb-portable-v1`)

This directory tracks the verified metadata and integrity record for the `amr-ncbi-xgb-portable-v1` surveillance metadata baseline trained on public NCBI Pathogen Detection data (`ncbi-pathogen-detect.pdbrowser.isolates`).

## Safety Notice

- `clinical_ready`: `false`
- `deployment_mode`: `shadow_only_requires_local_clinical_recalibration`
- This baseline is strictly for research, benchmarking, and shadow-mode evaluation. Do not use outputs for standalone clinical dosing or patient care without prospective local hospital validation and recalibration.

## Tracked Files

- `amr_ncbi_model_card.json`: Exported model card containing feature list, CV metrics, temporal holdout, per-pathogen metrics, conformal threshold (`q_90 = 0.759`), WISCA model records (global + within-species AUROC), pinned training environment, SHA-256 checksums (`checksums_sha256`) for all 8 binary files, and known limitations.
- `LATEST_METRICS.md`: Auto-generated summary refreshed by `ml/scripts/update_metrics_summary.py` and GitHub Actions (`ml-baseline-sync.yml`).

## Verified Binary Artifacts (All 8 Present)

1. `amr_ncbi_mdr_portable.ubj` (SHA-256: `76cf71fe15fdf901ffdc6932cf82c05029c59829ff6282d4a66cdb6b2e6a0bd0`)
2. `amr_ncbi_preprocessors.joblib` (SHA-256: `0a9b2e08e15141e977ecbcdc2eaf2681d35608a6817881d476d0b7f6c03de448`)
3. `wisca_ceftriaxone.ubj` (SHA-256: `772368304c6179d1a8ab9289437de4c30d59ac5aac705dde0570d5d6017e6f77`)
4. `wisca_ciprofloxacin.ubj` (SHA-256: `6b24b743415f8c1da8057066a23a7d930da6f79135dc6a05488350d9ddee3943`)
5. `wisca_gentamicin.ubj` (SHA-256: `5d0f8fc11cf31d1f66ad6358fe601e596baf2d084b5b787f33dff17866553619`)
6. `wisca_amikacin.ubj` (SHA-256: `d63dc356c0e24bc174ecdb3af107c9cb5b8a7424840e8e3df40bf0167ae0f9b5`)
7. `wisca_meropenem.ubj` (SHA-256: `d09f5debd5189e6f1a764a59dc3b103d86b95ad22a7835c26276b235686f6f95`)
8. `wisca_piperacillin_tazobactam.ubj` (SHA-256: `cdede60a60458d1d2819b8dd3478c4120bf78b19ff0227e735624e64ae0da3a0`)

## Optional Zero-Pickle Preprocessor Export

`backend/ml/ncbi_shadow.py` automatically prefers a pure-JSON encoder (`amr_ncbi_preprocessor.json`) over `joblib.load("amr_ncbi_preprocessors.joblib")` when present. Generate it from the verified `.joblib` file inside your Python ML environment:

```bash
python3 ml/scripts/export_safe_preprocessor.py
```

When using `amr_ncbi_preprocessor.json`, runtime inference only requires `xgboost` (no `joblib` or `pandas` pickle deserialization).

## Shadow-Mode Runtime Environment

Pin matching versions when enabling `AMR_NCBI_SHADOW_MODE=true`:

```bash
pip install xgboost==3.4.1 scikit-learn==1.6.1 pandas==2.2.3 joblib numpy
```

Verify all 8 checksums, metadata, and the pure-JSON encoder test:

```bash
python3 ml/scripts/update_metrics_summary.py
python3 -m unittest backend/tests/test_ncbi_shadow.py -v
python3 -m unittest backend/tests/test_security_phase3.py -v
```

The trained artifacts were produced with `python 3.13.18` and can also be regenerated using `ml/notebooks/amr_ncbi_portable_v1.ipynb` with your own Google Cloud project ID.
