import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock, Plus, ShieldAlert, Trash2 } from 'lucide-react';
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
import { evaluateClientAstPanel, getPresetPanelForPathogen } from '@/src/lib/clsiRules';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { LabQueueItem, SirResult } from '@/src/types/amr';

interface EditableAstRow {
  antibiotic_tested: string;
  antibiotic_class: string;
  sir_result: SirResult;
  mic_value: string;
  zone_diameter_mm: string;
}

const ANTIBIOTIC_CLASS_OPTIONS = [
  'Penicillin',
  '3rd Gen Cephalosporin',
  'Carbapenem',
  'Fluoroquinolone',
  'Aminoglycoside',
  'Polymyxin',
  'Glycopeptide',
  'Macrolide',
  'Nitrofuran',
  'Beta-lactam / Penicillinase-stable',
];

function buildInitialPanel(item: LabQueueItem): EditableAstRow[] {
  const preset = getPresetPanelForPathogen(item.pathogen, item.specimen_type);
  const existingMap = new Map<string, SirResult>();
  for (const entry of item.drugs_tested ?? []) {
    const [abx, sir] = entry.split(':').map((s) => s.trim());
    if (abx && (sir === 'S' || sir === 'I' || sir === 'R')) {
      existingMap.set(abx.toLowerCase(), sir);
    }
  }
  const rows: EditableAstRow[] = preset.map((p) => ({
    antibiotic_tested: p.antibiotic_tested,
    antibiotic_class: p.antibiotic_class,
    sir_result: existingMap.get(p.antibiotic_tested.toLowerCase()) ?? p.default_sir,
    mic_value: '',
    zone_diameter_mm: '',
  }));
  for (const [abxLower, sir] of existingMap.entries()) {
    if (!rows.some((r) => r.antibiotic_tested.toLowerCase() === abxLower)) {
      rows.push({
        antibiotic_tested: abxLower.replace(/\b\w/g, (c) => c.toUpperCase()),
        antibiotic_class: 'Other',
        sir_result: sir,
        mic_value: '',
        zone_diameter_mm: '',
      });
    }
  }
  return rows;
}

