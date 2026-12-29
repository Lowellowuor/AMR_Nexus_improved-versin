# Clinical Continuity, Data Retention, and Compliance Runbook

Status: Operational Baseline (Shadow Mode Only)
Scope: AMR Nexus Surveillance and Pre-AST Decision Support Platform
Applicable Frameworks: Kenya Data Protection Act 2019, Kenya Digital Health Act 2023, ISO 27001, ISO 14971 (SaMD planning), HIPAA / GDPR Article 9 alignment where cross-border partners apply.

## 1. Safety Boundary and Clinical Governance

The bundled NCBI baseline model (`amr-ncbi-xgb-portable-v1`) runs strictly in shadow mode with `clinical_ready: false`. It must never be used as the sole basis for prescribing, withholding, or escalating antimicrobial therapy. All empiric therapy decisions remain governed by local hospital antibiograms, Kenyan national antimicrobial stewardship (AMS) guidelines, and the responsible clinician's judgment.

## 2. Clinical Downtime Standard Operating Procedure (SOP)

When AMR Nexus, hospital Wi-Fi, or laboratory middleware is unavailable, clinicians revert immediately to the facility downtime packet.

### 2.1 High-Acuity Workflow Fallbacks

| Workflow | Immediate Fallback | Mandatory Safety Check | Target Reconciliation |
| --- | --- | --- | --- |
| ED Sepsis Intake | Paper sepsis checklist and printed local antibiogram laminated at triage | Collect blood cultures before first antibiotic dose when safe; never delay first-hour sepsis bundle | Within 2 hours of recovery |
| ICU Ward Rounds | Printed 07:00 handover sheet with current cultures and renal function | Dual-check carbapenem and aminoglycoside dose adjustments with ICU pharmacist | Next round or within 2 hours |
| Operating Theatre Prophylaxis | Printed surgical prophylaxis card (cefazolin/ceftriaxone weight-based table) | Confirm allergy status verbally at WHO Surgical Safety Checklist time-out | End of theatre list |
| Microbiology AST Release | Direct telephone escalation from lab scientist to ward doctor for critical positives (blood, CSF, carbapenem-resistant isolates) | Read-back verification of patient ID, specimen ID, organism, and susceptibility | Immediate verbal log; digital sync within 2 hours |

### 2.2 Minimum Paper Fallback Fields

Every paper downtime entry must record:
1. Facility code and ward/unit.
2. Timestamp of specimen collection (EAT / UTC+3) and clinician initials.
3. Pseudonymized patient token or hospital MRN (stored inside locked ward binder, never shared over personal chat apps).
4. Specimen source, suspected syndrome, and suspected hospital vs. community onset.
5. Empiric regimen started, dose, route, and allergy confirmation.
6. Lab callback confirmation time and scientist name (for critical AST results).

### 2.3 Two-Hour Post-Outage Reconciliation

1. Assign one shift lead (AMS nurse or health records officer) per affected ward to collect downtime sheets.
2. Re-enter records using original specimen collection timestamps. If uploading via WHONET or FHIR, verify county code and `subject.reference` are present (the backend rejects incomplete payloads).
3. When confirming delayed lab outcomes on existing records, refresh the case list first. The API enforces optimistic concurrency (`CONFLICT_STALE_RECORD`, HTTP 409) so a late sync cannot silently overwrite a fresher AST confirmation.
4. Reconcile any break-glass sessions initiated during recovery within 24 hours in the Admin Break-Glass review queue.
5. Record outage root cause, duration, affected wards, and reconciliation completion time in the facility incident log.

## 3. Statutory Data Retention Matrix

Do not hard-delete clinical records or audit trails. Use soft-deletion (`deleted_at`, `deleted_by`, `delete_reason`) only for duplicate or erroneous entries.

| Record Category | Minimum Retention | Storage State | Legal / Operational Basis |
| --- | --- | --- | --- |
| Adult AST and Prediction Records | 10 years from last encounter | Active 2 years, encrypted archive 8 years | Kenya clinical records practice and longitudinal AMR surveillance |
| Pediatric / Minor Records | Until age 21 or 10 years post-encounter, whichever is longer | Encrypted archive with restricted access | Kenya Data Protection Act 2019 safeguards for children |
| Outbreak Investigation Dossiers | 15 years minimum | Immutable encrypted archive | National public health surveillance and retrospective auditing |
| Security Audit Logs (`audit_events`) | 7 years minimum | Append-only (database `BEFORE UPDATE`/`DELETE` triggers enforce immutability) | Non-repudiation, forensics, and regulatory inspection |
| Break-Glass Session Records | 7 years minimum | Append-only with mandatory 24-hour admin review outcome | Emergency access accountability |
| Browser Offline Queue | Session only (auto-cleared on 15-minute idle lock or logout) | WebCrypto AES-GCM-256 encrypted IndexedDB with non-extractable in-memory key | Prevents PHI remnants on shared ward workstations |

