# Key Rotation, SBOM & Audit Retention Runbooks (P2-9, P2-10)

## 1. Key Rotation & Re-Keying Strategy

### `AMR_JWT_SECRET` (Session Signing)
1. Generate a new 64-char hex secret (`python3 -c 'import secrets; print(secrets.token_hex(32))'`).
2. Rotate during a planned maintenance window (existing bearer tokens expire immediately, forcing clean re-authentication; verify `AMR_JWT_SECRET != AMR_PSEUDONYM_KEY`).
3. Recommended interval: every **90 days** or immediately on suspected compromise.

### `AMR_PSEUDONYM_KEY` (Longitudinal Patient Linkage)
- **Never overwrite `AMR_PSEUDONYM_KEY` in place without a re-keying migration**, or repeat isolates for the same patient will hash to new `pt_hmac_*` IDs and break CLSI M39 deduplication and prior-colonization alerts.
- Planned dual-key rotation workflow:
  1. Introduce versioned prefix format (`pt_hmac_v2_<32hex>`) alongside legacy `pt_hmac_`.
  2. Read path checks both `v2` (new key) and `v1` (old key) while keeping old key read-only inside a restricted secret manager.
  3. Re-hash raw identifiers only inside the secure hospital LIS/WHONET source boundary (never store raw MRNs in AMR Nexus).
  4. Retire `v1` after the 365-day CLSI M39 deduplication window completes.

## 2. SBOM Generation

Generate Software Bill of Materials artifacts during release tagging:
```bash
# Node frontend SBOM (CycloneDX)
npx --yes @cyclonedx/cyclonedx-npm --output-file sbom-frontend.cdx.json

# Container image SBOM (Syft or Trivy)
trivy image --format cyclonedx --output sbom-backend.cdx.json amr-nexus-backend:ci
```

## 3. `audit_events` Retention, Archival & Disaster Recovery

- **Retention Floor:** 7 years (Kenya DPA 2019 & clinical accountability policy).
- **Tiering Plan (PostgreSQL):**
  - **Hot (0-12 months):** primary `audit_events` partition with B-tree indexes on `(timestamp DESC)` and `(actor_email, timestamp DESC)`.
  - **Warm (12-36 months):** detached yearly partitions compressed with `pg_dump --format=custom`, SHA-256 checksummed, AES-256 encrypted.
  - **Cold (3-7 years):** immutable WORM/object-lock S3-compatible bucket (`scheduled_backup.sh` + offsite target).
- **Targets:** `RTO <= 4 hours`, `RPO <= 5 minutes` (via `archive_timeout=300` WAL archiving in `docker-compose.postgres.yml`).
- **Restore Drill Cadence:** run `python3 backend/scripts/verify_backup_restore.py` quarterly and record SHA-256 verification output.
