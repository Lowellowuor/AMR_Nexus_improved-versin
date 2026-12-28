import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  DataTable,
  type DataTableColumn,
  ErrorState,
  FilterBar,
  Modal,
  Skeleton,
  StatCard,
  useToast,
} from '@/src/design-system/primitives';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { AuditEvent } from '@/src/types/amr';
import type { BreakGlassSession } from '@/src/types/auth';

export function AdminAuditPage() {
  const rqClient = useQueryClient();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<'audit' | 'break_glass'>('audit');
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('all');
  const [reviewTarget, setReviewTarget] = useState<BreakGlassSession | null>(null);
  const [reviewNote, setReviewNote] = useState('');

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

  const breakGlassQuery = useQuery({
    queryKey: queryKeys.admin.breakGlass,
    queryFn: () => apiClient.get<{ items: BreakGlassSession[] }>(API_ENDPOINTS.admin.breakGlass),
    staleTime: STALE_TIMES.alerts,
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) =>
      apiClient.post<{ id: string; reviewed_by: string; reviewed_at: string }>(
        API_ENDPOINTS.admin.breakGlassReview(id),
        { review_note: note }
      ),
    onSuccess: () => {
      setReviewTarget(null);
      setReviewNote('');
      void rqClient.invalidateQueries({ queryKey: queryKeys.admin.breakGlass });
      void rqClient.invalidateQueries({ queryKey: queryKeys.admin.auditEvents() });
      pushToast({ title: 'Break-glass review recorded', tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to save review sign-off.',
        tone: 'critical',
      });
    },
  });

  const events = useMemo(() => eventsQuery.data?.items ?? [], [eventsQuery.data?.items]);
  const breakGlassItems = useMemo(
    () => breakGlassQuery.data?.items ?? [],
    [breakGlassQuery.data?.items]
  );
  const pendingReviewCount = useMemo(
    () => breakGlassItems.filter((item) => !item.reviewed_at).length,
    [breakGlassItems]
  );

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

  const auditColumns: DataTableColumn<AuditEvent>[] = [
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
          <p className="text-[11px] text-[var(--text-muted)]">
            {e.actor_role} · {e.ip_address}
          </p>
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
        <Badge tone={e.result === 'success' ? 'success' : 'critical'} label={e.result} />
      ),
    },
  ];

  const breakGlassColumns: DataTableColumn<BreakGlassSession>[] = [
    {
      key: 'granted_at',
      header: 'Granted / Expires',
      sortable: true,
      sortValue: (s) => s.granted_at,
      render: (s) => (
        <div className="font-mono text-[11px] tabular-nums space-y-0.5">
          <p>{s.granted_at}</p>
          <p className="text-[var(--text-muted)]">Exp: {s.expires_at}</p>
        </div>
      ),
    },
    {
      key: 'actor_email',
      header: 'Actor & Scope',
      render: (s) => (
        <div className="text-xs space-y-0.5">
          <p className="font-mono">{s.actor_email}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {s.actor_role} · Target: <span className="font-medium text-[var(--text-primary)]">{s.target_county}</span>
          </p>
        </div>
      ),
    },
    {
      key: 'reason_code',
      header: 'Reason & Justification',
      render: (s) => (
        <div className="text-xs space-y-0.5 max-w-sm">
          <p className="font-mono text-[11px] font-semibold">{s.reason_code}</p>
          <p className="text-[11px] text-[var(--text-secondary)]">{s.justification}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Review Status',
      render: (s) =>
        s.reviewed_at ? (
          <div className="space-y-1 text-[11px]">
            <Badge tone="success" label="Reviewed" />
            <p className="text-[var(--text-muted)]">
              {s.reviewed_by} · {s.review_note}
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Badge tone="warning" label="Pending 24h review" />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setReviewTarget(s);
                setReviewNote('');
              }}
            >
              Review
            </Button>
          </div>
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
        message={
          isApiError(eventsQuery.error) ? eventsQuery.error.message : 'Failed to load audit events.'
        }
        requestId={isApiError(eventsQuery.error) ? eventsQuery.error.requestId : undefined}
        onRetry={() => void eventsQuery.refetch()}
      />
    );
  }

  const totalCount = statsQuery.data?.total ?? events.length;
  const successCount =
    statsQuery.data?.success ?? events.filter((e) => e.result === 'success').length;
  const deniedCount =
    statsQuery.data?.denied_or_failed ?? events.filter((e) => e.result !== 'success').length;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Security & Compliance</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Audit Log &amp; Break-Glass Reviews
        </h1>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard label="Total logged events" value={totalCount} />
        <StatCard label="Successful actions" value={successCount} />
        <StatCard label="Denied / failed" value={deniedCount} />
        <StatCard label="Pending break-glass reviews" value={pendingReviewCount} />
      </div>

      <div
        role="tablist"
        aria-label="Security audit views"
        className="flex flex-wrap items-center gap-2 border-b border-[var(--border-primary)] pb-2"
      >
        <Button
          role="tab"
          aria-selected={activeTab === 'audit'}
          variant={activeTab === 'audit' ? 'primary' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('audit')}
        >
          Audit Log
        </Button>
        <Button
          role="tab"
          aria-selected={activeTab === 'break_glass'}
          variant={activeTab === 'break_glass' ? 'primary' : 'ghost'}
          size="sm"
          leftIcon={<ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={() => setActiveTab('break_glass')}
        >
          Break-Glass Reviews ({pendingReviewCount} pending)
        </Button>
      </div>

      {activeTab === 'audit' ? (
        <>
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

          <DataTable
            columns={auditColumns}
            rows={filtered}
            rowKey={(e) => e.id}
            caption="Security audit events"
          />
        </>
      ) : breakGlassQuery.isError ? (
        <ErrorState
          message={
            isApiError(breakGlassQuery.error)
              ? breakGlassQuery.error.message
              : 'Failed to load break-glass sessions.'
          }
          onRetry={() => void breakGlassQuery.refetch()}
        />
      ) : (
        <DataTable
          columns={breakGlassColumns}
          rows={breakGlassItems}
          rowKey={(s) => s.id}
          caption="Emergency break-glass access review queue"
        />
      )}

      <Modal
        isOpen={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title="Review emergency break-glass access"
        description={
          reviewTarget
            ? `${reviewTarget.actor_email} accessed ${reviewTarget.target_county} (${reviewTarget.reason_code}).`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={reviewMutation.isPending}
              disabled={reviewNote.trim().length < 3}
              onClick={() => {
                if (!reviewTarget) return;
                reviewMutation.mutate({ id: reviewTarget.id, note: reviewNote.trim() });
              }}
            >
              Record sign-off
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          {reviewTarget && (
            <div className="p-3 rounded-[var(--radius-card)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-1">
              <p className="font-medium text-[var(--text-primary)]">Clinician justification</p>
              <p className="text-[var(--text-secondary)]">{reviewTarget.justification}</p>
            </div>
          )}
          <div>
            <label htmlFor="bg-review-note" className="block font-medium text-[var(--text-secondary)]">
              Administrator review note
            </label>
            <textarea
              id="bg-review-note"
              rows={3}
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Document verification with ward/ICU lead or escalation outcome..."
              className="mt-1 w-full p-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
