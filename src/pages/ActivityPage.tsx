import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { Card, EmptyState, ErrorState, Skeleton } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { AuditEvent } from '@/src/types/amr';

export function ActivityPage() {
  const { user } = useAuth();

  const eventsQuery = useQuery({
    queryKey: queryKeys.admin.auditEvents({ scope: 'self' }),
    queryFn: () => apiClient.get<{ items: AuditEvent[] }>(API_ENDPOINTS.admin.auditEvents),
    staleTime: STALE_TIMES.alerts,
  });

  if (eventsQuery.isLoading) {
    return (
      <div className="space-y-4 max-w-3xl">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (eventsQuery.isError) {
    return (
      <ErrorState
        message={isApiError(eventsQuery.error) ? eventsQuery.error.message : 'Failed to load recent activity.'}
        requestId={isApiError(eventsQuery.error) ? eventsQuery.error.requestId : undefined}
        onRetry={() => void eventsQuery.refetch()}
      />
    );
  }

  const events = eventsQuery.data?.items ?? [];

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">User Activity</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">My Recent Activity</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Signed in as <span className="font-mono">{user?.email}</span> ({user?.role}).
        </p>
      </div>

      {events.length === 0 ? (
        <EmptyState
          title="No recent activity recorded"
          description="Audited actions performed in this session will appear here."
        />
      ) : (
        <Card padding="md">
          <ul className="divide-y divide-[var(--border-primary)]">
            {events.map((ev) => (
              <li key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-mono font-semibold">{ev.action}</p>
                  <p className="text-[var(--text-muted)]">Resource: {ev.resource}</p>
                </div>
                <span className="font-mono text-[var(--text-muted)]">{ev.timestamp}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
