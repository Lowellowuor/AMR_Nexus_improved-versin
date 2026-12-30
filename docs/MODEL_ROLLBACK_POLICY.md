# Model Rollback Policy & Artifact Governance (P2-3)

## Active Artifact Sets

| Suite | Directory | Status | Rollback Mechanism |
| --- | --- | --- | --- |
| `amr-ncbi-xgb-portable-v1` | `ml/artifacts/ncbi_v1/` | Frozen shadow baseline (`clinical_ready: false`, 9 SHA-256 verified files) | Set `AMR_NCBI_SHADOW_MODE=false` immediately, or point `AMR_NCBI_ARTIFACTS_DIR` back to a verified immutable directory tag and restart. |
| `amr-ncbi-xgb-portable-v2` | `ml/artifacts/ncbi_v2/` | Target directory for `ml/scripts/retrain_ncbi_v2_pipeline.py` (never overwrites `v1`) | Revert `AMR_NCBI_ARTIFACTS_DIR` to `ml/artifacts/ncbi_v1` and verify via `python3 ml/scripts/update_metrics_summary.py`. |
| `amr-xgb-empiric-ke-v4.1` | `backend/ml/model_artifact.json` | Synthetic-prior demonstration engine (`real_confirmed_used: 0`) | Keep previous signed artifact backup (`model_artifact.<date>.prev.json`); restore atomically and call `POST /api/ml/promote` or restart. Missing/corrupt artifact fails closed with HTTP `503 MODEL_UNAVAILABLE`. |

## Emergency Rollback Procedure (< 5 Minutes)

1. **Disable shadow scoring:** set `AMR_NCBI_SHADOW_MODE=false` and restart the backend container. Deterministic CLSI M100 / EUCAST rule evaluation remains unaffected.
2. **Pin previous verified directory:** set `AMR_NCBI_ARTIFACTS_DIR=/app/ml/artifacts/ncbi_v1`.
3. **Verify SHA-256 integrity:** run `python3 ml/scripts/update_metrics_summary.py` and confirm 9/9 binary checksums pass.
4. **Confirm readiness:** poll `GET /ready` (`200 OK`) and log the rollback event with reason, operator, and timestamp in the change-management record.
