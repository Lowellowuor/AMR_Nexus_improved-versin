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
  const record: QueuedIsolateRecord = {
    local_id: `offline_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
    idempotency_key: idempotencyKey,
    queued_at: new Date().toISOString(),
    sync_status: 'queued',
    payload: { ...payload, idempotency_key: idempotencyKey },
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyQueueUpdated();
  return record;
}

export async function getQueuedIsolates(): Promise<QueuedIsolateRecord[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openDb();
  const items = await new Promise<QueuedIsolateRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as QueuedIsolateRecord[]) || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return items.sort((a, b) => a.queued_at.localeCompare(b.queued_at));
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
      const existing = getReq.result as QueuedIsolateRecord | undefined;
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
