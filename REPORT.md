# AMR Nexus Security Audit Remediation Report (`REPORT.md`)

**Date:** 2026-12-31  
**Scope:** P0 (Pilot Blockers), P1 (ML Governance & API), P2 (DECIDE-AI Transition)  
**Frozen Integrity Check:** All 9 `ml/artifacts/ncbi_v1/` binary artifacts and SHA-256 checksums are untouched and validated (`ml/scripts/update_metrics_summary.py` passed). All 3 `ml/artifacts/ncbi_v2/` artifacts are archived and SHA-256 verified (commit `609674f`).

## Summary Table

| ID | Status | Files changed | Tests run | Notes |
| --- | --- | --- | --- | --- |
| P0-1 | DONE | `backend/config.py`, `docker-compose.yml`, `backend/tests/test_security_phase1.py` | `test_p0_1_production_requires_distinct_pseudonym_key` (PASS) | Fails fast if `AMR_PSEUDONYM_KEY` missing/weak in prod or equal to `jwt_secret` in any env; random ephemeral key + stderr warning in dev. |
| P0-2 | DONE | `backend/main.py`, `backend/db.py`, `backend/migrations/postgres/001_initial_schema.sql`, `backend/tests/test_api_and_clinical.py`, `backend/tests/test_security_phase1.py` | `test_p0_2_pseudonym_bypass_rejected_unless_interop_admin` (PASS) | Rejects `pt_ke_`/`pt_hmac_` with `400 INVALID_PSEUDONYM` for all standard roles (including `admin`); `interop_admin` accepted + audited. |
| P0-3 | DONE | `backend/ml/predictor.py`, `backend/main.py`, `backend/tests/test_security_phase1.py` | `test_p0_3_missing_model_artifact_returns_503_no_autotraining` (PASS) | Fails closed with `503 MODEL_UNAVAILABLE`; zero `train_and_save_model` calls remain on serving paths. |
| P0-4 | DONE | `backend/main.py`, `nginx.frontend.conf`, `backend/tests/test_security_phase1.py` | `test_p0_4_handler_socket_timeout_configured` (PASS) | `AmrRequestHandler.timeout = 15s`, `BoundedThreadingHTTPServer` (`max=64`), Nginx `client_body_timeout`/`client_header_timeout`/`send_timeout` (`15s`) + `limit_req_zone`. |
| P0-5 | DONE | `nginx.frontend.conf`, `docker-compose.yml`, `vite.config.ts` | `npx vite build` (PASS), manual config inspection | TLS 1.2/1.3, HTTP->HTTPS 301, HSTS, CSP, `nosniff`, `DENY`, `Referrer-Policy`, `AMR_TRUSTED_PROXIES` default `172.16.0.0/12,127.0.0.1/32`, `devOptions.enabled: mode === 'development'`. |
| P0-6 | DONE | `server.ts`, `docker-compose.yml` | Child-process exit check (`exit_status: 1`) | `AMR_ALLOW_NODE_FALLBACK` defaults `false` in prod; exits non-zero on Python exit/failure rather than activating `serverFallback.ts`. |
| P0-7 | DONE | `.github/workflows/ci.yml`, `.github/dependabot.yml`, `Dockerfile.frontend`, `package-lock.json` | GitHub Actions CI **GREEN** on `main` (`trivy-action@v0.36.0`) | Runs 7 backend test modules individually, `test:frontend`, `tsc --noEmit`, `vite build`, checksum verify, `pip-audit`, `npm audit`, Trivy scan, and live Docker smoke test. |
| P0-8 | DONE | `backend/main.py`, `backend/tests/test_security_phase1.py` | `test_p0_8_extended_rate_limits_return_429` (PASS) | Per-IP and per-user `429 RATE_LIMITED` + `Retry-After` on MFA, password change, break-glass, predictions, and outcome routes. |
| P0-9 | DONE | `backend/db_postgres.py`, `backend/requirements-postgres.txt`, `backend/scripts/scheduled_backup.sh`, `docker-compose.postgres.yml`, `backend/tests/test_postgres_adapter.py` | `test_pool_reuse_and_lifecycle` (PASS), live Postgres 16 (`22` public tables) | `psycopg_pool.ConnectionPool` (`min=2`, `max=16` vs 64 threads = 4:1 ratio), WAL archiving, encrypted backup + offsite sync sidecar. |
| P0-10 | DONE | `backend/ml/ncbi_shadow.py`, `backend/scripts/smoke_docker_postgres_xgb.py`, `backend/scripts/validate_shadow_vs_lab.py`, `.github/workflows/ci.yml` | Live Docker Postgres 16 + `xgboost-cpu` **PASS** (`ncbi_sha256_verified: true`, `mdr_probability: 0.779`) | Native `xgb.Booster` + `xgb.DMatrix` removes runtime `scikit-learn`/`scipy` dependency; verified locally and in CI. |
| P1-1 | DONE | `ml/scripts/retrain_ncbi_v2_pipeline.py`, `ml/artifacts/ncbi_v2/` | Colab run verified (`609674f`), SHA-256 **PASS** | Excludes `collection_year` (`26` OHE features); temporal holdout AUROC rose `0.705 -> 0.7539`, CV AUROC `0.815` (`[0.8067, 0.8232]`). |
| P1-2 | DONE | `ml/scripts/retrain_ncbi_v2_pipeline.py`, `docs/reports/ML_BASELINE_REPORT_NCBI_V2.md` | Verified Colab rerun (`2026-12-31T16:48Z`, exact SHA-256 match) | Leak-free temporal comparison complete: raw (`AUROC 0.7539`, `ECE 0.1277`) beat intercept-shift (`-0.6036`, `ECE 0.1692`), Platt (`0.1776`), and isotonic (`0.1803`, `AUROC 0.7215`) due to non-stationary prevalence swing. |
| P1-3 | DONE | `ml/scripts/retrain_ncbi_v2_pipeline.py`, `ml/artifacts/ncbi_v2/amr_ncbi_model_card_v2.json` | Colab run (`n=1000` bootstrap) | Bootstrap 95% CIs recorded for overall CV and all 6 pathogens. |
| P1-4 | DONE | `ml/scripts/retrain_ncbi_v2_pipeline.py`, `ml/artifacts/ncbi_v2/amr_ncbi_preprocessor_v2.json` | Colab run verified | All 6 pathogens hit `90.28%–90.86%` Mondrian conformal coverage (`below_target_flag: false`); 4/6 exceed `<25%` abstention gate. |
| P1-5 | DONE | `ml/scripts/retrain_ncbi_v2_pipeline.py`, `docs/reports/ML_BASELINE_REPORT_NCBI_V2.md` | Verified Colab rerun (`out_of_fold_groupkfold_5`) | Eliminated in-sample `ece_isotonic: 0.0`; honest OOF per-pathogen ECE ranges: raw `0.0027–0.0309`, Platt OOF `0.0030–0.0451`, isotonic OOF `0.0009–0.0538`. |
| P1-6 | DONE | `ml/scripts/retrain_ncbi_v2_pipeline.py`, `ml/artifacts/ncbi_v2/amr_ncbi_model_card_v2.json` | Colab run verified | Decision-curve net benefit recorded across thresholds `0.2..0.6` for all 6 pathogens. |
| P1-7 | DONE | `ml/scripts/retrain_ncbi_v2_pipeline.py`, `ml/artifacts/ncbi_v2/amr_ncbi_model_card_v2.json` | Colab run verified | `drop_duplicates(subset=['biosample_acc'])` + `GroupKFold`; flagged `13,154 / 13,343` exact 5-feature duplicates (metadata ceiling). |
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

