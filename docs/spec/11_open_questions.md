# 11: Open Questions & Assumptions (Pre-Phase 1 Decision Register)

> **Rule:** Anything that cannot be directly traced to an authoritative standard or existing verified codebase fact is recorded below as an explicit Assumption or Open Question (`OQ-*`). **Do not start Phase 1 implementation until OQ-1 through OQ-6 have recorded owners and decisions.**

## 1. Key Planning Assumptions

1. **Deployment target:** Multi-site Kenyan pilot across Human, Animal, and Environment sectors using central PostgreSQL 16 and offline-capable browser PWAs. An optional SQLCipher facility LAN gateway (`edge-agent/`) is scoped out of Phase 1 unless mandated by **OQ-1**.
2. **Legacy data disposition:** Current prototype records in `backend/data/amr_nexus.db` include development/synthetic surveillance data; production go-live begins from verified clinical imports or quarantined pilot migration, never mixed silently with demo records.
3. **Rule sourcing:** Official breakpoints, ECOFF cutoffs, and expert rules are supplied and verified from licensed publications by appointed microbiology/AMS leads, never generated or inferred by software engineers or LLMs.
4. **Standards alignment:** Public-health exports target active WHO GLASS, WHONET, HL7 FHIR R4, and Kenya KHIS/DHIS2 specifications; exact edition/UID bindings are confirmed under **OQ-5**.

## 2. Open Questions Register (`[OQ]`)

| ID | Category | Question Requiring Stakeholder Decision | Blocking Phase | Accountable Owner | Status |
|---|---|---|---|---|---|
| **OQ-1** | Hosting, Sovereignty & Edge | Which Kenya in-country data center or approved cloud region will host central PostgreSQL 16 and PITR backups? Is a facility LAN SQLCipher `edge-agent` required for Phase 1 pilot labs, or is browser PWA encrypted IndexedDB sufficient? | Phase 1 | MoH ICT / DPO | Open |
| **OQ-2** | Identity Provider (OIDC) | Should the platform integrate with an existing MoH/county SSO IdP (Keycloak / Entra ID / national IAM), or deploy a self-hosted Keycloak instance in Phase 1? | Phase 1 | MoH ICT / Security Lead | Open |
| **OQ-3** | Breakpoint Licensing & Approvers | Which exact editions of CLSI M100, EUCAST, CLSI VET01, and EUCAST ECOFF are licensed for production use and **redistribution inside signed offline browser caches**? Who are the named `micro_approver` and `ams_approver` signers (and deputies)? | Phase 2 | National Reference Lab / AMS Lead | Open |
| **OQ-4** | Offline Session & Shared Tablet Policy | Confirm maximum offline authentication grace window (proposed: **72 hours**), idle PIN lock timeout (proposed: **15 minutes**), and SOP for lost/stolen tablets and emergency owner-only encrypted wipe. | Phase 1 | Security Lead / County Lab Leads | Open |
| **OQ-5** | KHIS / FHIR / GLASS Integration Specs | Provide official **Kenya KHIS/DHIS2** `dataSet`, `dataElement`, `categoryOptionCombo`, and MFL `orgUnit` UIDs (replacing placeholder `KE_COUNTY_*` codes); confirm target **Kenya HIE FHIR R4 IG** version and endpoints; confirm target **WHO GLASS** manual export edition & test credentials. | Phase 4 (draft in Phase 0) | Health Info / Interop Lead | Open |
| **OQ-6** | Legal, Consent, Retention & ML Training Basis | Confirm statutory retention schedules (clinical isolates vs immutable `audit_logs` vs `sync_batches` vs export payloads), DPIA sign-off requirements, lawful basis / ethics exemption for secondary ML training, and whether models with `synthetic_weight > 0` are restricted to **shadow-only** evaluation until `N` real confirmed Kenyan isolates accumulate. | Phase 1 (DPIA) / Phase 4 (ML) | Legal Counsel / DPO / Ethics Board | Open |
| **OQ-7** | Clinical ML Thresholds & UX Copy | Confirm acceptable validation gates (AUROC/AUPRC/calibration slope/subgroup gap ceiling), syndrome-specific FN/FP error-cost ratios, exact OOD `anomaly_score` cutoff, and approved clinician-facing wording for `conformal_abstain` and `"decision support, not diagnosis"` banners. | Phase 2 (copy) / Phase 4 (ML) | Clinical AMS Committee | Open |
| **OQ-8** | ML Engine & Cluster Thresholds | Keep pure-Python `backend/ml/xgboost_engine.py` for zero-dependency portability, or adopt native `xgboost` inside `ml_worker`? Confirm formal IPC ward cluster trigger criteria beyond prototype defaults (`>= 2` distinct patients within 14 days for hospital-origin / critical-care wards). | Phase 3 (clusters) / Phase 4 (ML) | ML Lead / IPC Lead | Open |
| **OQ-9** | AWaRe Consumption (DDD) Data Source | Will pharmacy/KEMSA/DHIS2 antibiotic consumption (DDD per 1,000 patient-days / DID) data be integrated so the UNGA 2030 ≥ 70% Access target is measured properly, or should `AnalyticsPage` display *"Consumption data not yet linked. Showing diagnostic AST panel mix only"*? | Phase 3 | National AMS / Pharmacy Lead | Open |

## 3. Sign-Off Record (Phase 0 Exit)

| Role | Name | Signature / Ref | Date |
|---|---|---|---|
| Principal Solutions Architect | | | |
| Clinical Microbiology Lead (`micro_approver`) | | | |
| AMS Lead (`ams_approver`) | | | |
| Data Protection Officer (DPO) | | | |
| Health Information / Interop Lead | | | |
| MoH Programme Owner | | | |
