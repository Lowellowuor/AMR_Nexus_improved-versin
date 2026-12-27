const DB_NAME = 'amr_nexus_offline_db';
const STORE_NAME = 'queued_isolates';
const DB_VERSION = 1;

export interface QueuedIsolateRecord {
  local_id: string;
  idempotency_key: string;
  queued_at: string;
  sync_status: 'queued' | 'syncing' | 'error';
  last_error?: string;
  payload: Record<string, unknown>;
}

interface StoredQueueRow {
  local_id: string;
  idempotency_key: string;
  queued_at: string;
  sync_status: 'queued' | 'syncing' | 'error';
  last_error?: string;
  encrypted?: boolean;
  iv?: string;
  ciphertext?: string;
  payload?: Record<string, unknown>;
}

let sessionQueueKey: CryptoKey | null = null;

function hasWebCrypto(): boolean {
  return typeof crypto !== 'undefined' && typeof crypto.subtle !== 'undefined';
}

async function getSessionCryptoKey(): Promise<CryptoKey | null> {
  if (!hasWebCrypto()) return null;
  if (!sessionQueueKey) {
    sessionQueueKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false, // non-extractable
      ['encrypt', 'decrypt']
    );
  }
  return sessionQueueKey;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function sealPayload(
  payload: Record<string, unknown>
): Promise<Pick<StoredQueueRow, 'encrypted' | 'iv' | 'ciphertext' | 'payload'>> {
  const key = await getSessionCryptoKey();
  if (!key) {
    return { encrypted: false, payload };
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    encrypted: true,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

async function openPayload(row: StoredQueueRow): Promise<Record<string, unknown> | null> {
  if (!row.encrypted) {
    return row.payload ?? {};
  }
  if (!row.iv || !row.ciphertext || !sessionQueueKey) {
    return null;
  }
  try {
    const iv = base64ToBytes(row.iv);
    const cipherBytes = base64ToBytes(row.ciphertext);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      sessionQueueKey,
      cipherBytes as BufferSource
    );
    return JSON.parse(new TextDecoder().decode(plainBuf)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'local_id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function notifyQueueUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('amr-offline-queue-updated'));
  }
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `idem_${crypto.randomUUID()}`;
  }
  return `idem_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}

export async function enqueueIsolate(payload: Record<string, unknown>): Promise<QueuedIsolateRecord> {
  const db = await openDb();
  const idempotencyKey =
    typeof payload.idempotency_key === 'string' && payload.idempotency_key.trim()
      ? payload.idempotency_key.trim()
      : generateIdempotencyKey();
  const normalizedPayload = { ...payload, idempotency_key: idempotencyKey };
  const sealed = await sealPayload(normalizedPayload);
  const stored: StoredQueueRow = {
    local_id: `offline_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
    idempotency_key: idempotencyKey,
    queued_at: new Date().toISOString(),
    sync_status: 'queued',
    ...sealed,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(stored);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyQueueUpdated();
  return {
    local_id: stored.local_id,
    idempotency_key: stored.idempotency_key,
    queued_at: stored.queued_at,
    sync_status: stored.sync_status,
    payload: normalizedPayload,
  };
}

export async function getQueuedIsolates(): Promise<QueuedIsolateRecord[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openDb();
  const rows = await new Promise<StoredQueueRow[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as StoredQueueRow[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  const decoded: QueuedIsolateRecord[] = [];
  for (const row of rows) {
    const payload = await openPayload(row);
    if (!payload) continue;
    decoded.push({
      local_id: row.local_id,
      idempotency_key: row.idempotency_key,
      queued_at: row.queued_at,
      sync_status: row.sync_status,
      last_error: row.last_error,
      payload,
    });
  }
  return decoded.sort((a, b) => a.queued_at.localeCompare(b.queued_at));
}

export async function updateQueuedIsolateStatus(
  localId: string,
  syncStatus: QueuedIsolateRecord['sync_status'],
  lastError?: string
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(localId);
    getReq.onsuccess = () => {
      const existing = getReq.result as StoredQueueRow | undefined;
      if (existing) {
        existing.sync_status = syncStatus;
        existing.last_error = lastError;
        store.put(existing);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyQueueUpdated();
}

export async function removeQueuedIsolate(localId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(localId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyQueueUpdated();
}

export async function clearOfflineQueue(): Promise<void> {
  sessionQueueKey = null;
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyQueueUpdated();
  } catch {
    // ignore cleanup failures on sign-out
  }
}