## Verification Totals (Local Docker & CI Execution)
- **Backend unit tests (7 isolated modules):** `41 / 41 PASS` (`test_api_and_clinical`: 6, `test_ncbi_shadow`: 7, `test_phase4_migration`: 3, `test_postgres_adapter`: 7, `test_security_phase1`: 13, `test_security_phase2`: 3, `test_security_phase3`: 2)
- **Frontend unit tests (`npm run test:frontend`):** `7 / 7 PASS`
- **TypeScript (`npx tsc --noEmit`):** PASS (0 errors)
- **Vite build (`npx vite build`):** PASS (`dist/sw.js` generated, 0 `>500 kB` chunk warnings after lazy `pdfExport.ts` split)
- **Live Docker smoke test:** PASS (PostgreSQL 16 `22` public tables + `xgboost-cpu` native `Booster` inference)
- **Model integrity (`python3 ml/scripts/update_metrics_summary.py`):** PASS (`9/9` frozen `ncbi_v1` binaries verified; `3/3` `ncbi_v2` artifacts SHA-256 verified)
- **GitHub Actions CI:** **GREEN** on `main`

## TESTS MODIFIED
- `backend/tests/test_api_and_clinical.py:323` — Changed `"patient_id_hash": "pt_ke_test_991"` to raw MRN `"KE-MRN-TEST-991"` because P0-2 now strictly rejects caller-supplied `pt_ke_`/`pt_hmac_` prefixes from non-`interop_admin` roles (including `admin`).
- `backend/tests/test_security_phase1.py` — Added 7 new tests (`test_p0_1_*`, `test_p0_2_*`, `test_p0_3_*`, `test_p0_4_*`, `test_p0_8_*`, `test_p1_9_*`, `test_p1_10_*`).
- `backend/tests/test_postgres_adapter.py` — Added `test_pool_reuse_and_lifecycle`.