export function LabQueuePage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [queueReasonFilter, setQueueReasonFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [completeItem, setCompleteItem] = useState<LabQueueItem | null>(null);
  const [labConfirmedMdr, setLabConfirmedMdr] = useState<'true' | 'false'>('true');
  const [panelRows, setPanelRows] = useState<EditableAstRow[]>([]);
  const [overrideClsiHold, setOverrideClsiHold] = useState(false);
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

  const scopedItems = useMemo(() => {
    const items = queueQuery.data?.items ?? [];
    return items.filter((item) => (!user?.county ? true : item.county === user.county));
  }, [queueQuery.data?.items, user?.county]);

  const slaSummary = useMemo(() => {
    let pending = 0;
    let breachedOrEscalated = 0;
    let discrepancies = 0;
    let completed = 0;
    for (const item of scopedItems) {
      if (item.status === 'queued' || item.status === 'acknowledged') pending += 1;
      if (item.sla_status === 'breached' || item.escalated) breachedOrEscalated += 1;
      if (item.discrepancy_flag) discrepancies += 1;
      if (item.status === 'completed') completed += 1;
    }
    return { pending, breachedOrEscalated, discrepancies, completed };
  }, [scopedItems]);

  const timeOutCandidates = useMemo(() => {
    const nowMs = Date.now();
    const out: Array<{
      item: LabQueueItem;
      category: 'deescalate' | 'targeted_mdr' | 'overdue_48h';
      label: string;
      guidance: string;
      hoursOpen: number;
    }> = [];
    for (const item of scopedItems) {
      const submittedMs = Date.parse(item.submitted_at);
      const hoursOpen = Number.isFinite(submittedMs) ? Math.max(0, (nowMs - submittedMs) / 3_600_000) : 0;
      if (item.status === 'completed' && item.lab_confirmed_mdr === false) {
        out.push({
          item,
          category: 'deescalate',
          label: 'De-escalation candidate',
          guidance: 'Confirmed Non-MDR — review for step-down from Watch/Reserve empiric therapy.',
          hoursOpen,
        });
      } else if (item.status === 'completed' && item.lab_confirmed_mdr === true) {
        out.push({
          item,
          category: 'targeted_mdr',
          label: 'Targeted MDR & IPC review',
          guidance: 'Confirmed MDR — confirm targeted susceptible agent and contact precautions.',
          hoursOpen,
        });
      } else if ((item.status === 'queued' || item.status === 'acknowledged') && hoursOpen >= 48) {
        out.push({
          item,
          category: 'overdue_48h',
          label: '48h+ Time-Out due',
          guidance: `Pending AST for ${Math.round(hoursOpen)}h — reassess empiric therapy and expedite bench readout.`,
          hoursOpen,
        });
      }
    }
    return out.slice(0, 6);
  }, [scopedItems]);

  const launchTimeOutMutation = useMutation({
    mutationFn: (entry: (typeof timeOutCandidates)[number]) =>
      apiClient.post<{ id: string }>(API_ENDPOINTS.actions.create, {
        title: `AMS Time-Out (${entry.label}): ${entry.item.pathogen} · ${entry.item.patient_id_hash}`,
        alert_class: entry.category === 'targeted_mdr' ? 'Stewardship / IPC Response' : '48-72h Antibiotic Time-Out',
        county: entry.item.county,
        assignee: user?.full_name || user?.email || `${entry.item.county} AMS Lead`,
        due_date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
        playbook_steps: [
          `Review ${entry.item.facility_name} AST panel (${(entry.item.drugs_tested ?? []).join(', ') || 'pending lab readout'})`,
          entry.category === 'deescalate'
            ? 'Step down empiric Watch/Reserve antibiotic to narrow Access option if susceptible'
            : entry.category === 'targeted_mdr'
              ? 'Switch to targeted susceptible therapy and verify IPC contact precautions'
              : 'Follow up with microbiology bench on pending culture/AST and review empiric duration',
          'Log clinician Accept / Modify / Override decision and reason for audit feedback',
        ],
      }),
    onSuccess: (created) => {
      void rqClient.invalidateQueries({ queryKey: queryKeys.actions.all });
      pushToast({ title: `Stewardship time-out playbook ${created.id} created`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to launch antibiotic time-out review.',
        tone: 'error',
      });
    },
  });

  const queueItems = useMemo(() => {
    return scopedItems.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (queueReasonFilter !== 'all' && item.queue_reason !== queueReasonFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        item.patient_id_hash.toLowerCase().includes(q) ||
        item.pathogen.toLowerCase().includes(q) ||
        item.facility_name.toLowerCase().includes(q) ||
        (item.queue_reason ?? '').toLowerCase().includes(q)
      );
    });
  }, [scopedItems, statusFilter, queueReasonFilter, search]);

  const clientAstEvaluation = useMemo(() => {
    if (!completeItem) return null;
    const validRows = panelRows.filter((r) => r.antibiotic_tested.trim().length > 0);
    return evaluateClientAstPanel({
      pathogen: completeItem.pathogen,
      specimen_type: completeItem.specimen_type,
      panel: validRows.map((r) => ({
        antibiotic_tested: r.antibiotic_tested.trim(),
        antibiotic_class: r.antibiotic_class,
        sir_result: r.sir_result,
        mic_value: r.mic_value.trim() ? Number(r.mic_value) : null,
        zone_diameter_mm: r.zone_diameter_mm.trim() ? Number(r.zone_diameter_mm) : null,
      })),
    });
  }, [completeItem, panelRows]);

  const hasCriticalClsiFlag = Boolean(
    clientAstEvaluation?.flags.some((f) => f.severity === 'critical')
  );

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

  const openCompleteModal = (item: LabQueueItem) => {
    setCompleteItem(item);
    setLabConfirmedMdr(item.predicted_mdr ? 'true' : 'false');
    setPanelRows(buildInitialPanel(item));
    setOverrideClsiHold(false);
    setDiscrepancyReason('');
  };

  const updatePanelRow = (idx: number, patch: Partial<EditableAstRow>) => {
    setPanelRows((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const addPanelRow = () => {
    setPanelRows((prev) => [
      ...prev,
      {
        antibiotic_tested: '',
        antibiotic_class: '3rd Gen Cephalosporin',
        sir_result: 'S',
        mic_value: '',
        zone_diameter_mm: '',
      },
    ]);
  };

  const removePanelRow = (idx: number) => {
    setPanelRows((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleCompleteSubmit = () => {
    if (!completeItem) return;
    if (hasCriticalClsiFlag && !overrideClsiHold) {
      pushToast({
        title: 'Critical CLSI/EUCAST alert detected. Verify repeat testing or check the override box.',
        tone: 'warning',
      });
      return;
    }

    const validPanel = panelRows
      .filter((r) => r.antibiotic_tested.trim().length > 0)
      .map((r) => ({
        antibiotic_tested: r.antibiotic_tested.trim(),
        antibiotic_class: r.antibiotic_class,
        sir_result: r.sir_result,
        mic_value: r.mic_value.trim() ? Number(r.mic_value) : null,
        zone_diameter_mm: r.zone_diameter_mm.trim() ? Number(r.zone_diameter_mm) : null,
      }));

    const parsedDrugs = validPanel.map((r) => `${r.antibiotic_tested}:${r.sir_result}`);
    const confirmedBool = labConfirmedMdr === 'true';
    const hasDiscrepancy = confirmedBool !== completeItem.predicted_mdr;

    actionMutation.mutate(
      {
        url: API_ENDPOINTS.labQueue.complete(completeItem.id),
        body: {
          lab_confirmed_mdr: confirmedBool,
          ast_panel: validPanel,
          override_clsi_hold: overrideClsiHold,
          drugs_tested: parsedDrugs,
          discrepancy_reason: hasDiscrepancy ? discrepancyReason || 'Phenotypic mismatch' : null,
          outcome_notes: `AST Panel (${validPanel.length} agents): ${parsedDrugs.join(', ')}${
            clientAstEvaluation ? ` | Magiorakos: ${clientAstEvaluation.predictedProfile}` : ''
          }${hasDiscrepancy ? ` | Discrepancy: ${discrepancyReason || 'Phenotypic mismatch'}` : ''}`,
        },
      },
      {
        onSuccess: () => {
          setCompleteItem(null);
          setDiscrepancyReason('');
          setOverrideClsiHold(false);
          pushToast({ title: 'Structured AST panel & lab confirmation saved', tone: 'success' });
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
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              tone={
                item.priority === 'Critical' || item.priority === 'Urgent'
                  ? 'critical'
                  : item.priority === 'High'
                    ? 'warning'
                    : 'neutral'
              }
              label={item.priority}
            />
            <Badge preset="sla" label={item.sla_status} />
          </div>
          {item.queue_reason && (
            <p className="text-[11px] font-medium text-[var(--text-secondary)]">{item.queue_reason}</p>
          )}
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
              <Button variant="primary" size="sm" onClick={() => openCompleteModal(item)}>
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Laboratory Confirmation Queue
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Track specimen confirmation SLAs, record AST panels with CLSI M100 checks, and audit ML discrepancies.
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

      {/* Flat Hairline SLA Context Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-primary)] border-y border-[var(--border-primary)] bg-[var(--bg-secondary)]/60 rounded-[var(--radius-card)]">
        <div className="px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">Pending / in progress</p>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums">{slaSummary.pending}</p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">SLA breached / escalated</p>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums text-[var(--status-critical-text)]">
            {slaSummary.breachedOrEscalated}
          </p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">ML discrepancies</p>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums text-[var(--status-warning-text)]">
            {slaSummary.discrepancies}
          </p>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">Completed confirmations</p>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums text-[var(--status-success-text)]">
            {slaSummary.completed}
          </p>
        </div>
      </div>

      {/* 48-72h Antibiotic Time-Out & PAF Stewardship Queue */}
      {timeOutCandidates.length > 0 && (
        <section
          aria-label="Antibiotic time-out and stewardship review queue"
          className="rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-secondary)]/80 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[var(--accent-teal-text)]" aria-hidden="true" />
              <div>
                <h2 className="font-display text-sm font-semibold">
                  48–72h Antibiotic Time-Out &amp; PAF Queue
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Turns lab results into active audit-and-feedback reviews logged in Action Tracker.
                </p>
              </div>
            </div>
            <Badge tone="info" label={`${timeOutCandidates.length} ready`} />
          </div>
          <div className="divide-y divide-[var(--border-primary)]">
            {timeOutCandidates.map((entry) => (
              <div
                key={`timeout-${entry.item.id}`}
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        entry.category === 'targeted_mdr'
                          ? 'critical'
                          : entry.category === 'overdue_48h'
                            ? 'warning'
                            : 'success'
                      }
                      label={entry.label}
                    />
                    <span className="font-medium italic">
                      {entry.item.pathogen}{' '}
                      <span className="not-italic font-mono text-[var(--text-muted)]">
                        {entry.item.patient_id_hash}
                      </span>
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {entry.item.facility_name} ({entry.item.county})
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{entry.guidance}</p>
                </div>
                {user?.role !== 'viewer' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={launchTimeOutMutation.isPending}
                    leftIcon={<ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => launchTimeOutMutation.mutate(entry)}
                  >
                    Launch Time-Out
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter queue by hash, pathogen, reason, or facility..."
        hasActiveFilters={Boolean(search || statusFilter !== 'all' || queueReasonFilter !== 'all')}
        onReset={() => {
          setSearch('');
          setStatusFilter('all');
          setQueueReasonFilter('all');
        }}
      >
        <select
          aria-label="Filter queue status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full cursor-pointer"
        >
          <option value="all">All statuses</option>
          <option value="queued">Queued</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="completed">Completed</option>
          <option value="rejected">Rejected</option>
        </select>

        <select
          aria-label="Filter queue trigger reason"
          value={queueReasonFilter}
          onChange={(e) => setQueueReasonFilter(e.target.value)}
          className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full cursor-pointer"
        >
          <option value="all">All routing reasons</option>
          <option value="Impossible Phenotype Hold">Impossible Phenotype Hold</option>
          <option value="Pre-Culture Empiric Pending AST">Pre-Culture Empiric Pending AST</option>
          <option value="High MDR Escalation">High MDR Escalation</option>
          <option value="Borderline ML Risk">Borderline ML Risk</option>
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
        description="Record verified multi-drug AST panel results with live CLSI M100 rule checking and Magiorakos classification."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setCompleteItem(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={actionMutation.isPending}
              disabled={hasCriticalClsiFlag && !overrideClsiHold}
              onClick={handleCompleteSubmit}
            >
              Save AST & confirmation
            </Button>
          </>
        }
      >
        {completeItem && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)]">
              <div>
                <p className="font-semibold italic">{completeItem.pathogen}</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {completeItem.specimen_type} · {completeItem.facility_name} ({completeItem.county})
                </p>
              </div>
              {clientAstEvaluation && (
                <div className="text-right">
                  <Badge
                    tone={
                      clientAstEvaluation.predictedProfile === 'MDR' ||
                      clientAstEvaluation.predictedProfile === 'XDR' ||
                      clientAstEvaluation.predictedProfile === 'PDR'
                        ? 'critical'
                        : 'success'
                    }
                    label={`Live Profile: ${clientAstEvaluation.predictedProfile}`}
                  />
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                    {clientAstEvaluation.nonSusceptibleClasses}/{clientAstEvaluation.testedClasses} classes non-S
                  </p>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="lab-mdr" className="block font-medium text-[var(--text-secondary)]">
                Final Lab-Confirmed MDR Status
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

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--text-secondary)]">
                  Structured AST Panel ({panelRows.length} agents)
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={addPanelRow}
                  leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Add agent
                </Button>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {panelRows.map((row, idx) => (
                  <div
                    key={`${idx}-${row.antibiotic_tested}`}
                    className="grid grid-cols-12 gap-1.5 items-center p-2 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)]"
                  >
                    <input
                      type="text"
                      aria-label={`Agent ${idx + 1} name`}
                      value={row.antibiotic_tested}
                      placeholder="Antibiotic"
                      onChange={(e) => updatePanelRow(idx, { antibiotic_tested: e.target.value })}
                      className="col-span-3 min-h-[32px] px-2 py-1 bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded text-xs"
                    />
                    <select
                      aria-label={`Agent ${idx + 1} class`}
                      value={row.antibiotic_class}
                      onChange={(e) => updatePanelRow(idx, { antibiotic_class: e.target.value })}
                      className="col-span-3 min-h-[32px] px-1.5 py-1 bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded text-xs"
                    >
                      {ANTIBIOTIC_CLASS_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                      {!ANTIBIOTIC_CLASS_OPTIONS.includes(row.antibiotic_class) && (
                        <option value={row.antibiotic_class}>{row.antibiotic_class}</option>
                      )}
                    </select>
                    <select
                      aria-label={`Agent ${idx + 1} SIR`}
                      value={row.sir_result}
                      onChange={(e) => updatePanelRow(idx, { sir_result: e.target.value as SirResult })}
                      className="col-span-2 min-h-[32px] px-1.5 py-1 font-mono bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded text-xs"
                    >
                      <option value="S">S</option>
                      <option value="I">I</option>
                      <option value="R">R</option>
                    </select>
                    <input
                      type="number"
                      step="any"
                      aria-label={`Agent ${idx + 1} MIC`}
                      value={row.mic_value}
                      placeholder="MIC"
                      onChange={(e) => updatePanelRow(idx, { mic_value: e.target.value })}
                      className="col-span-2 min-h-[32px] px-1.5 py-1 font-mono bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      step="1"
                      aria-label={`Agent ${idx + 1} Disk mm`}
                      value={row.zone_diameter_mm}
                      placeholder="mm"
                      onChange={(e) => updatePanelRow(idx, { zone_diameter_mm: e.target.value })}
                      className="col-span-1 min-h-[32px] px-1 py-1 font-mono bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label={`Remove agent ${idx + 1}`}
                      onClick={() => removePanelRow(idx)}
                      className="col-span-1 inline-flex items-center justify-center p-1 text-[var(--text-muted)] hover:text-[var(--status-critical-text)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {clientAstEvaluation && clientAstEvaluation.flags.length > 0 && (
              <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] space-y-2">
                <p className="font-semibold">CLSI M100 / EUCAST Expert Rule Alerts</p>
                <ul className="list-disc pl-4 space-y-1">
                  {clientAstEvaluation.flags.map((f, i) => (
                    <li key={`${f.code}-${i}`}>{f.message}</li>
                  ))}
                </ul>
                {hasCriticalClsiFlag && (
                  <label className="flex items-start gap-2 pt-1 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overrideClsiHold}
                      onChange={(e) => setOverrideClsiHold(e.target.checked)}
                      className="mt-0.5 accent-[var(--accent-teal)]"
                    />
                    <span>Override CLSI intrinsic/conflict hold after manual repeat verification</span>
                  </label>
                )}
              </div>
            )}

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
