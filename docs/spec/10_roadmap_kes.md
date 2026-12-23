# 10: Phased Delivery Roadmap & KES Cost Estimates

> **Authority Trace:** Prioritizes patient safety, data integrity, auditability, offline reliability, and data protection ahead of feature expansion.

## 1. Estimation Basis & Assumptions

- **Currency:** Kenyan Shillings (**KES**), rounded planning bands.
- **Rate Assumptions:** Typical Kenya senior/mid-level engineering & clinical advisory contracting bands (2025–2026), blended around ~**KES 28,000 – 34,000 / person-day** (reflecting ~1 Principal/Tech Lead, 2 Backend FastAPI/Postgres/Interop engineers, 1–2 Frontend PWA engineers, 1 QA/DevOps engineer, 0.25–0.5 ML engineer, plus part-time Clinical Microbiologist, AMS, and DPO advisors).
- **Exclusions:** Field tablet hardware, SMS gateway airtime/credits, formal external legal/regulatory certification fees, licensed CLSI/EUCAST subscription fees (**OQ-3**), and county staff training travel/per diems.

## 2. Phased Delivery Plan

| Phase | Duration | Core Deliverables | Exit Gate / Acceptance Criteria | Effort (PD) | Est. Cost (KES) |
|---|---|---|---|---:|---:|
| **Phase 0: Governance, Contracts & Clinical Sign-Off** | 2–3 wks | Freeze `packages/contracts/openapi.v1.yaml`; publish ADRs (Postgres 16, OIDC IdP, pure-Python vs native `xgboost`, sovereign hosting); DPIA kickoff; dual-approver charter; run 2-hr tabletop spec verification (`09_test_plan.md`); close **OQ-1..OQ-8**. | Signed ADRs, frozen OpenAPI v1 draft, clinical governance SOP signed by Micro/AMS leads, prioritized Phase 1 backlog. | 30–40 | **KES 900,000 – 1,400,000** |
| **Phase 1: Core Security, Schema, API Skeleton & Offline Capture** | 5–6 wks | FastAPI `/api/v1` skeleton; disable `serverFallback.ts` in prod; Pydantic fail-fast config + dedicated KMS `AMR_PSEUDONYM_HMAC_KEY`; OIDC/JWT + refresh rotation + MFA + 6-role RBAC + immutable hash-chained `audit_logs`; PostgreSQL 16 + Alembic baseline + SQLite ETL dry-run; encrypted IDB `outbox` + Sync Drawer + `AuthContext` lock-not-wipe fix + `SamplingSiteDrawer` `If-Match`; CI/CD, scanning & observability baseline. | Zero plaintext secrets or IDB payloads; logout retains locked encrypted queue; 5× `idempotency_key` replay inserts 1 row; DB blocks `UPDATE`/`DELETE` on `audit_logs`; contract tests green for auth/sites/sync. | 100–130 | **KES 2,800,000 – 4,000,000** |
| **Phase 2: Lab AST Intake, Breakpoints, Guidance & Bulk Import** | 5–6 wks | DB-backed versioned `breakpoint_versions`, `breakpoint_entries`, `clsi_rules` (strict `human_clinical`/`vet_clinical`/`ecoff` separation) + dual-approval UI; delete duplicated rules from `src/lib/clsiRules.ts` & `src/lib/standards.ts`; `LabQueuePage` blank S/I/R fix; `GuidancePage` explicit sector fix + version/abstention banners + `clinical_overrides`; async `import_worker` + quarantine CSV; signed offline rule bundle cache + version-drift review routing. | 100% golden fixtures pass & signed by microbiologist; 0 `"R"` defaults on malformed inputs; 0 vet→human fallbacks; 10k-row async CSV import passes; offline rule drift routes to `lab_queue`; override requires `reason_code`. | 100–125 | **KES 2,800,000 – 3,800,000** |
| **Phase 3: Surveillance, Antibiograms & Ward Cluster Detection** | 4 wks | `surveillance_worker` producing immutable `antibiogram_snapshots` (both `CLSI_M39_FIRST_ISOLATE` & `WHO_GLASS_SPECIMEN_FIRST`); remove `Watch` default & fabricated AWaRe formula (`analytics.py:1107–1108`); unbounded 14-day `cluster_alerts` sweep + `cluster_alert_isolates` + async `notification_worker`; `AnalyticsPage` cutover; geomasking & small-cell checks; automated staging backup/restore drill. | Snapshots match manual M39 & GLASS sample verification; `n=0` intrinsic cells suppress `%S`; cluster scan handles `>5k` isolates cleanly; restore drill meets RTO ≤ 4 hrs / RPO ≤ 5 min + audit-chain verify. | 65–85 | **KES 1,800,000 – 2,600,000** |
| **Phase 4: ML Governance & External Interoperability** | 5–7 wks | `ml_worker` async training + lineage manifest + DB `model_versions` registry + rollback + weekly PSI/calibration drift (remove auto-train from `predictor.py`); real **WHONET / HL7 FHIR R4** (fixed organism mapping) / **KHIS/DHIS2** (real HTTPS push + ACK) / **WHO GLASS** (frozen snapshot export) adapters; full Playwright E2E + `axe` A11y; independent pen-test & county pilot UAT. | Serving container cannot import `train_model.py`; synthetic models gated to shadow/pilot; FHIR validator passes; KHIS sandbox ACK reconciles idempotently; GLASS zero-PII & sum checks pass; 0 P0/P1 pen-test findings; pilot UAT signed off. | 110–140 | **KES 3,200,000 – 4,500,000** |
| **Total (Phases 0–4)** | **~21–26 wks** | End-to-end hardened OHAMRS-ready clinical & surveillance platform | Multi-county production pilot ready | **405–520** | **KES 11,500,000 – 16,300,000** |

## 3. Recurring Annual Infrastructure & Assurance (5–15 County Pilot)

| Line Item | Est. Annual Cost (KES) | Notes |
|---|---:|---|
| Managed PostgreSQL 16 (HA + PITR + encrypted backups), Redis, API/worker compute, Object Storage, KMS, Monitoring/Logs | **KES 1,200,000 – 2,400,000 / yr** | Varies by Kenya sovereign data center vs regional cloud (**OQ-1**). |
| Independent annual penetration test, DPIA refresh, and annual CLSI/EUCAST/GLASS rule-edition maintenance | **KES 800,000 – 1,500,000 / yr** | Excludes licensed standards subscription fees (**OQ-3**). |
| **Estimated Total Annual Run Rate** | **KES 2,000,000 – 3,900,000 / yr** | Scales roughly linearly with county count & isolate volume. |