## DEPENDENCIES ADDED
- `psycopg_pool>=3.2,<4.0` — added to `backend/requirements-postgres.txt` (optional PostgreSQL runtime only; core SQLite server remains pure stdlib). No npm packages added.

## REMAINING RISKS
1. **NCBI metadata ceiling & calibration drift:** `13,154 / 13,343` rows share duplicate 5-feature combinations, raw temporal ECE is `0.1277` (`>0.05`), and *A. baumannii* (`0.5656`) + *S. enterica* (`0.5808`) fall below the `0.65` per-pathogen gate. Local Kenyan bedside covariates (`>= 100` paired lab-AST cases via `ml/templates/kenyan_pilot_ast_intake_template.csv`) are required before clinical evaluation.
2. **External regulatory & security sign-offs still pending:** ODPC registration, hospital DPAs, ERC approval, and independent penetration testing remain external prerequisites before live hospital pilot launch.
3. **Existing SQLite databases:** Already-created SQLite files keep their original `users.role CHECK(...)` constraint until recreated or migrated; new databases and PostgreSQL init schema include `interop_admin`.
4. **Module-level `SETTINGS`/`db_manager` singletons in backend tests:** Tests pass `41/41` when executed per module (as configured in `.github/workflows/ci.yml`), whereas single-process `unittest discover` still collides across test modules.
5. **In-memory rate limiting:** `LoginRateLimiter` is process-local; multi-replica horizontal scaling will require moving limiter buckets to Redis alongside Nginx `limit_req_zone`.
6. **Non-English localization & offline merge UX:** Swahili i18n and field-level offline conflict merge beyond `409 CONFLICT_STALE_RECORD` remain open for P2.

## BRIEF UPDATES NEEDED
- Regenerate/re-issue the Executive Technical Brief PDF (outside this app) whenever ready to reflect: (a) P0 completed fixes + green CI + live Docker PostgreSQL 16 / `xgboost-cpu` smoke test, (b) `amr-xgb-empiric-ke-v4.1` synthetic-prior disclosure (`real_confirmed_used: 0`), and (c) verified `ncbi_v2` metrics (`CV AUROC 0.815`, temporal holdout `AUROC 0.7539`, raw `ECE 0.1277`, `13,154` feature duplicates, `clinical_ready: false`).
