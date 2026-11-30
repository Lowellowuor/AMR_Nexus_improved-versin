import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  DataTable,
  type DataTableColumn,
  ErrorState,
  FilterBar,
  Skeleton,
  StatCard,
} from '@/src/design-system/primitives';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { AuditEvent } from '@/src/types/amr';

export function AdminAuditPage() {
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('all');

  const eventsQuery = useQuery({
    queryKey: queryKeys.admin.auditEvents(),
    queryFn: () => apiClient.get<{ items: AuditEvent[] }>(API_ENDPOINTS.admin.auditEvents),
    staleTime: STALE_TIMES.alerts,
  });

  const statsQuery = useQuery({
    queryKey: queryKeys.admin.auditStats(),
    queryFn: () =>
      apiClient.get<{ total: number; success: number; denied_or_failed: number }>(
        API_ENDPOINTS.admin.auditStats
      ),
    staleTime: STALE_TIMES.alerts,
  });

  const events = useMemo(() => eventsQuery.data?.items ?? [], [eventsQuery.data?.items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (resultFilter !== 'all' && ev.result !== resultFilter) return false;
      if (!q) return true;
      return (
        ev.actor_email.toLowerCase().includes(q) ||
        ev.action.toLowerCase().includes(q) ||
        ev.resource.toLowerCase().includes(q)
      );
    });
  }, [events, search, resultFilter]);

  const columns: DataTableColumn<AuditEvent>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      sortable: true,
      sortValue: (e) => e.timestamp,
      render: (e) => <span className="font-mono text-xs tabular-nums">{e.timestamp}</span>,
    },
    {
      key: 'actor',
      header: 'Actor & IP',
      render: (e) => (
        <div className="text-xs">
          <p className="font-mono">{e.actor_email}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{e.actor_role} · {e.ip_address}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action & Resource',
      render: (e) => (
        <div className="text-xs">
          <p className="font-mono font-semibold">{e.action}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{e.resource}</p>
        </div>
      ),
    },
    {
      key: 'result',
      header: 'Result',
      render: (e) => (
        <Badge
          tone={e.result === 'success' ? 'success' : 'critical'}
          label={e.result}
        />
      ),
    },
  ];

  if (eventsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (eventsQuery.isError) {
    return (
      <ErrorState
        message={isApiError(eventsQuery.error) ? eventsQuery.error.message : 'Failed to load audit events.'}
        requestId={isApiError(eventsQuery.error) ? eventsQuery.error.requestId : undefined}
        onRetry={() => void eventsQuery.refetch()}
      />
    );
  }

  const totalCount = statsQuery.data?.total ?? events.length;
  const successCount = statsQuery.data?.success ?? events.filter((e) => e.result === 'success').length;
  const deniedCount = statsQuery.data?.denied_or_failed ?? events.filter((e) => e.result !== 'success').length;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Security & Compliance</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Audit Log (Read-Only)</h1>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total logged events" value={totalCount} />
        <StatCard label="Successful actions" value={successCount} />
        <StatCard label="Denied / failed" value={deniedCount} />
      </div>

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter by actor, action, or resource..."
        hasActiveFilters={Boolean(search || resultFilter !== 'all')}
        onReset={() => {
          setSearch('');
          setResultFilter('all');
        }}
      >
        <select
          aria-label="Filter by result"
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Results</option>
          <option value="success">Success</option>
          <option value="denied">Denied</option>
          <option value="failure">Failure</option>
        </select>
      </FilterBar>

      <DataTable columns={columns} rows={filtered} rowKey={(e) => e.id} caption="Security audit events" />
    </div>
  );
}
