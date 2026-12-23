# 05 — Offline-First & Field-Capture Sync Specification

> **Authority Trace:** `[CSDB]` reliable site-to-central capture & feedback · `[OHAMRS]` remote Kenyan county/field facility realities · `[CLSI/EUCAST]` backend single source of truth with signed provisional offline cache · `[GLASS]` duplicate-safe longitudinal linkage.

## 1. Storage Architecture (Replaces `src/lib/offlineQueue.ts`)

- **Browser Database:** IndexedDB `amr_nexus_offline_v2` (no clinical or sampling-site data ever stored in `localStorage` or `sessionStorage`).
- **Object Stores:**
  1. `outbox` — `keyPath: 'local_id'`; indexes: `by_owner_status(owner_user_id, sync_status)`, `by_next_retry(next_retry_at)`, `by_idempotency(idempotency_key)` *(unique)*.
  2. `ref_cache` — `keyPath: 'cache_key'`; stores signed read-only breakpoint/organism/antimicrobial bundle, site catalog, and `server_time_offset_ms`.

## 2. Outbox Item Schema

| Field | Type | Description |
|---|---|---|
| `local_id` | `string` (UUIDv7) | Monotonically ordered client primary key |
| `idempotency_key` | `string` (UUIDv4) | Generated **once** at capture; never regenerated on retry |
| `entity_type` | `'sample' \| 'site_readiness' \| 'lab_event'` | Target sync entity |
| `schema_version` | `number` | Payload contract version (e.g., `2`) |
| `base_server_version` | `number \| null` | Optimistic lock baseline for updates (`null` for new captures) |
| `rule_bundle_version` | `string` | Active signed cache version on device at capture time |
| `model_version` | `string \| null` | Last known active model version (if applicable) |
| `owner_user_id` | `string` | Isolates queues across users sharing the same tablet |
| `device_id` | `string` | Stable per-browser-profile installation UUID |
| `device_captured_at` | `string` (ISO-8601 UTC) | Client wall-clock timestamp at capture |
| `device_monotonic_seq` | `number` | Local sequence counter to detect rollback/tampering |
| `encryption_iv` | `string` (base64) | Unique 96-bit AES-GCM IV per item |
| `ciphertext` | `ArrayBuffer` | AES-256-GCM encrypted JSON payload |
| `payload_sha256` | `string` | Integrity digest checked prior to upload and on server |
| `sync_status` | enum | `queued \| syncing \| synced \| conflict \| failed_retryable \| failed_permanent` |
| `attempt_count` | `number` | Total upload attempts (`0..10` auto cap) |
| `next_retry_at` | `string \| null` | Earliest next automatic retry timestamp |
| `last_error_code` | `string \| null` | RFC 9457 error code |
| `last_error_message` | `string \| null` | User-facing recovery message |
| `server_entity_id` | `string \| null` | Assigned canonical server UUID on `accepted`/`duplicate` |

## 3. Encryption at Rest & Shared-Tablet Isolation

- **Cipher:** WebCrypto **AES-256-GCM** per record with unique random 96-bit IV.
- **Key Hierarchy:** Per-user/device **DEK** (256-bit) wrapped by a **KEK** derived via high-iteration PBKDF2 / Argon2id from the user's offline unlock PIN (or WebAuthn PRF secret where supported). Wrapped DEK stored in IndexedDB metadata; plaintext DEK/KEK reside **strictly in memory** and are wiped on lock/sign-out.
- **Shared-device isolation:** Every query filters by `owner_user_id`. User B signing into a tablet cannot decrypt, inspect, retry, or delete User A's queued items.

## 4. Sign-Out & Offline Session Expiry Policy

- **CRITICAL FIX (replaces `AuthContext.tsx:153,167`):** Normal `logout()`, `logoutAll()`, or JWT expiry **MUST NEVER delete unsynced records**. It wipes in-memory keys (locking the queue) and displays: `"N encrypted unsynced record(s) safely retained for <user>."`
- Only an explicit, typed-confirmation **Owner/Admin Secure Wipe** (audited once online) may purge unsynced local records.
- **Offline grace window:** Offline capture permitted up to **72 hours** (default proposal — confirm **OQ-4**) after the last successful online authentication, with a **15-minute idle PIN lock**. Once the grace window expires, the queue becomes locked read-only until online re-authentication succeeds.

