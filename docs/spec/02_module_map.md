# 02 — Target Module Map & Boundary Rules

> **Authority Trace:** `[CSDB]` central multi-site deployment with facility-scoped access & national aggregation · `[OHAMRS]` One Health Human/Animal/Environment capture + KHIS/DHIS2 · `[FAIR/AI]` serving/training separation & reproducibility · `[CLSI/EUCAST]` backend single source of truth for breakpoints & expert rules.

## 1. High-Level Architecture (Edge PWA + Central Multi-Site Platform)

```text
  [ Field / Lab / Clinician PWA (Browser) ]        [ Optional Facility LAN Gateway ]
    React 19 + TS Client (OpenAPI types)             edge-agent (SQLCipher SQLite)
    Encrypted IndexedDB Outbox                       Store-and-forward sync client
    Signed Read-Only Offline Rule Cache              (Phase 3+ optional — see OQ-1)
                    │                                              │
                    └─────────────── HTTPS /api/v1 ────────────────┘
                                           │
                          [ Reverse Proxy / TLS / WAF ]
                                           │
                          [ FastAPI Web Tier (Stateless) ]
                            api/v1 routers (zero SQL, zero rules)
                            core: OIDC/JWT, MFA, RBAC, Idempotency,
                                  Rate Limit, Audit, Observability
                                           │
              ┌────────────────────────────┼────────────────────────────┐
              ▼                            ▼                            ▼
   [ Domain Services ]           [ ML Serving (Pinned) ]     [ Redis Job Queue ]
    clinical/                     ml/predictor.py             import_worker
      standards.py                (SHA-256 verified,          surveillance_worker
      clsi_rules.py                NO auto-train,             ml_worker
      breakpoints.py               deterministic fallback)    export_worker
      phenotypes.py                                           notification_worker
      guidance.py
      overrides.py
    surveillance/
      antibiogram.py
      clusters.py
      analytics.py
      stats.py
    intake/
      site_service.py
      isolate_service.py
      bulk_import_service.py
      sync_service.py
              │                                                         │
              └────────────────► [ Repositories (SQLAlchemy 2.0) ] ◄────┘
                                           │
                   ┌───────────────────────┼───────────────────────┐
                   ▼                       ▼                       ▼
        [ PostgreSQL 16 ]         [ Object Storage ]       [ External Systems ]
         Central SoR + RLS         Model artifacts,         WHONET CSV/TSV
         Append-only audit_logs    Export packages,         HL7 FHIR R4 / HIE
         Monthly partitions        Quarantine CSVs          Kenya KHIS (DHIS2)
                                                            WHO GLASS packages
```

## 2. Target Repository Layout

