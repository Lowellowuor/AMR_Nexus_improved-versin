import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, Radio, Wifi } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
  Modal,
  StatCard,
  Tabs,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { AlertItem } from '@/src/types/amr';

export function AlertsPage() {
  const { user } = useAuth();
  const isReadOnly = user?.role === 'viewer';
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const [statusTab, setStatusTab] = useState<'all' | 'open' | 'acknowledged' | 'resolved'>('all');
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [activeAlertId, setActiveAlertId] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');

  const alertsQuery = useQuery({
    queryKey: queryKeys.alerts.list(),
    queryFn: () => apiClient.get<{ items: AlertItem[] }>(API_ENDPOINTS.alerts.list),
    staleTime: STALE_TIMES.alerts,
  });

  const allAlerts = useMemo(
    () =>
      (alertsQuery.data?.items ?? []).filter(
        (a) => !user?.county || a.county === user.county
      ),
    [alertsQuery.data?.items, user?.county]
  );

  const activeAlert = useMemo(
    () => allAlerts.find((a) => a.id === activeAlertId) ?? null,
    [allAlerts, activeAlertId]
  );

  const invalidateAlerts = () => {
    void rqClient.invalidateQueries({ queryKey: queryKeys.alerts.all });
    void rqClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
  };

  const simulateMutation = useMutation({
    mutationFn: () => apiClient.post<AlertItem>(API_ENDPOINTS.alerts.simulate),
    onSuccess: (nextAlert) => {
      invalidateAlerts();
      pushToast({
        title: 'Critical Surveillance Alert',
        description: nextAlert.title,
        tone: 'critical',
      });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to simulate alert.', tone: 'error' });
    },
  });

  const bulkAckMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiClient.post<{ acknowledged_count: number }>(API_ENDPOINTS.alerts.bulkAcknowledge, { ids }),
    onSuccess: (res) => {
      setSelectedIds([]);
      setBulkConfirmOpen(false);
      invalidateAlerts();
      pushToast({ title: `${res.acknowledged_count} alert(s) acknowledged`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Bulk acknowledge failed.', tone: 'error' });
    },
  });

  const alertActionMutation = useMutation({
    mutationFn: ({ url, body }: { url: string; body?: Record<string, unknown> }) =>
      apiClient.post<AlertItem>(url, body),
    onSuccess: () => {
      invalidateAlerts();
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to update alert.', tone: 'error' });
    },
  });

  const filteredAlerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allAlerts.filter((a) => {
      if (statusTab !== 'all' && a.status !== statusTab) return false;
      if (severityFilter && a.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.county.toLowerCase().includes(q) ||
        a.pathogen.toLowerCase().includes(q)
      );
    });
  }, [allAlerts, statusTab, severityFilter, search]);

  const criticalOpen = allAlerts.filter(
    (a) => a.severity === 'Critical' && a.status !== 'resolved'
  );
  const breachedCount = allAlerts.filter((a) => a.sla_status === 'breached').length;

  const handleAssignToMe = (alert: AlertItem) => {
    const assignee = user?.full_name || user?.email || 'Assigned Officer';
    alertActionMutation.mutate(
      { url: API_ENDPOINTS.alerts.assign(alert.id), body: { assigned_to: assignee } },
      { onSuccess: () => pushToast({ title: `Assigned alert ${alert.id}`, tone: 'info' }) }
    );
  };

  const handleAcknowledge = (alert: AlertItem) => {
    alertActionMutation.mutate(
      { url: API_ENDPOINTS.alerts.acknowledge(alert.id) },
      { onSuccess: () => pushToast({ title: 'Alert acknowledged', tone: 'info' }) }
    );
  };

  const handleResolve = (alert: AlertItem) => {
    alertActionMutation.mutate(
      {
        url: API_ENDPOINTS.alerts.resolve(alert.id),
        body: { resolution_notes: resolutionNote.trim() || 'Resolved by surveillance team.' },
      },
      {
        onSuccess: () => {
          setResolutionNote('');
          setActiveAlertId(null);
          pushToast({ title: `Alert ${alert.id} marked resolved`, tone: 'success' });
        },
      }
    );
  };

  if (alertsQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={4} />;
  }

  if (alertsQuery.isError) {
    return (
      <ErrorState
        message={isApiError(alertsQuery.error) ? alertsQuery.error.message : 'Failed to load alerts.'}
        onRetry={() => void alertsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Real-Time Operations</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Surveillance Alerts
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]">
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Surveillance feed connected</span>
          </span>
          {!isReadOnly && (
            <Button
              variant="secondary"
              size="sm"
              loading={simulateMutation.isPending}
              onClick={() => simulateMutation.mutate()}
              leftIcon={<Radio className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Simulate live critical alert
            </Button>
          )}
        </div>
      </div>

      {/* 2. Critical Banner */}
      {criticalOpen.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-[var(--radius-card)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-xs"
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {criticalOpen.length} unresolved Critical alert(s) requiring immediate clinical and
              public-health escalation.
            </span>
          </span>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setStatusTab('open');
              setSeverityFilter('Critical');
            }}
          >
            Focus critical alerts
          </Button>
        </div>
      )}

      {/* 3. Status Tabs */}
      <Tabs
        ariaLabel="Alert status tabs"
        activeId={statusTab}
        onChange={(id) => setStatusTab(id as typeof statusTab)}
        items={[
          { id: 'all', label: 'All', count: allAlerts.length },
          { id: 'open', label: 'Open', count: allAlerts.filter((a) => a.status === 'open').length },
          {
            id: 'acknowledged',
            label: 'Acknowledged',
            count: allAlerts.filter((a) => a.status === 'acknowledged').length,
          },
          {
            id: 'resolved',
            label: 'Resolved',
            count: allAlerts.filter((a) => a.status === 'resolved').length,
          },
        ]}
      />

      {/* 4. Filters */}
      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search alerts by title, county, or pathogen..."
        hasActiveFilters={Boolean(search || severityFilter)}
        onReset={() => {
          setSearch('');
          setSeverityFilter('');
        }}
      >
        <select
          aria-label="Filter by severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </FilterBar>

      {/* 5. Stats Panel (4 cells) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total visible" value={allAlerts.length} />
        <StatCard label="Critical unresolved" value={criticalOpen.length} />
        <StatCard label="SLA breached" value={breachedCount} />
        <StatCard
          label="Escalated"
          value={allAlerts.filter((a) => a.escalated).length}
        />
      </div>

      {/* 6. Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <Card padding="sm" className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium tabular-nums">
            {selectedIds.length} alert(s) selected
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
              Clear selection
            </Button>
            <Button variant="primary" size="sm" onClick={() => setBulkConfirmOpen(true)}>
              Bulk acknowledge
            </Button>
          </div>
        </Card>
      )}

      {/* 7. Alert List */}
      {filteredAlerts.length === 0 ? (
        <EmptyState
          title="No alerts match current filters"
          description="Try clearing severity or search filters, or switch status tabs."
        />
      ) : (
        <div className="space-y-3">
          {filteredAlerts.map((alt) => {
            const isSelected = selectedIds.includes(alt.id);
            return (
              <Card key={alt.id} padding="md" className="space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {!isReadOnly && (
                      <input
                        type="checkbox"
                        aria-label={`Select alert ${alt.id}`}
                        checked={isSelected}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(alt.id)
                              ? prev.filter((x) => x !== alt.id)
                              : [...prev, alt.id]
                          )
                        }
                        className="mt-1 accent-[var(--accent-teal)]"
                      />
                    )}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge preset="severity" label={alt.severity} />
                        <Badge preset="sla" label={alt.sla_status} />
                        {alt.escalated && <Badge tone="warning" label="Auto-escalated" />}
                        <span className="text-xs font-mono text-[var(--text-muted)]">
                          {alt.county} · {alt.sector} · Age {alt.age_hours}h
                        </span>
                      </div>
                      <h2 className="font-display text-base font-semibold">{alt.title}</h2>
                      <p className="text-xs text-[var(--text-secondary)]">{alt.description}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setActiveAlertId(alt.id)}>
                      {isReadOnly ? 'Inspect' : 'Inspect & Resolve'}
                    </Button>
                  </div>
                </div>

                <div className="pl-7 flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
                  <span>Root-cause hint: {alt.root_cause_hint}</span>
                  <span>Assignee: {alt.assigned_to || 'Unassigned'}</span>
                  {alt.case_id && (
                    <Link to={`/cases/${encodeURIComponent(alt.case_id)}`} className="text-[var(--accent-teal-text)] hover:underline">
                      Case {alt.case_id}
                    </Link>
                  )}
                  {alt.action_id && (
                    <Link to="/actions" className="text-[var(--accent-teal-text)] hover:underline">
                      Linked Action
                    </Link>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Alert Detail Drawer */}
      <Drawer
        isOpen={Boolean(activeAlert)}
        onClose={() => setActiveAlertId(null)}
        title={activeAlert?.title || 'Alert Detail'}
        subtitle={activeAlert ? `${activeAlert.county} · ${activeAlert.pathogen}` : undefined}
      >
        {activeAlert && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge preset="severity" label={activeAlert.severity} />
              <Badge preset="sla" label={activeAlert.sla_status} />
              <span className="font-mono text-[var(--text-muted)]">Status: {activeAlert.status}</span>
            </div>

            <p className="text-sm text-[var(--text-secondary)]">{activeAlert.description}</p>

            <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-1">
              <p><strong>Root-cause hint:</strong> {activeAlert.root_cause_hint}</p>
              <p><strong>Assignee:</strong> {activeAlert.assigned_to || 'Unassigned'}</p>
            </div>

            {isReadOnly ? (
              <p className="text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-primary)]">
                Read-only viewer role: alert assignment, acknowledgement, and resolution require clinician, analyst, or administrator permissions.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={alertActionMutation.isPending}
                    onClick={() => handleAssignToMe(activeAlert)}
                  >
                    Assign to me
                  </Button>
                  {activeAlert.status === 'open' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={alertActionMutation.isPending}
                      onClick={() => handleAcknowledge(activeAlert)}
                    >
                      Acknowledge
                    </Button>
                  )}
                </div>

                {activeAlert.status !== 'resolved' && (
                  <div className="space-y-2 pt-3 border-t border-[var(--border-primary)]">
                    <label htmlFor="resolution-note" className="block font-medium text-[var(--text-secondary)]">
                      Resolution notes
                    </label>
                    <textarea
                      id="resolution-note"
                      rows={3}
                      value={resolutionNote}
                      onChange={(e) => setResolutionNote(e.target.value)}
                      placeholder="Document containment or stewardship verification..."
                      className="w-full p-2.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      loading={alertActionMutation.isPending}
                      onClick={() => handleResolve(activeAlert)}
                    >
                      Mark alert resolved
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Drawer>

      {/* Bulk Acknowledge Confirmation Modal */}
      <Modal
        isOpen={bulkConfirmOpen}
        onClose={() => setBulkConfirmOpen(false)}
        title="Confirm bulk acknowledgement"
        description={`Acknowledge ${selectedIds.length} selected alert(s)? This updates SLA response timestamps and is logged.`}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setBulkConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={bulkAckMutation.isPending}
              onClick={() => bulkAckMutation.mutate(selectedIds)}
            >
              Confirm acknowledge
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Selected alert IDs: <span className="font-mono">{selectedIds.join(', ')}</span>
        </p>
      </Modal>
    </div>
  );
}