## 5. Sync Transport, Retry, Backoff & Partial Batch Safety

- Upload ordered oldest-first in batches of max **`25` items** via `POST /api/v1/sync/batches`.
- **Partial batch success:** Server evaluates each item independently (`accepted` / `duplicate` / `conflict` / `rejected`). One bad record never blocks the other 24.
- **Retry / backoff schedule:**
  - Network failure, `429`, `5xx`: `next_retry_at = now + min(60 min, 15 s * 2^attempt) * random(0.5, 1.0)` (honors `Retry-After`). Cap at **10 automatic retries**, then transition to `failed_permanent`.
  - Validation errors (`422`): move immediately to `failed_permanent` (never retry-loop) with editable field recovery UI.
- **Synced retention:** Retain `synced` receipts locally for 7 days (encrypted metadata only, ciphertext scrubbed immediately on server ACK) for user confidence, then prune.

## 6. Duplicate Prevention & Conflict Resolution

- **Transport-level dedupe:** Server checks `UNIQUE(offline_queue_items.idempotency_key)`. Replay returns `outcome: "duplicate"` + existing `server_entity_id`; client marks `synced`.
- **Clinical natural-key warning:** If a *different* `idempotency_key` matches `(subject_token, specimen_type_code, collection_date, site_id)`, server **accepts** the record and flags `POSSIBLE_DUPLICATE_REVIEW` in `lab_queue` — never silently drops a clinical specimen.
- **Mutable record conflicts (`site_readiness`, `lab_event`):** Optimistic concurrency via `base_server_version`. Mismatch returns `outcome: "conflict"` with `{ server_version, server_snapshot, diff_fields }`. **No silent last-write-wins:** user resolves explicitly in Sync Drawer (*Keep Server*, *Re-apply Mine*, or *Merge Fields*), writing `SYNC_CONFLICT_RESOLVED` to `audit_logs`.

## 7. Clock-Skew Handling

- On every online API response, compute `server_time_offset_ms = Date.parse(response.headers['date']) - Date.now()` and persist in `ref_cache`.
- Include `device_captured_at` and `device_monotonic_seq` on upload; server records `clock_skew_ms = server_received_at - device_captured_at`.
- Server uses **`server_received_at`** for audit logs, SLAs, and ordering; flags/rejects `device_captured_at` > 24h in future or > 365d in past unless explicitly marked retrospective entry.

## 8. Breakpoint & Model Version Drift While Offline

- Offline client previews AST using the signed read-only `ref_cache` bundle, prominently badged **`"Offline Provisional — Server Re-Verification Required"`**.
- On sync, the server **always re-interprets raw MIC/zone values** under the **currently approved active breakpoint bundle**:
  - Persists both `device_rule_version` and `active_rule_version`.
  - If `interpreted_sir` differs from the offline provisional call: sets `rule_drift_flagged = true`, routes isolate to `lab_queue` (`RULE_VERSION_DRIFT_REVIEW`), and emits `RULE_VERSION_DRIFT_FLAGGED` audit event.
- If `client_model_version != active_model_version`, server re-scores pre-AST predictions using the active pinned model and preserves the drift note.
- After each successful sync batch, client checks `GET /breakpoints/bundle` (`If-None-Match`) and verifies Ed25519 signature + SHA-256 checksum before updating `ref_cache`.

## 9. User-Visible States & Recovery Drawer (`OfflineIndicator.tsx`)

| State | Banner Text & Visual Tone | Available User Actions |
|---|---|---|
| Online, queue empty | Subtle/hidden synced state | — |
| Offline, queue > 0 | Warning: `"Offline draft mode · N encrypted record(s) queued"` | Open Sync Drawer; view provisional badge notice |
| Syncing | Neutral: `"Syncing X of Y records..."` | View live per-item progress |
| Partial error / conflict | Critical/Warning: `"K record(s) need attention (C conflict, E error)"` | Edit failed `422` fields & retry; resolve conflict diff; owner-only audited CSV backup |
| Offline auth expired | Warning: `"Offline session expired · Sign in online to unlock & sync N records"` | Re-authenticate online |
| Logged out w/ queued | Login notice: `"N encrypted record(s) retained for previous user"` | Original user signs in to resume sync |
