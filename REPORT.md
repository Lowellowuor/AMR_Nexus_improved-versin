# AMR Nexus Security Audit Remediation Report (`REPORT.md`)

**Date:** 2026-12-30  
**Scope:** P0 (Pilot Blockers), P1 (ML Governance & API), P2 (DECIDE-AI Transition)  
**Frozen Integrity Check:** All 9 `ml/artifacts/ncbi_v1/` binary artifacts and SHA-256 checksums are untouched and validated (`ml/scripts/update_metrics_summary.py` passed).

## Summary Table

| ID | Status | Files changed | Tests run | Notes |
| --- | --- | --- | --- | --- |
| P0-1 | DONE | `backend/config.py`, `docker-compose.yml`, `backend/tests/test_security_phase1.py` | `test_p0_1_production_requires_distinct_pseudonym_key` (PASS) | Fails fast if `AMR_PSEUDONYM_KEY` missing/weak in prod or equal to `jwt_secret` in any env; random ephemeral key + stderr warning in dev. |
| P0-2 | DONE | `backend/main.py`, `backend/db.py`, `backend/migrations/postgres/001_initial_schema.sql`, `backend/tests/test_api_and_clinical.py`, `backend/tests/test_security_phase1.py` | `test_p0_2_pseudonym_bypass_rejected_unless_interop_admin` (PASS) | Rejects `pt_ke_`/`pt_hmac_` with `400 INVALID_PSEUDONYM` for all standard roles (including `admin`); `interop_admin` accepted + audited. |
| P0-3 | DONE | `backend/ml/predictor.py`, `backend/main.py`, `backend/tests/test_security_phase1.py` | `test_p0_3_missing_model_artifact_returns_503_no_autotraining` (PASS) | Fails closed with `503 MODEL_UNAVAILABLE`; zero `train_and_save_model` calls remain on serving paths. |
| P0-4 | DONE | `backend/main.py`, `nginx.frontend.conf`, `backend/tests/test_security_phase1.py` | `test_p0_4_handler_socket_timeout_configured` (PASS) | `AmrRequestHandler.timeout = 15s`, `BoundedThreadingHTTPServer` (`max=64`), Nginx `client_body_timeout`/`client_header_timeout`/`send_timeout` (`15s`) + `limit_req_zone`. |
| P0-5 | DONE | `nginx.frontend.conf`, `docker-compose.yml`, `vite.config.ts` | `npx vite build` (PASS), manual config inspection | TLS 1.2/1.3, HTTP->HTTPS 301, HSTS, CSP, `nosniff`, `DENY`, `Referrer-Policy`, `AMR_TRUSTED_PROXIES` default `172.16.0.0/12,127.0.0.1/32`, `devOptions.enabled: mode === 'development'`. |
| P0-6 | DONE | `server.ts`, `docker-compose.yml` | Child-process exit check (`exit_status: 1`) | `AMR_ALLOW_NODE_FALLBACK` defaults `false` in prod; exits non-zero on Python exit/failure rather than activating `serverFallback.ts`. |
| P0-7 | DONE | `.github/workflows/ci.yml`, `.github/dependabot.yml` | Local mirror of every CI command PASS | Runs 7 backend test modules individually, `test:frontend`, `tsc --noEmit`, `vite build`, checksum verify, `pip-audit`, `npm audit`, Trivy scan. (`yamllint` unavailable locally.) |
| P0-8 | DONE | `backend/main.py`, `backend/tests/test_security_phase1.py` | `test_p0_8_extended_rate_limits_return_429` (PASS) | Per-IP and per-user `429 RATE_LIMITED` + `Retry-After` on MFA, password change, break-glass, predictions, and outcome routes. |
| P0-9 | DONE | `backend/db_postgres.py`, `backend/requirements-postgres.txt`, `backend/scripts/scheduled_backup.sh`, `docker-compose.postgres.yml`, `backend/tests/test_postgres_adapter.py` | `test_pool_reuse_and_lifecycle` (PASS) | `psycopg_pool.ConnectionPool` (`min=2`, `max=16` vs 64 threads = 4:1 ratio), WAL archiving, encrypted backup + offsite sync sidecar. |
| P0-10 | PARTIAL | `backend/scripts/smoke_docker_postgres_xgb.py`, `backend/scripts/validate_shadow_vs_lab.py`, `.github/workflows/ci.yml` | `--check-only` PASS (9/9 SHA-256), `validate_shadow_vs_lab.py` PASS | Scripts written and wired into CI. Live Docker Postgres + `xgboost` execution is **BLOCKED** in this container (`docker`, `psycopg_pool`, `xgboost`, `numpy` not installed here). |
| P1-1 | BLOCKED | `ml/scripts/retrain_ncbi_v2_pipeline.py` | `py_compile` PASS | Pipeline implemented (excludes `collection_year`, writes to `ncbi_v2/`). Execution requires `pandas`/`numpy`/`scikit-learn`/`xgboost` and extracted BigQuery CSV. |
| P1-2 | BLOCKED | `ml/scripts/retrain_ncbi_v2_pipeline.py` | `py_compile` PASS | Rolling-window isotonic recalibration + AUPRC implemented; awaiting offline execution on BigQuery CSV. |
| P1-3 | BLOCKED | `ml/scripts/retrain_ncbi_v2_pipeline.py` | `py_compile` PASS | Bootstrap 95% CIs (`n=1000`) implemented; awaiting offline execution on BigQuery CSV. |
| P1-4 | BLOCKED | `ml/scripts/retrain_ncbi_v2_pipeline.py` | `py_compile` PASS | Mondrian per-pathogen conformal `q_90` + low-coverage flags implemented; awaiting offline execution. |
| P1-5 | BLOCKED | `ml/scripts/retrain_ncbi_v2_pipeline.py` | `py_compile` PASS | Per-pathogen isotonic recalibration implemented; awaiting offline execution. |
| P1-6 | BLOCKED | `ml/scripts/retrain_ncbi_v2_pipeline.py` | `py_compile` PASS | Decision-curve net benefit at `0.2..0.6` thresholds implemented; awaiting offline execution. |
| P1-7 | BLOCKED | `ml/scripts/retrain_ncbi_v2_pipeline.py` | `py_compile` PASS | Deduplication + `GroupKFold` leakage guard implemented; awaiting offline execution. |
| P1-8 | DONE | `docs/reports/ML_BASELINE_REPORT_NCBI_V1.md` | Verified against `backend/ml/model_artifact.json` | Documented `amr-xgb-empiric-ke-v4.1` with exact repo metrics (`real_confirmed_used: 0`, `synthetic_prior_weight: 1.0`, `n=480`, `AUROC=0.810`). |
| P1-9 | DONE | `backend/main.py`, `backend/tests/test_security_phase1.py` | `test_p1_9_dpa_erasure_anonymizes_and_revokes_session` (PASS) | Irreversibly anonymizes user PII, revokes active tokens, wipes MFA, disables sign-in, emits `DPA_ERASURE_COMPLETED` with `erasure_id`. |
| P1-10 | DONE | `backend/services/notifications.py`, `backend/main.py`, `backend/tests/test_security_phase1.py` | `test_p1_10_pagination_bounds_and_nonblocking_smtp` (PASS) | Async bounded SMTP queue (`maxsize=256`, exponential backoff + jitter); bounded `limit`/`offset` pagination on `/predictions`, `/cases`, `/audit/events`. |
| P1-11 | DONE | `docs/DEPLOYMENT_AND_SECURITY.md` | Manual verification | Updated secret fail-fast rules, `interop_admin` gate, Node fallback policy, pooling/backups, and smoke-test status. |
| P2-1 | BLOCKED | — | — | Requires hospital-sourced bedside clinical covariates (age, ward, prior Abx, comorbidities, hospital-onset >48h) + ERC/DPA approvals. |
| P2-2 | BLOCKED | — | — | Requires clinical microbiology validation of organism-specific Magiorakos MDR tables against local AST panels. |
| P2-3 | DONE | `docs/MODEL_ROLLBACK_POLICY.md` | Manual review | Active artifact sets and `<5 min` emergency revert procedure documented. |
| P2-4 | PARTIAL | `ml/scripts/retrain_ncbi_v2_pipeline.py` | `py_compile` PASS | Offline v2 retraining pipeline + schema version `2` written; automated scheduled retraining runner deferred until live pilot data exists. |
| P2-5 | DONE | `backend/scripts/validate_shadow_vs_lab.py` | Live dev-DB run PASS (`paired_count: 4`, honestly `pilot_ready_for_decide_ai: false`) | Pre-specified thresholds enforced (`AUROC >= 0.75`, `ECE < 0.05`, `abstention < 25%`, per-pathogen `AUROC >= 0.65`). |
| P2-6 | PARTIAL | `backend/security.py:257-277` (existing) | Verified existing `window=1` (`+/- 30s`) | TOTP clock-skew tolerance and `aria-*` accessibility present; Swahili/Kiswahili i18n localization not yet implemented. |
| P2-7 | PARTIAL | `docs/openapi.yaml`, `nginx.frontend.conf` | Manual review | OpenAPI 3.1 spec + standardized error code catalog + Nginx gzip added; `/api/v1` route prefix migration and Python-level gzip deferred. |
| P2-8 | BLOCKED | — | — | Field-level offline 3-way conflict-merge/CRDT beyond `409 CONFLICT_STALE_RECORD` requires clinical UX specification for concurrent tablet edits. |
| P2-9 | DONE | `SECURITY.md`, `docs/KEY_ROTATION_AND_SBOM.md` | Manual review | Vulnerability disclosure policy, dual-key `AMR_PSEUDONYM_KEY`/`AMR_JWT_SECRET` re-keying strategy, and SBOM commands documented. |
| P2-10 | DONE | `docs/KEY_ROTATION_AND_SBOM.md`, `docker-compose.postgres.yml` | Manual review | 7-year hot/warm/cold `audit_events` archival tiering, `RTO <= 4h` / `RPO <= 5m` targets, and quarterly restore drill documented. |

