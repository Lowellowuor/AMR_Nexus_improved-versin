import React, { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { apiClient } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { Button, useToast } from '@/src/design-system/primitives';
import { useOnlineStatus } from '@/src/hooks/useOnlineStatus';
import {
  getQueuedIsolates,
  removeQueuedIsolate,
  updateQueuedIsolateStatus,
  type QueuedIsolateRecord,
} from '@/src/lib/offlineQueue';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/src/lib/queryClient';

export function OfflineIndicator() {
  const { isOnline, lastOnlineAt } = useOnlineStatus();
  const { pushToast } = useToast();
  const rqClient = useQueryClient();
  const [queuedItems, setQueuedItems] = useState<QueuedIsolateRecord[]>([]);
  const [syncing, setSyncing] = useState(false);

  const pendingCount = queuedItems.length;

  const refreshQueueCount = async () => {
    try {
      const items = await getQueuedIsolates();
      setQueuedItems(items);
    } catch {
      setQueuedItems([]);
    }
  };

  const syncNow = async () => {
    if (!navigator.onLine || syncing) return;
    setSyncing(true);
    let synced = 0;
    let failed = 0;
    try {
      const items = await getQueuedIsolates();
      if (items.length === 0) return;
      for (const item of items) {
        try {
          await updateQueuedIsolateStatus(item.local_id, 'syncing');
          await apiClient.post(API_ENDPOINTS.predictions.create, {
            ...item.payload,
            idempotency_key: item.idempotency_key,
          });
          await removeQueuedIsolate(item.local_id);
          synced += 1;
        } catch (err) {
          failed += 1;
          await updateQueuedIsolateStatus(
            item.local_id,
            'error',
            err instanceof Error ? err.message : 'Sync failed'
          );
        }
      }
      if (synced > 0) {
        void rqClient.invalidateQueries({ queryKey: queryKeys.predictions.all });
        void rqClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
        pushToast({
          title: `Synced ${synced} offline field isolate(s) idempotently`,
          tone: 'success',
        });
      }
      if (failed > 0) {
        pushToast({
          title: `${failed} queued isolate(s) retained for retry`,
          tone: 'warning',
        });
      }
    } finally {
      setSyncing(false);
      void refreshQueueCount();
    }
  };

  useEffect(() => {
    void refreshQueueCount();
    const handleQueueUpdated = () => void refreshQueueCount();
    const handleOnline = () => {
      void syncNow();
    };
    window.addEventListener('amr-offline-queue-updated', handleQueueUpdated);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('amr-offline-queue-updated', handleQueueUpdated);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (isOnline && pendingCount === 0) {
    return null;
  }

  return (
    <div
      role="status"
      className="px-4 lg:px-6 py-2 bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-b border-[var(--status-warning-border)] flex flex-wrap items-center justify-between gap-3 text-xs"
    >
      <span className="inline-flex items-center gap-2 font-medium">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {!isOnline ? (
          <span>
            Offline draft mode active (cleared on sign-out). Queued records use idempotency keys
            {pendingCount > 0 ? ` (${pendingCount} waiting sync).` : '.'}
          </span>
        ) : (
          <span>
            {pendingCount} field isolate(s) waiting sync (
            {queuedItems.filter((i) => i.sync_status === 'error').length} retryable error).
          </span>
        )}
      </span>

      <div className="flex items-center gap-3 shrink-0">
        {lastOnlineAt && !isOnline && (
          <span className="font-mono tabular-nums">
            Last online {lastOnlineAt.toLocaleTimeString()}
          </span>
        )}
        {isOnline && pendingCount > 0 && (
          <Button
            variant="secondary"
            size="sm"
            loading={syncing}
            onClick={() => void syncNow()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden={true} />}
          >
            Sync {pendingCount} queued
          </Button>
        )}
      </div>
    </div>
  );
}