## 4. 72-Hour Breach Notification Playbook (Kenya ODPC Alignment)

1. **Hour 0 to 2 (Contain and Preserve):** Isolate affected account or host, rotate compromised credentials/JWT secrets, disable affected integrations, and export an integrity-hashed snapshot of `audit_events` and `break_glass_sessions`. Do not restart or wipe affected storage before capturing logs.
2. **Hour 2 to 12 (Triage and Scope):** Determine affected counties, record count, data classes exposed (clinical diagnoses, AST results, account credentials), and whether the incident involved unauthorized access, alteration, or loss of availability. Notify the Facility Data Protection Officer (DPO) and Clinical Safety Officer.
3. **Hour 12 to 48 (Draft Statutory Notice):** Prepare the written notification for the Office of the Data Protection Commissioner (ODPC) covering nature of breach, categories/approximate volume of affected records, DPO contact details, likely clinical/privacy consequences, and containment/remediation steps taken.
4. **Before Hour 72 (Submit and Notify):** File formal breach notification with ODPC under the Kenya Data Protection Act 2019 within 72 hours of becoming aware. Notify affected data subjects without undue delay if high risk to patient rights, safety, or privacy exists, coordinating with clinical leadership for patient safety messaging.
5. **Day 4 to 14 (Post-Incident Review):** Complete root-cause analysis, update threat controls, run credential/MFA re-verification across affected roles, and test restore backups in an isolated staging environment.

## 5. Vendor and Subprocessor DPA / BAA Tracker

No live identifiable patient data (PHI) may be transmitted to any external vendor until a signed Data Processing Agreement (DPA), cross-border transfer assessment (if hosted outside Kenya), and security review are recorded below.

| Vendor / Component | Purpose | Data Processed | DPA / BAA Status | Data Residency / Transfer Basis | Review Owner |
| --- | --- | --- | --- | --- | --- |
| Primary Cloud Host / Compute | API, database, encrypted backups | Pseudonymized AST, clinician accounts, audit logs | Pending local pilot signature | Target Kenya/regional region; verify before go-live | Platform Lead / DPO |
| SMTP / Email Provider | MFA notices, break-glass and outbreak alerts | Clinician emails, county-level alert metadata (no patient names) | Pending local pilot signature | TLS in transit; verify retention policy | IT Security |
| Alert Webhook Endpoint (`AMR_ALERT_WEBHOOK_URL`) | Failover alerting when SMTP fails | Aggregate outbreak/break-glass alert metadata | Internal / Pending verification | SSRF-guarded HTTPS endpoint only | IT Security |
| GitHub / CI (`ml-baseline-sync.yml`) | Source code and aggregate model metrics | Code and de-identified NCBI aggregate metrics only (zero PHI) | Active (public/private repo terms) | No PHI permitted in repo or CI logs | Engineering Lead |
| External Lab / EHR (WHONET / FHIR) | Isolate ingestion and AST confirmation | Pseudonymized isolate metadata and AST outcomes | Per-facility data sharing agreement | On-premise or VPN/TLS peering | Facility Medical Superintendent |

## 6. Pre-Pilot Release Gate Checklist

Before moving any facility beyond shadow mode:
- Enable managed PostgreSQL (`AMR_DATABASE_URL` via `backend/db_postgres.py` + `docker-compose.postgres.yml`) with automated encrypted daily backups and tested point-in-time restore, and smoke-test live PostgreSQL and XGBoost shadow inference inside the target Docker environment.
- *(Completed)* Exported and committed `ml/artifacts/ncbi_v1/amr_ncbi_preprocessor.json` (SHA-256 verified, `9/9`) so runtime inference uses the zero-pickle JSON encoder.
- Enforce MFA for all `admin` and `clinician` accounts and verify every shared ward tablet triggers the 15-minute auto-lock.
- Complete local Kenyan hospital validation and recalibration (minimum prospective paired evaluation against local culture results) and obtain institutional ethics / regulatory clearance.
