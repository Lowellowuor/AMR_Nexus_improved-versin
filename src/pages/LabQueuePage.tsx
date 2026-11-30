import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
  Modal,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { LabQueueItem } from '@/src/types/amr';

export function LabQueuePage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [completeItem, setCompleteItem] = useState<LabQueueItem | null>(null);
  const [labConfirmedMdr, setLabConfirmedMdr] = useState<'true' | 'false'>('true');
  const [drugsTested, setDrugsTested] = useState('Ceftriaxone:R, Meropenem:S, Amikacin:S');
  const [discrepancyReason, setDiscrepancyReason] = useState('');

  const queueQuery = useQuery({
    queryKey: queryKeys.labQueue.list(),
    queryFn: () => apiClient.get<{ items: LabQueueItem[] }>(API_ENDPOINTS.labQueue.list),
    staleTime: STALE_TIMES.labQueue,
  });

  const invalidateQueueRelated = () => {
    void rqClient.invalidateQueries({ queryKey: queryKeys.labQueue.all });
    void rqClient.invalidateQueries({ queryKey: queryKeys.predictions.all });
    void rqClient.invalidateQueries({ queryKey: queryKeys.cases.all });
    void rqClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
    void rqClient.invalidateQueries({ queryKey: ['ml'] });
  };

  const actionMutation = useMutation({
    mutationFn: ({ url, body }: { url: string; body?: Record<string, unknown> }) =>
      apiClient.post<LabQueueItem>(url, body),
    onSuccess: () => {
      invalidateQueueRelated();
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to update lab queue item.',
        tone: 'error',
      });
    },
  });

  const slaMutation = useMutation({
    mutationFn: () =>
      apiClient.post<{ escalated_count: number; newly_escalated: number }>(
        API_ENDPOINTS.labQueue.checkSlaBreaches
      ),
    onSuccess: (res) => {
      invalidateQueueRelated();
      pushToast({
        title: `SLA check complete: ${res.escalated_count} breached item(s) escalated`,
        tone: res.escalated_count > 0 ? 'warning' : 'success',
      });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to run SLA breach check.',
        tone: 'error',
      });
    },
  });

  const bulkConfirmMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiClient.post<{ confirmed_count: number }>(API_ENDPOINTS.labQueue.bulkConfirm, { ids }),
    onSuccess: (res) => {
      setSelectedIds([]);
      invalidateQueueRelated();
      pushToast({ title: `${res.confirmed_count} queue item(s) confirmed`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to bulk confirm items.',
        tone: 'error',
      });
    },
  });

  const queueItems = useMemo(() => {
    const items = queueQuery.data?.items ?? [];
    return items.filter((item) => {
      if (user?.county && item.county !== user.county) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        item.patient_id_hash.toLowerCase().includes(q) ||
        item.pathogen.toLowerCase().includes(q) ||
        item.facility_name.toLowerCase().includes(q)
      );
    });
  }, [queueQuery.data?.items, user?.county, statusFilter, search]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAcknowledge = (item: LabQueueItem) => {
    actionMutation.mutate(
      { url: API_ENDPOINTS.labQueue.acknowledge(item.id) },
      { onSuccess: () => pushToast({ title: `Queue item ${item.id} acknowledged`, tone: 'info' }) }
    );
  };

  const handleAssign = (item: LabQueueItem) => {
    const assignee = user?.full_name || user?.email || 'Assigned Technician';
    actionMutation.mutate(
      { url: API_ENDPOINTS.labQueue.assign(item.id), body: { assigned_to: assignee } },
      { onSuccess: () => pushToast({ title: `Assigned ${item.id} to ${assignee}`, tone: 'info' }) }
    );
  };

  const handleEscalate = (item: LabQueueItem) => {
    actionMutation.mutate(
      { url: API_ENDPOINTS.labQueue.escalate(item.id) },
      {
        onSuccess: () =>
          pushToast({ title: `Escalated ${item.id} to senior microbiologist`, tone: 'warning' }),
      }
    );
  };

  const handleReject = (item: LabQueueItem) => {
    actionMutation.mutate(
      {
        url: API_ENDPOINTS.labQueue.reject(item.id),
        body: { reason: 'Specimen rejected on quality check' },
      },
      { onSuccess: () => pushToast({ title: `Marked ${item.id} as rejected sample`, tone: 'critical' }) }
    );
  };

  const handleCompleteSubmit = () => {
    if (!completeItem) return;
    const confirmedBool = labConfirmedMdr === 'true';
    const hasDiscrepancy = confirmedBool !== completeItem.predicted_mdr;
    const parsedDrugs = drugsTested
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    actionMutation.mutate(
      {
        url: API_ENDPOINTS.labQueue.complete(completeItem.id),
        body: {
          lab_confirmed_mdr: confirmedBool,
          drugs_tested: parsedDrugs,
          discrepancy_reason: hasDiscrepancy ? discrepancyReason || 'Phenotypic mismatch' : null,
          outcome_notes: `Drugs tested: ${drugsTested}${hasDiscrepancy ? ` | Discrepancy: ${discrepancyReason || 'Phenotypic mismatch'}` : ''}`,
        },
      },
      {
        onSuccess: () => {
          setCompleteItem(null);
          setDiscrepancyReason('');
          pushToast({ title: 'Lab confirmation completed', tone: 'success' });
        },
      }
    );
  };

  const columns: DataTableColumn<LabQueueItem>[] = [
    {
      key: 'select',
      header: 'Sel',
      render: (item) => (
        <input
          type="checkbox"
          aria-label={`Select queue item ${item.id}`}
          checked={selectedIds.includes(item.id)}
          onChange={() => toggleSelect(item.id)}
          className="accent-[var(--accent-teal)]"
        />
      ),
    },
    {
      key: 'priority',
      header: 'Priority / SLA',
      render: (item) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            tone={item.priority === 'Urgent' ? 'critical' : item.priority === 'High' ? 'warning' : 'neutral'}
            label={item.priority}
          />
          <Badge preset="sla" label={item.sla_status} />
        </div>
      ),
    },
    {
      key: 'isolate',
      header: 'Isolate & Facility',
      render: (item) => (
        <div className="text-xs">
          <p className="font-medium italic">
            {item.pathogen} · <span className="not-italic font-mono">{item.patient_id_hash}</span>
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {item.facility_name} ({item.county}) · {item.specimen_type}
          </p>
        </div>
      ),
    },
    {
      key: 'assignee',
      header: 'Assignee',
      render: (item) => (
        <span className="text-xs text-[var(--text-secondary)]">
          {item.assigned_to || 'Unassigned'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Workflow Actions',
      render: (item) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {item.status === 'queued' && (
            <Button variant="secondary" size="sm" onClick={() => handleAcknowledge(item)}>
              Acknowledge
            </Button>
          )}
          {!item.assigned_to && item.status !== 'completed' && (
            <Button variant="ghost" size="sm" onClick={() => handleAssign(item)}>
              Assign to me
            </Button>
          )}
          {item.status !== 'completed' && item.status !== 'rejected' && (
            <>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setCompleteItem(item);
                  setLabConfirmedMdr(item.predicted_mdr ? 'true' : 'false');
                }}
              >
                Complete
              </Button>
              {!item.escalated && (
                <Button variant="ghost" size="sm" onClick={() => handleEscalate(item)}>
                  Escalate
                </Button>
              )}
              <Button variant="danger" size="sm" onClick={() => handleReject(item)}>
                Reject
              </Button>
            </>
          )}
          {item.status === 'completed' && (
            <span className="inline-flex items-center gap-1 text-xs text-[var(--status-success-text)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Confirmed {item.lab_confirmed_mdr ? 'MDR' : 'Non-MDR'}
            </span>
          )}
        </div>
      ),
    },
  ];

  if (queueQuery.isLoading) {
    return <LoadingSkeleton variant="table" count={4} />;
  }

  if (queueQuery.isError) {
    return (
      <ErrorState
        message={
          isApiError(queueQuery.error)
            ? queueQuery.error.message
            : 'Failed to load laboratory queue.'
        }
        onRetry={() => void queueQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Laboratory Operations</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Laboratory Confirmation Queue
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Track specimen confirmation SLAs, assign technicians, record per-drug S/I/R profiles, and flag prediction discrepancies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={slaMutation.isPending}
            onClick={() => slaMutation.mutate()}
            leftIcon={<AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Check SLA breaches
          </Button>
          {selectedIds.length > 0 && (
            <Button
              variant="primary"
              size="sm"
              loading={bulkConfirmMutation.isPending}
              onClick={() => bulkConfirmMutation.mutate(selectedIds)}
            >
              Bulk confirm ({selectedIds.length})
            </Button>
          )}
        </div>
      </div>

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter queue by hash, pathogen, or facility..."
        hasActiveFilters={Boolean(search || statusFilter !== 'all')}
        onReset={() => {
          setSearch('');
          setStatusFilter('all');
        }}
      >
        <select
          aria-label="Filter queue status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Statuses</option>
          <option value="queued">Queued</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="completed">Completed</option>
          <option value="rejected">Rejected</option>
        </select>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={queueItems}
        rowKey={(r) => r.id}
        caption="Laboratory confirmation queue"
        emptySlot={
          <EmptyState
            title="Lab queue is clear"
            description="Isolates sent from Predict or Prediction History appear here for culture confirmation."
          />
        }
      />

      <Modal
        isOpen={Boolean(completeItem)}
        onClose={() => setCompleteItem(null)}
        title={completeItem ? `Complete Lab Confirmation (${completeItem.id})` : 'Complete Confirmation'}
        description="Record verified phenotypic AST panel results and flag any discrepancy with the prediction."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setCompleteItem(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={actionMutation.isPending}
              onClick={handleCompleteSubmit}
            >
              Save confirmation
            </Button>
          </>
        }
      >
        {completeItem && (
          <div className="space-y-4 text-xs">
            <div>
              <label htmlFor="lab-mdr" className="block font-medium text-[var(--text-secondary)]">
                Lab-confirmed MDR status
              </label>
              <select
                id="lab-mdr"
                value={labConfirmedMdr}
                onChange={(e) => setLabConfirmedMdr(e.target.value as 'true' | 'false')}
                className="mt-1.5 w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                <option value="true">Confirmed MDR</option>
                <option value="false">Confirmed Non-MDR</option>
              </select>
            </div>

            <div>
              <label htmlFor="drugs-tested" className="block font-medium text-[var(--text-secondary)]">
                Per-drug S/I/R profile (comma-separated)
              </label>
              <input
                id="drugs-tested"
                type="text"
                value={drugsTested}
                onChange={(e) => setDrugsTested(e.target.value)}
                className="mt-1.5 w-full min-h-[38px] px-3 py-1.5 font-mono bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
            </div>

            {(labConfirmedMdr === 'true') !== completeItem.predicted_mdr && (
              <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] space-y-2">
                <p className="inline-flex items-center gap-1.5 font-semibold">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Discrepancy detected vs initial prediction
                </p>
                <input
                  type="text"
                  value={discrepancyReason}
                  onChange={(e) => setDiscrepancyReason(e.target.value)}
                  placeholder="Specify discrepancy reason..."
                  className="w-full min-h-[36px] px-2.5 py-1 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                />
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
