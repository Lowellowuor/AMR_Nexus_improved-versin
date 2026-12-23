# 09 — Test Plan, Tabletop Verification & Acceptance Criteria

> **Authority Trace:** `[CLSI/EUCAST]` golden-fixture verification · `[GLASS]` `[WHONET]` `[OHAMRS]` export & quarantine integrity · `[FAIR/AI]` leakage/calibration/fallback tests · `[CSDB]` RBAC, immutable audit, restore drills.

## 1. Automated Test Pyramid

| Layer | Tooling | Mandatory Scope |
|---|---|---|
| **Unit** | `pytest`, `vitest` | Wilson CI, Newcombe diff CI, FDR, Empirical-Bayes shrinkage, M39 vs GLASS dedup rules, KMS HMAC key-versioning, zero-leakage feature allowlist, AES-GCM wrap/unwrap, exponential jitter backoff, optimistic conflict diff logic. |
| **Clinical Golden Fixtures** | `pytest` parametrized suite | Microbiologist-signed matrix covering every `human_clinical`, `vet_clinical`, and `ecoff` entry; exact boundaries (`MIC == S`, `MIC == R`, `zone == S`, `zone == R`); `SDD`/`SIE`/`no_susceptible_category`; intrinsic/rare/specimen rules; unmapped drugs (must return `null`/`unmapped_quarantined`, **never** `R`/`I`/`S`); missing vet/ECOFF (must **never** fall back to human breakpoints). |
| **Integration** | `pytest` + Testcontainers (PostgreSQL 16 + Redis) | Alembic `upgrade -> downgrade -> upgrade`; `audit_logs` `UPDATE`/`DELETE` rejection + SHA-256 chain check; idempotency replay (`Idempotent-Replayed: true`) & payload mismatch (`409`); dual-approval state machines (rule bundle + model promotion); county/facility scope isolation in repositories. |
| **Contract** | FastAPI OpenAPI export + `Schemathesis` + `openapi-typescript` + `Vitest`/`MSW`/`Zod` | Uncommitted OpenAPI diff fails CI; provider fuzzing against `/api/v1` RFC 9457 error shapes & `401`/`403`; consumer tests for `client.ts` single-flight refresh, `409` conflict forwarding, `422` field errors, `429` `Retry-After`, `Idempotency-Key`, and `202` job polling. |
| **Offline-Sync** | `fake-indexeddb` + mocked `fetch` | Encryption at rest (assert ciphertext ≠ plaintext); `logout()`/`logoutAll()` locks & retains encrypted records; shared-tablet `owner_user_id` isolation; partial batch failure; clock-skew calculation & >24h future rejection; offline breakpoint version drift flagging `lab_queue`; grace-window expiry read-only lock. |
| **Interoperability** | Fixture corpus + FHIR R4 validator | WHONET TSV/CSV malformed values (`">=?"`, blank SIR) → quarantined (zero `"R"` coercion); FHIR R4 `Observation.valueCodeableConcept` organism vs `bodySite` negative test; mocked DHIS2 ACK / conflict / 5xx retry reconciliation; GLASS RIS sum-check (`S+I+R+UNK==TESTED_N`) & zero-PII scan. |
| **End-to-End & A11y** | `Playwright` + `axe-core` | Cross-role workflow: `FW` offline capture → reconnect sync → `LT` AST verify → `CL` guidance + override → `SA` M39/GLASS snapshot + cluster alert → `IA` dry-run export → `ADM` audit-chain verify. WCAG 2.1 AA contrast, keyboard traps, `aria-describedby` errors. |

## 2. Tabletop Verification Plan (Pre-Code Spec Consistency Walk-Through)

Run a facilitated 2-hour tabletop session with Solutions Architect, Clinical Microbiologist, AMS Lead, Lab Technician, DPO, and Interop Lead walking 6 adversarial scenarios:

1. **Veterinary isolate missing ECOFF:** Trace `POST /ast/interpret` with `sector='Animal'`; confirm zero fallback to `human_clinical`, returns `null` + `NO_APPROVED_VET_OR_ECOFF_BREAKPOINT` + quarantine.
2. **Offline capture across breakpoint upgrade:** Tablet queues MIC under `v2026.1` → server approves `v2026.2` → reconnect sync re-interprets, detects delta, sets `rule_drift_flagged=true`, routes to `lab_queue`.
3. **Shared tablet logout with 5 unsynced isolates:** User A logs out → User B logs in → confirm User B sees zero of User A's records and User A's 5 records stay encrypted and upload cleanly when User A returns.
4. **Malformed WHONET file:** Row contains `CRO_NM=">=?"` and blank `MEM_SIR`; confirm quarantined into error CSV, excluded from `antibiogram_snapshots`, zero `"R"` coercion.
5. **Model artifact corruption / missing checksum:** Corrupt `artifact_sha256` in staging → confirm `predictor.py` never calls `train_model.py`, returns `source="fallback"`, displays guideline-only warning, fires critical ops alert.
6. **Human *Salmonella* bloodstream isolate in `GuidancePage`:** Confirm explicit `Human` sector persists through `POST /guidance` (no hardcoded `Salmonella -> Animal` override).

## 3. Acceptance Criteria per Major Workflow

| Workflow | Pass / Exit Criteria |
|---|---|
| **Offline Capture & Sync** | 0 lost records across simulated logout/reload/network drop; 0 duplicate rows across 5× replay of identical `idempotency_key`; 100% encrypted payload bytes in IndexedDB; partial batch allows 24 valid items when 1 fails `422`. |
| **Lab AST Intake & Rules** | 100% golden fixtures pass & signed by microbiologist; 0 pre-filled S/I/R defaults on `LabQueuePage`; 0 unapproved breakpoint bundles selectable in prod; 0 human-breakpoint fallbacks for non-human scopes. |
| **Treatment Guidance & Overrides** | Banner `"Decision support only — not a diagnosis"` always rendered; shows `breakpoint_version`, `antibiogram_snapshot_id`, `model_version`, `human_review_required: true`; explicit sector enforced; override impossible without `reason_code` + audit entry. |
| **Bulk Import** | 10,000-row WHONET/CSV import executes asynchronously (`202`) without timeout; `imported + duplicate + quarantined == total_rows`; downloadable error CSV lists row numbers & codes. |
| **Antibiograms & AWaRe** | Both `CLSI_M39_FIRST_ISOLATE` & `WHO_GLASS_SPECIMEN_FIRST` snapshots match manual reference calculation; `n < 30` flagged; `n = 0` intrinsic cells suppress `%S`; unknown AWaRe = `Unclassified`; zero synthetic AWaRe % formulas remain. |
| **Cluster Alerts** | Unbounded 14-day window scan processes `> 5,000` isolates without truncation; idempotent upsert creates 1 alert per active `cluster_fingerprint` with linked `cluster_alert_isolates`. |
| **ML Governance** | Web container import-linter forbids `train_model`; `synthetic_weight > 0` models blocked from non-shadow active use; missing/corrupt artifact triggers `fallback` + alert; rollback `< 1 min`. |
| **Interoperability** | FHIR validator passes sample bundles; KHIS dry-run marks `staged_dry_run` (never fake `pushed`); KHIS sandbox push reconciles `importCount` + `reference`; GLASS export passes zero-PII & sum checks. |
| **Security & Audit** | 0 open P0/P1 findings on pre-pilot pen-test; DB rejects `UPDATE`/`DELETE` on `audit_logs`; hash-chain verification returns valid; `serverFallback.ts` unreachable in `NODE_ENV=production`. |
| **Backup & Restore** | Automated staging restore finishes within RTO ≤ 4 hrs, recovers within RPO ≤ 5 min WAL target, and passes `audit_logs` chain verification. |

## 4. CI/CD, Security Scanning & Observability Baseline

- **CI Pipeline:** `ruff`, `mypy`, `eslint`, `tsc --noEmit`, unit/clinical/integration/contract/offline/interop tests, OpenAPI drift check, SAST (`bandit`/`semgrep`), dependency & container scan (`pip-audit`/`npm audit`/`Trivy`), secret scan (`gitleaks`), SBOM emission, signed image build.
- **Secrets:** Vault / KMS / Sealed Secrets. Separate keys for JWT RS256/EdDSA, `AMR_PSEUDONYM_HMAC_KEY`, DB/backup encryption, and offline bundle Ed25519 signing.
- **Observability:** Structured JSON logs (`request_id`, `user_id`, `role`, route — **zero PII/clinical notes**); OpenTelemetry traces; Prometheus alerts on `fallback_used > 0`, `audit_chain_invalid`, backup/restore failure, export failures, high sync conflict/error rate, and auth anomalies.