## Verification Totals (Local Execution)
- **Backend unit tests (7 isolated modules):** `40 / 40 PASS` (`test_api_and_clinical`: 6, `test_ncbi_shadow`: 6, `test_phase4_migration`: 3, `test_postgres_adapter`: 7, `test_security_phase1`: 13, `test_security_phase2`: 3, `test_security_phase3`: 2)
- **Frontend unit tests (`npm run test:frontend`):** `7 / 7 PASS`
- **TypeScript (`npx tsc --noEmit`):** PASS (0 errors)
- **Vite build (`npx vite build`):** PASS (`dist/sw.js` generated with `devOptions.enabled: false`)
- **Model integrity (`python3 ml/scripts/update_metrics_summary.py`):** PASS (9/9 binaries verified)

## TESTS MODIFIED
- `backend/tests/test_api_and_clinical.py:323` — Changed `"patient_id_hash": "pt_ke_test_991"` to raw MRN `"KE-MRN-TEST-991"` because P0-2 now strictly rejects caller-supplied `pt_ke_`/`pt_hmac_` prefixes from non-`interop_admin` roles (including `admin`).
- `backend/tests/test_security_phase1.py` — Added 7 new tests (`test_p0_1_*`, `test_p0_2_*`, `test_p0_3_*`, `test_p0_4_*`, `test_p0_8_*`, `test_p1_9_*`, `test_p1_10_*`).
- `backend/tests/test_postgres_adapter.py` — Added `test_pool_reuse_and_lifecycle`.