```text
amr-nexus/
├── apps/web/                              # Frontend PWA (UI & transport ONLY)
│   └── src/
│       ├── api/
│       │   ├── client.ts                  # Single HTTP transport (refresh, idempotency, req ID)
│       │   ├── endpoints.ts               # Typed route builders
│       │   └── generated/                 # Auto-generated TS types from OpenAPI v1
│       ├── offline/                       # Encrypted IndexedDB layer (browser edge)
│       │   ├── db.ts                      # IDB v2 schema (outbox + ref_cache)
│       │   ├── crypto.ts                  # WebCrypto AES-256-GCM + DEK/KEK wrap
│       │   ├── queueStore.ts              # Replaces src/lib/offlineQueue.ts
│       │   ├── syncEngine.ts              # Batching, backoff, conflicts, version drift
│       │   └── ruleBundleCache.ts         # Signed read-only provisional cache
│       ├── utils/piiGuard.ts              # Pure client-side PII regex warning helper
│       ├── contexts/AuthContext.tsx       # OIDC/JWT + refresh + lock-not-wipe logout
│       ├── components/
│       │   ├── sites/SamplingSiteDrawer.tsx
│       │   └── pwa/OfflineIndicator.tsx   # Persistent banner + full Sync Drawer
│       └── pages/                         # GuidancePage, LabQueuePage, BulkImportPage, AnalyticsPage, etc.
│
├── packages/contracts/                    # Shared API & Schema Contracts
│   ├── openapi.v1.yaml                    # Exported from FastAPI; CI drift-gated
│   └── schemas/                           # Canonical enums, error codes, sync/interop schemas
│
├── backend/app/                           # Central API & Workers (Python 3.11+ / FastAPI)
│   ├── main.py                            # App factory, middleware, RFC 9457 error handlers
│   ├── config.py                          # Pydantic Settings (fail-fast secrets in prod)
│   ├── api/v1/                            # HTTP routers ONLY (zero SQL, zero business rules)
│   │   ├── auth.py
│   │   ├── sites.py
│   │   ├── sync.py
│   │   ├── isolates.py
│   │   ├── lab_queue.py
│   │   ├── ast.py
│   │   ├── guidance.py
│   │   ├── predictions.py
│   │   ├── overrides.py
│   │   ├── analytics.py
│   │   ├── models.py
│   │   ├── interop.py
│   │   └── admin.py
│   ├── core/
│   │   ├── security.py                    # OIDC/JWT, MFA, KMS HMAC pseudonymiser
│   │   ├── rbac.py                        # 6-role + scope permission dependencies
│   │   ├── rate_limit.py                  # Redis sliding window
│   │   ├── idempotency.py                 # Idempotency-Key store & replay guard
│   │   ├── audit.py                       # Append-only hash-chained audit writer
│   │   └── observability.py               # OpenTelemetry, structlog JSON, Prometheus
│   ├── domain/
│   │   ├── clinical/
│   │   │   ├── standards.py               # DB-backed standards metadata facade
│   │   │   ├── clsi_rules.py              # Declarative expert-rule evaluator
│   │   │   ├── breakpoints.py             # Versioned human_clinical / vet_clinical / ecoff
│   │   │   ├── phenotypes.py              # Magiorakos MDR/XDR/PDR & WHO BPPL 2024
│   │   │   ├── guidance.py                # Extracted from analytics.py:build_clinical_guidance
│   │   │   └── overrides.py               # Mandatory reason-coded override workflow
│   │   ├── surveillance/
│   │   │   ├── antibiogram.py             # Dual M39 & GLASS snapshot builder
│   │   │   ├── clusters.py                # Unbounded 14-day window outbreak detection
│   │   │   ├── analytics.py               # Aggregations (zero fabricated metrics)
│   │   │   └── stats.py                   # Wilson, Newcombe, FDR, EB, Spearman, MH-OR
│   │   └── intake/
│   │       ├── site_service.py
│   │       ├── isolate_service.py
│   │       ├── bulk_import_service.py
│   │       └── sync_service.py
│   ├── repositories/                      # SQLAlchemy 2.0 repos ONLY (scoped + soft-delete safe)
│   ├── db/
│   │   ├── session.py                     # Postgres pool (central) / SQLCipher (edge)
│   │   ├── models/                        # SQLAlchemy ORM models
│   │   └── migrations/                    # Alembic versioned migrations
│   ├── interop/
│   │   ├── whonet_adapter.py
│   │   ├── fhir_adapter.py
│   │   ├── khis_adapter.py
│   │   ├── glass_adapter.py
│   │   ├── terminology.py
│   │   └── exporter.py
│   ├── ml/
│   │   ├── predictor.py                   # Inference ONLY (checksum-pinned, never trains)
│   │   ├── xgboost_engine.py              # Pure-Python evaluator (or native ADR — OQ-8)
│   │   ├── train_model.py                 # Worker-only offline training pipeline
│   │   ├── feature_schema.py              # Pre-AST allowlist (rejects post-AST leakage)
│   │   ├── registry.py                    # DB/object-store registry (replaces registry.json)
│   │   └── drift.py                       # PSI, calibration & subgroup fairness jobs
│   └── workers/
│       ├── import_worker.py
│       ├── surveillance_worker.py
│       ├── ml_worker.py
│       ├── export_worker.py
│       └── notification_worker.py
│
├── edge-agent/                            # Optional facility LAN SQLCipher gateway (Phase 3+)
├── infra/                                 # Dockerfiles, prod compose, IaC, backup & alert configs
└── docs/spec/                             # This specification package + ADRs + DPIA + SOPs
```

## 3. Sync HTTP vs Background Job Boundary

| Operation | Mode | Queue / Worker | Target SLA | Trace |
|---|---|---|---|---|
| Auth, MFA, refresh, `/me`, site CRUD, readiness update | **Sync HTTP** | Web tier | p95 < 250 ms | `[CSDB]` |
| Single AST interpretation (`POST /ast/interpret`) | **Sync HTTP** | Web tier | p95 < 300 ms | `[CLSI/EUCAST]` |
| Single isolate capture (`POST /isolates`) | **Sync HTTP** | Web tier | p95 < 400 ms | `[GLASS]` |
| Pre-AST prediction (`POST /predictions`) | **Sync HTTP** | Web tier (pinned model) | p95 < 400 ms | `[FAIR/AI]` |
| Treatment guidance (`POST /guidance`) | **Sync HTTP** | Web tier (cached snapshot) | p95 < 500 ms | `[AWaRe]` `[FAIR/AI]` |
| Offline sync batch (`<= 25` items) | **Sync HTTP** (+ async follow-up) | Web tier -> `surveillance_worker` | p95 < 1.5 s | `[CSDB]` |
| Bulk import (`> 50` rows CSV/WHONET/FHIR; dry-run `<= 250` sync) | **Async Job (`202`)** | `import_worker` | Chunked, resumable | `[WHONET]` `[GLASS]` |
| Bulk lab-queue confirmation (`> 25` items) | **Async Job (`202`)** | `import_worker` | Background tx | `[CLSI/EUCAST]` |
| Antibiogram rebuild (M39 & GLASS profiles) | **Scheduled + On-demand Async** | `surveillance_worker` | Nightly + monthly | `[CLSI/EUCAST]` `[GLASS]` |
| Ward cluster detection sweep | **Event + 15-min Cron Async** | `surveillance_worker` | No `LIMIT 1000` cap | `[CSDB]` |
| ML training, evaluation, fairness, PSI drift | **Async Job (`202`)** | `ml_worker` | Isolated CPU pool | `[FAIR/AI]` |
| WHONET / FHIR / KHIS / GLASS export & remote push | **Manual / Scheduled Async (`202`)** | `export_worker` | Retry w/ backoff | `[WHONET]` `[OHAMRS]` `[GLASS]` |
| Email / SMS / escalation alerts | **Async Queue** | `notification_worker` | Quiet-hours aware | `[CSDB]` |

