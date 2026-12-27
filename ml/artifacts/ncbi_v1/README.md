# NCBI Baseline Model Artifacts (`amr-ncbi-xgb-portable-v1`)

This directory tracks the verified metadata and integrity record for the `amr-ncbi-xgb-portable-v1` surveillance metadata baseline trained on public NCBI Pathogen Detection data (`ncbi-pathogen-detect.pdbrowser.isolates`).

## Safety Notice

- `clinical_ready`: `false`
- `deployment_mode`: `shadow_only_requires_local_clinical_recalibration`
- This baseline is strictly for research, benchmarking, and shadow-mode evaluation. Do not use outputs for standalone clinical dosing or patient care without prospective local hospital validation and recalibration.

## Tracked Files

- `amr_ncbi_model_card.json`: Exact exported model card containing feature list, CV metrics, conformal threshold (`q_90 = 0.759`), WISCA model records, SHA-256 digest of the primary MDR binary, and known limitations.

## Binary Artifacts (Place Locally)

The trained binary model files generated during the Colab export are not bundled in this workspace. Copy the files downloaded from your Colab run into this folder before running offline inference:

1. `amr_ncbi_mdr_portable.ubj` (expected SHA-256: `76cf71fe15fdf901ffdc6932cf82c05029c59829ff6282d4a66cdb6b2e6a0bd0`)
2. `amr_ncbi_preprocessors.joblib`
3. `wisca_ceftriaxone.ubj`
4. `wisca_ciprofloxacin.ubj`
5. `wisca_gentamicin.ubj`
6. `wisca_amikacin.ubj`
7. `wisca_meropenem.ubj`
8. `wisca_piperacillin_tazobactam.ubj`

Verify the primary MDR binary after copying it here:

```bash
sha256sum ml/artifacts/ncbi_v1/amr_ncbi_mdr_portable.ubj
```

You can also regenerate all binary files from scratch using `ml/notebooks/amr_ncbi_portable_v1.ipynb` with your own Google Cloud project ID.