## DEPENDENCIES ADDED
- `psycopg_pool>=3.2,<4.0` — added to `backend/requirements-postgres.txt` (optional PostgreSQL runtime only; core SQLite server remains pure stdlib). No npm packages added.

## REMAINING RISKS
1. **No Docker/XGBoost/Postgres runtime in this sandbox:** Live container smoke test (`backend/scripts/smoke_docker_postgres_xgb.py`) and NCBI v2 retraining (`ml/scripts/retrain_ncbi_v2_pipeline.py`) must be run in CI or an external Python 3.13 environment with the BigQuery AST dataset.
2. **External regulatory & security sign-offs still pending:** ODPC registration, hospital DPAs, ERC approval, and independent penetration testing remain external prerequisites before live hospital pilot launch.
3. **Existing SQLite databases:** Already-created SQLite files keep their original `users.role CHECK(...)` constraint until recreated or migrated; new databases and PostgreSQL init schema include `interop_admin`.
4. **Module-level `SETTINGS`/`db_manager` singletons in backend tests:** Tests pass 40/40 when executed per module (as configured in `.github/workflows/ci.yml`), whereas single-process `unittest discover` still collides across test modules.
5. **In-memory rate limiting:** `LoginRateLimiter` is process-local; multi-replica horizontal scaling will require moving limiter buckets to Redis alongside Nginx `limit_req_zone`.
6. **Non-English localization & offline merge UX:** Swahili i18n and field-level offline conflict merge beyond `409 CONFLICT_STALE_RECORD` remain open for P2.

## BRIEF UPDATES NEEDED
- Regenerate/re-issue the Executive Technical Brief PDF (outside this app) whenever ready to reflect: (a) P0-1/P0-2/P0-3/P0-4/P0-5/P0-6/P0-8/P0-9 completed fixes, (b) `amr-xgb-empiric-ke-v4.1` synthetic-prior engine disclosure (`real_confirmed_used: 0`), and (c) pending live Docker smoke test + pending NCBI v2 retraining metrics (do NOT cite projected ~0.75-0.79 AUROC until `retrain_ncbi_v2_pipeline.py` actually runs).