## 4. Strict Boundary Rules

1. **No frontend clinical logic:** React pages/components never import Python modules, SQLite, or authoritative CLSI/EUCAST/VET/ECOFF rule tables. Only signed, read-only offline cache for *provisional* display.
2. **No SQL in routers or domain:** Only `repositories/*` execute SQLAlchemy statements. Repositories automatically inject `county_code`/`facility_id` scoping and `deleted_at IS NULL`.
3. **No HTTP in domain or workers:** Domain services accept typed DTOs, return domain objects, and write audit records inside the caller's DB transaction.
4. **No training in serving path:** `backend/app/ml/train_model.py` is disallowed from import by FastAPI web containers (enforced by CI import-linter rule).
5. **No production fallback runtime:** `server.ts` must fail closed (`503 Service Unavailable`) if the Python backend is down in production; `serverFallback.ts` is dev-only behind an explicit flag.
6. **Single data model, dual purpose:** Clinical care (specimen/isolate/AST level) and public-health surveillance (M39/GLASS deduplicated snapshots & exports) read from the exact same normalized tables.

## 5. Legacy File Disposition Plan

| Legacy File | Action | Target Destination |
|---|---|---|
| `backend/main.py` | **Split & Replace** | `api/v1/*`, `domain/*`, `repositories/*`, `workers/*` |
| `backend/db.py` | **Replace** | `db/models/*` + Alembic `db/migrations/` |
| `backend/config.py` | **Modify** | `backend/app/config.py` (Pydantic Settings, fail-fast) |
| `backend/security.py` | **Modify** | `core/security.py`, `core/rbac.py`, `core/rate_limit.py` |
| `backend/services/clsi_rules.py` | **Refactor** | `domain/clinical/breakpoints.py` + `clsi_rules.py` (DB-backed) |
| `backend/services/standards.py` | **Split** | DB standards catalog + `domain/surveillance/stats.py` + `domain/clinical/phenotypes.py` |
| `backend/services/analytics.py` | **Split** | `domain/clinical/guidance.py` + `domain/surveillance/analytics.py` + `surveillance_repo.py` |
| `backend/services/antibiogram.py` | **Refactor** | `domain/surveillance/antibiogram.py` (snapshots + M39/GLASS dedup) |
| `backend/services/clusters.py` | **Refactor** | `domain/surveillance/clusters.py` (async worker, unbounded) |
| `backend/services/interop.py` | **Split & Rewrite** | `backend/app/interop/{whonet,fhir,khis,glass}_adapter.py` |
| `backend/services/notifications.py` | **Refactor** | `workers/notification_worker.py` |
| `backend/services/validation.py` | **Replace** | Pydantic v2 DTOs + `packages/contracts/` |
| `backend/ml/predictor.py` | **Modify** | Inference-only, checksum-pinned, fallback-safe |
| `backend/ml/train_model.py` | **Isolate** | Worker-only (`ml_worker`), DB registry writes |
| `src/lib/clsiRules.ts` | **Remove rule tables** | Replaced by `/api/v1/ast/interpret` + signed `offline/ruleBundleCache.ts` |
| `src/lib/standards.ts` | **Remove registry** | Replaced by `/api/v1/standards/active`; PII check -> `utils/piiGuard.ts` |
| `src/lib/offlineQueue.ts` | **Replace** | `src/offline/{db,crypto,queueStore,syncEngine}.ts` |
| `src/contexts/AuthContext.tsx` | **Modify** | OIDC/JWT refresh + lock-not-wipe logout |
| `src/components/sites/SamplingSiteDrawer.tsx` | **Modify** | Offline queue + `If-Match` optimistic locking + RBAC |
| `server.ts` / `serverFallback.ts` | **Modify** | Disable silent fallback in production |
