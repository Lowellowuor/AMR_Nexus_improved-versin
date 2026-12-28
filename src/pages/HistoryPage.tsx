import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FileDown, Send } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import {
  Badge,
  Button,
  ConfidenceInterval,
  CopyLinkButton,
  DataTable,
  type DataTableColumn,
  DisclaimerBanner,
  Drawer,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
  Modal,
  SourceBadge,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { useDebounce } from '@/src/hooks/useDebounce';
import { exportClinicalPdf } from '@/src/lib/pdfExport';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type { LabQueueItem, PredictionRecord } from '@/src/types/amr';

export function HistoryPage() {
  const { user } = useAuth();
  const isReadOnly = user?.role === 'viewer';
  const { pushToast } = useToast();
  const rqClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [countyFilter, setCountyFilter] = useState(user?.county || '');
  const [sectorFilter, setSectorFilter] = useState('');
  const [mdrFilter, setMdrFilter] = useState<'all' | 'mdr' | 'non_mdr'>('all');
  const [profileFilter, setProfileFilter] = useState<'all' | 'Non-MDR' | 'MDR' | 'XDR' | 'PDR'>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'post_ast' | 'empiric'>('all');
  const [clsiFlaggedOnly, setClsiFlaggedOnly] = useState(false);

  const [confirmOutcomeOpen, setConfirmOutcomeOpen] = useState(false);
  const [confirmedMdrInput, setConfirmedMdrInput] = useState<'true' | 'false'>('true');
  const [outcomeNotes, setOutcomeNotes] = useState('');
  const [conflictInfo, setConflictInfo] = useState<{
    message: string;
    currentLabStatus?: string;
    currentConfirmedAt?: string | null;
  } | null>(null);

  const debouncedSearch = useDebounce(search, 200);

  const predictionsQuery = useQuery({
    queryKey: queryKeys.predictions.list(),
    queryFn: () => apiClient.get<{ items: PredictionRecord[] }>(API_ENDPOINTS.predictions.list),
    staleTime: STALE_TIMES.predictions,
  });

  const allRows = useMemo(
    () => predictionsQuery.data?.items ?? [],
    [predictionsQuery.data?.items]
  );

  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return allRows.filter((row) => {
      if (user?.county && row.county !== user.county) return false;
      if (countyFilter && row.county !== countyFilter) return false;
      if (sectorFilter && row.sector !== sectorFilter) return false;
      if (mdrFilter === 'mdr' && !row.mdr_flag) return false;
      if (mdrFilter === 'non_mdr' && row.mdr_flag) return false;
      if (profileFilter !== 'all' && row.resistance_profile !== profileFilter) return false;
      if (modeFilter !== 'all' && (row.submission_mode || 'post_ast') !== modeFilter) return false;
      if (clsiFlaggedOnly && (row.ast_flags?.length ?? 0) === 0) return false;
      if (!q) return true;
      return (
        row.id.toLowerCase().includes(q) ||
        row.patient_id_hash.toLowerCase().includes(q) ||
        row.pathogen.toLowerCase().includes(q) ||
        row.facility_name.toLowerCase().includes(q) ||
        row.antibiotic_tested.toLowerCase().includes(q)
      );
    });
  }, [
    allRows,
    debouncedSearch,
    countyFilter,
    sectorFilter,
    mdrFilter,
    profileFilter,
    modeFilter,
    clsiFlaggedOnly,
    user?.county,
  ]);

  const selectedRecordId = searchParams.get('record');
  const selectedRecord = useMemo(
    () => allRows.find((r) => r.id === selectedRecordId) ?? null,
    [allRows, selectedRecordId]
  );

  useEffect(() => {
    if (!selectedRecord) return;
    setConfirmedMdrInput(
      selectedRecord.confirmed_mdr !== null && selectedRecord.confirmed_mdr !== undefined
        ? selectedRecord.confirmed_mdr
          ? 'true'
          : 'false'
        : selectedRecord.mdr_flag
          ? 'true'
          : 'false'
    );
    setOutcomeNotes(selectedRecord.outcome_notes ?? '');
  }, [selectedRecord]);

  const openRecord = (record: PredictionRecord) => {
    setSearchParams({ record: record.id });
    setConfirmedMdrInput(record.mdr_flag ? 'true' : 'false');
    setOutcomeNotes(record.outcome_notes ?? '');
  };

  const closeRecord = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('record');
    setSearchParams(next);
  };

  const mdrPositiveCount = filteredRows.filter((r) => r.mdr_flag).length;
  const summaryCi = wilsonInterval(mdrPositiveCount, filteredRows.length);

  const columns: DataTableColumn<PredictionRecord>[] = [
    {
      key: 'collection_date',
      header: 'Date',
      sortable: true,
      sortValue: (r) => r.collection_date,
      render: (r) => <span className="font-mono text-xs tabular-nums">{r.collection_date}</span>,
    },
    {
      key: 'patient_id_hash',
      header: 'Patient Hash',
      sortable: true,
      sortValue: (r) => r.patient_id_hash,
      render: (r) => <span className="font-mono text-xs">{r.patient_id_hash}</span>,
    },
    {
      key: 'pathogen',
      header: 'Pathogen / Specimen',
      sortable: true,
      sortValue: (r) => r.pathogen,
      render: (r) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-medium italic text-xs">{r.pathogen}</p>
            {r.resistance_profile && r.resistance_profile !== 'Non-MDR' && (
              <Badge tone="critical" label={r.resistance_profile} />
            )}
            {(r.ast_flags?.length ?? 0) > 0 && (
              <span
                title="CLSI/EUCAST expert rule warning"
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--status-warning-text)]"
              >
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                CLSI
              </span>
            )}
            {r.priority_phenotypes?.slice(0, 1).map((pp) => (
              <Badge key={pp.code} tone={pp.tier === 'Critical' ? 'critical' : 'warning'} label={pp.code} />
            ))}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            {r.specimen_type} · {r.antibiotic_tested} ({r.sir_result})
          </p>
        </div>
      ),
    },
    {
      key: 'county',
      header: 'County / Sector',
      sortable: true,
      sortValue: (r) => r.county,
      render: (r) => (
        <div className="text-xs">
          <p>{r.county}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{r.sector}</p>
        </div>
      ),
    },
    {
      key: 'mdr_probability',
      header: 'MDR Prob.',
      align: 'right',
      sortable: true,
      sortValue: (r) => r.mdr_probability,
      render: (r) => (
        <div className="text-right">
          <span className="font-mono font-semibold tabular-nums">
            {(r.mdr_probability * 100).toFixed(0)}%
          </span>
          <p className="text-[11px] text-[var(--text-muted)]">{r.confidence_tier}</p>
        </div>
      ),
    },
    {
      key: 'source',
      header: 'Source',
      render: (r) => <SourceBadge source={r.source} fallbackUsed={r.fallback_used} />,
    },
    {
      key: 'lab_status',
      header: 'Lab Outcome',
      render: (r) => (
        <Badge
          preset="validation"
          label={
            r.lab_status === 'confirmed'
              ? r.confirmed_mdr
                ? 'Confirmed MDR'
                : 'Confirmed Non-MDR'
              : r.lab_status === 'in_queue'
                ? 'In Lab Queue'
                : 'Pending'
          }
        />
      ),
    },
  ];

  const confirmOutcomeMutation = useMutation({
    mutationFn: ({
      id,
      confirmedMdr,
      notes,
      expectedLabStatus,
      expectedConfirmedAt,
    }: {
      id: string;
      confirmedMdr: boolean;
      notes: string;
      expectedLabStatus: string;
      expectedConfirmedAt: string;
    }) =>
      apiClient.post<PredictionRecord>(API_ENDPOINTS.predictions.outcome(id), {
        confirmed_mdr: confirmedMdr,
        outcome_notes: notes,
        expected_lab_status: expectedLabStatus,
        expected_confirmed_at: expectedConfirmedAt,
      }),
    onSuccess: () => {
      setConflictInfo(null);
      setConfirmOutcomeOpen(false);
      void rqClient.invalidateQueries({ queryKey: queryKeys.predictions.all });
      void rqClient.invalidateQueries({ queryKey: queryKeys.labQueue.all });
      void rqClient.invalidateQueries({ queryKey: queryKeys.cases.all });
      void rqClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
      pushToast({ title: 'Laboratory outcome confirmed and logged', tone: 'success' });
    },
    onError: (err) => {
      if (isApiError(err) && (err.status === 409 || err.code === 'CONFLICT_STALE_RECORD')) {
        const raw =
          err.raw && typeof err.raw === 'object'
            ? (err.raw as {
                current_lab_status?: string;
                current_confirmed_at?: string | null;
              })
            : undefined;
        setConflictInfo({
          message: err.message,
          currentLabStatus: raw?.current_lab_status,
          currentConfirmedAt: raw?.current_confirmed_at,
        });
        pushToast({
          title: 'This record was updated by another user. Refresh before confirming.',
          tone: 'warning',
        });
        return;
      }
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to confirm laboratory outcome.',
        tone: 'error',
      });
    },
  });

  const sendToLabMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.post<LabQueueItem>(API_ENDPOINTS.predictions.sendToLab(id)),
    onSuccess: () => {
      void rqClient.invalidateQueries({ queryKey: queryKeys.predictions.all });
      void rqClient.invalidateQueries({ queryKey: queryKeys.labQueue.all });
      pushToast({ title: 'Isolate sent to Lab Queue', tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to send isolate to lab queue.',
        tone: 'error',
      });
    },
  });

  const handleConfirmOutcome = () => {
    if (!selectedRecord) return;
    setConflictInfo(null);
    confirmOutcomeMutation.mutate({
      id: selectedRecord.id,
      confirmedMdr: confirmedMdrInput === 'true',
      notes: outcomeNotes,
      expectedLabStatus: selectedRecord.lab_status,
      expectedConfirmedAt: selectedRecord.confirmed_at ?? '',
    });
  };

  const handleRefreshAfterConflict = async () => {
    await predictionsQuery.refetch();
    setConflictInfo(null);
    pushToast({ title: 'Record refreshed from server', tone: 'info' });
  };

  const handleSendToLab = () => {
    if (!selectedRecord) return;
    sendToLabMutation.mutate(selectedRecord.id);
  };

  if (predictionsQuery.isLoading) {
    return <LoadingSkeleton variant="table" count={5} />;
  }

  if (predictionsQuery.isError) {
    return (
      <ErrorState
        message={
          isApiError(predictionsQuery.error)
            ? predictionsQuery.error.message
            : 'Failed to load prediction history.'
        }
        onRetry={() => void predictionsQuery.refetch()}
      />
    );
  }

  const handleDownloadPdf = async () => {
    if (!selectedRecord) return;
    const astPanelLines = (selectedRecord.ast_panel_results ?? []).map(
      (row) =>
        `${row.antibiotic_tested} (${row.antibiotic_class}): Reported ${row.reported_sir}${
          row.auto_interpreted_sir ? ` | Auto ${row.auto_interpreted_sir}` : ''
        }${row.breakpoint_basis ? ` [${row.breakpoint_basis}]` : ''}`
    );

    await exportClinicalPdf({
      title: `Clinical Isolate Record (${selectedRecord.id})`,
      subtitle: `Patient Hash: ${selectedRecord.patient_id_hash} · ${selectedRecord.facility_name}`,
      filtersSummary: `County=${countyFilter || 'All'}, Sector=${sectorFilter || 'All'}, Profile=${profileFilter}`,
      fallbackNotice: selectedRecord.fallback_used
        ? 'RULE-BASED ESTIMATE (FALLBACK): Not generated by the primary ML model.'
        : undefined,
      sections: [
        {
          heading: 'Clinical Summary',
          lines: [
            `Collection Date: ${selectedRecord.collection_date} | Sector: ${selectedRecord.sector} | Mode: ${selectedRecord.submission_mode || 'post_ast'}`,
            `Pathogen: ${selectedRecord.pathogen} | Specimen: ${selectedRecord.specimen_type}`,
            `Resistance Profile: ${selectedRecord.resistance_profile || 'Non-MDR'}`,
            `Primary Agent Tested: ${selectedRecord.antibiotic_tested} (${selectedRecord.antibiotic_class}) | Result: ${selectedRecord.sir_result}`,
          ],
        },
        ...(astPanelLines.length > 0
          ? [{ heading: 'Verified Multi-Drug AST Panel', lines: astPanelLines }]
          : []),
        {
          heading: 'Interpretation & Laboratory Confirmation',
          lines: [
            `Predicted MDR Probability: ${(selectedRecord.mdr_probability * 100).toFixed(1)}% (${selectedRecord.confidence_tier})`,
            `Explanation: ${selectedRecord.shap_summary}`,
            `Lab Status: ${selectedRecord.lab_status}${selectedRecord.outcome_notes ? `: ${selectedRecord.outcome_notes}` : ''}`,
          ],
        },
      ],
      filename: `amr-record-${selectedRecord.id}.pdf`,
    });
  };

  const hasActiveFilters = Boolean(
    search ||
      countyFilter ||
      sectorFilter ||
      mdrFilter !== 'all' ||
      profileFilter !== 'all' ||
      modeFilter !== 'all' ||
      clsiFlaggedOnly
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Clinical Surveillance Log</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Prediction History</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span>Filtered MDR flag rate:</span>
            <ConfidenceInterval
              rate={summaryCi.rate}
              low={summaryCi.low}
              high={summaryCi.high}
              n={summaryCi.n}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setMdrFilter('mdr');
              setSectorFilter('Human');
            }}
          >
            Saved preset: Human MDR+
          </Button>
          <CopyLinkButton />
        </div>
      </div>

      <DisclaimerBanner />

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by ID, patient hash, pathogen, facility..."
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearch('');
          setCountyFilter(user?.county || '');
          setSectorFilter('');
          setMdrFilter('all');
          setProfileFilter('all');
          setModeFilter('all');
          setClsiFlaggedOnly(false);
        }}
      >
        {!user?.county && (
          <select
            aria-label="Filter by county"
            value={countyFilter}
            onChange={(e) => setCountyFilter(e.target.value)}
            className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="">All Counties</option>
            {KENYA_COUNTIES_LIST.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Filter by sector"
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="">All Sectors</option>
          <option value="Human">Human</option>
          <option value="Animal">Animal</option>
          <option value="Environment">Environment</option>
        </select>

        <select
          aria-label="Filter by MDR flag"
          value={mdrFilter}
          onChange={(e) => setMdrFilter(e.target.value as 'all' | 'mdr' | 'non_mdr')}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Predictions</option>
          <option value="mdr">MDR Flagged Only</option>
          <option value="non_mdr">Non-MDR Only</option>
        </select>

        <select
          aria-label="Filter by resistance profile"
          value={profileFilter}
          onChange={(e) => setProfileFilter(e.target.value as typeof profileFilter)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Profiles</option>
          <option value="Non-MDR">Non-MDR</option>
          <option value="MDR">MDR</option>
          <option value="XDR">XDR</option>
          <option value="PDR">PDR</option>
        </select>

        <select
          aria-label="Filter by submission mode"
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value as typeof modeFilter)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Workflows</option>
          <option value="post_ast">Post-AST</option>
          <option value="empiric">Pre-Culture Empiric</option>
        </select>

        <label className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 text-xs text-[var(--text-secondary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)] bg-[var(--bg-primary)] cursor-pointer">
          <input
            type="checkbox"
            checked={clsiFlaggedOnly}
            onChange={(e) => setClsiFlaggedOnly(e.target.checked)}
            className="accent-[var(--accent-teal)]"
          />
          CLSI Flagged
        </label>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={filteredRows}
        rowKey={(r) => r.id}
        onRowClick={openRecord}
        enableDensityToggle
        caption="Isolate MDR prediction history"
        emptySlot={
          <EmptyState
            title="No predictions match these filters"
            description="Clear one or more active filters or submit a new isolate on the Predict page."
          />
        }
      />

      {/* Deep-linked Record Drawer */}
      <Drawer
        isOpen={Boolean(selectedRecord)}
        onClose={closeRecord}
        title={selectedRecord ? `Isolate ${selectedRecord.id}` : 'Isolate Record'}
        subtitle={
          selectedRecord
            ? `${selectedRecord.patient_id_hash} · ${selectedRecord.facility_name} (${selectedRecord.county})`
            : undefined
        }
      >
        {selectedRecord && (
          <div className="space-y-5">
            <DisclaimerBanner />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-display text-lg font-semibold tabular-nums">
                  {(selectedRecord.mdr_probability * 100).toFixed(0)}% MDR
                </span>
                <Badge
                  tone={selectedRecord.mdr_flag ? 'critical' : 'success'}
                  label={selectedRecord.confidence_tier}
                />
              </div>
              <SourceBadge
                source={selectedRecord.source}
                fallbackUsed={selectedRecord.fallback_used}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleDownloadPdf()}
                leftIcon={<FileDown className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Download PDF
              </Button>
              {!isReadOnly && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={selectedRecord.lab_status !== 'pending'}
                    onClick={handleSendToLab}
                    leftIcon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    {selectedRecord.lab_status === 'pending' ? 'Send to lab' : `Status: ${selectedRecord.lab_status}`}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setConfirmOutcomeOpen(true)}
                  >
                    Confirm lab outcome
                  </Button>
                </>
              )}
              <CopyLinkButton />
            </div>
            {isReadOnly && (
              <p className="text-xs text-[var(--text-muted)]">
                Read-only viewer role: laboratory queue dispatch and outcome confirmation are restricted to clinician, analyst, and administrator accounts.
              </p>
            )}

            <section className="p-3.5 rounded-[var(--radius-card)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs space-y-1.5">
              <h3 className="font-display text-sm font-semibold">Clinical &amp; isolate summary</h3>
              <p>
                <strong>Pathogen:</strong> <span className="italic">{selectedRecord.pathogen}</span> ·{' '}
                <strong>Specimen:</strong> {selectedRecord.specimen_type}
                {selectedRecord.isolate_eligibility ? ` (${selectedRecord.isolate_eligibility})` : ''}
              </p>
              <p>
                <strong>Primary Susceptibility:</strong> {selectedRecord.antibiotic_tested} (
                {selectedRecord.antibiotic_class}) = <strong>{selectedRecord.sir_result}</strong>
                {selectedRecord.breakpoint_standard ? ` · ${selectedRecord.breakpoint_standard}` : ''}
              </p>
              {(selectedRecord.resistance_profile || (selectedRecord.priority_phenotypes?.length ?? 0) > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {selectedRecord.resistance_profile && (
                    <Badge
                      tone={selectedRecord.resistance_profile === 'Non-MDR' ? 'success' : 'critical'}
                      label={`Profile: ${selectedRecord.resistance_profile}`}
                    />
                  )}
                  {selectedRecord.priority_phenotypes?.map((pp) => (
                    <Badge
                      key={pp.code}
                      tone={pp.tier === 'Critical' ? 'critical' : 'warning'}
                      label={`BPPL 2024: ${pp.code}`}
                    />
                  ))}
                </div>
              )}
              <p>
                <strong>ESBL:</strong> {selectedRecord.esbl_flag ?? 'not recorded'} ·{' '}
                <strong>Carbapenemase:</strong> {selectedRecord.carbapenemase_flag ?? 'not recorded'}
              </p>
              <p>
                <strong>Explanation:</strong> {selectedRecord.shap_summary}
              </p>
            </section>

            {(selectedRecord.ast_flags?.length ?? 0) > 0 && (
              <section className="p-3.5 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs space-y-1">
                <p className="font-semibold">CLSI / EUCAST Expert Rule Alerts</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {selectedRecord.ast_flags?.map((fl, i) => (
                    <li key={`${fl.code}-${i}`}>{fl.message}</li>
                  ))}
                </ul>
              </section>
            )}

            {(selectedRecord.ast_panel_results?.length ?? 0) > 0 && (
              <section className="space-y-2 text-xs">
                <h3 className="font-display text-sm font-semibold">Full Multi-Drug AST Panel</h3>
                <div className="overflow-x-auto border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-primary)] text-[var(--text-muted)] border-b border-[var(--border-primary)]">
                      <tr>
                        <th className="py-2 px-2.5 font-medium">Agent</th>
                        <th className="py-2 px-2.5 font-medium">Class</th>
                        <th className="py-2 px-2.5 font-medium text-center">Reported</th>
                        <th className="py-2 px-2.5 font-medium text-center">Auto BP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      {selectedRecord.ast_panel_results?.map((row, idx) => (
                        <tr key={`${row.antibiotic_tested}-${idx}`}>
                          <td className="py-2 px-2.5 font-medium">{row.antibiotic_tested}</td>
                          <td className="py-2 px-2.5 text-[var(--text-secondary)]">{row.antibiotic_class}</td>
                          <td className="py-2 px-2.5 text-center font-mono font-semibold">{row.reported_sir}</td>
                          <td className="py-2 px-2.5 text-center font-mono">
                            {row.auto_interpreted_sir || 'N/A'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {selectedRecord.lab_status === 'confirmed' && (
              <section className="p-3.5 rounded-[var(--radius-card)] bg-[var(--status-success-bg)] text-[var(--status-success-text)] border border-[var(--status-success-border)] text-xs space-y-1">
                <p className="font-semibold">
                  Laboratory confirmation recorded: {selectedRecord.confirmed_mdr ? 'MDR Confirmed' : 'Non-MDR Confirmed'}
                </p>
                {selectedRecord.outcome_notes && <p>{selectedRecord.outcome_notes}</p>}
                {selectedRecord.confirmed_by && (
                  <p className="opacity-85">
                    Confirmed by {selectedRecord.confirmed_by} at {selectedRecord.confirmed_at}
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </Drawer>

      {/* Audited Outcome Confirmation Modal */}
      <Modal
        isOpen={confirmOutcomeOpen}
        onClose={() => {
          setConfirmOutcomeOpen(false);
          setConflictInfo(null);
        }}
        title="Confirm laboratory outcome"
        description="This action updates model performance statistics and is recorded in the security audit log."
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setConfirmOutcomeOpen(false);
                setConflictInfo(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={confirmOutcomeMutation.isPending}
              onClick={handleConfirmOutcome}
            >
              Confirm outcome
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          {conflictInfo && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] space-y-2"
            >
              <p className="font-semibold">Record changed on server (HTTP 409 conflict)</p>
              <p>{conflictInfo.message}</p>
              {(conflictInfo.currentLabStatus || conflictInfo.currentConfirmedAt) && (
                <p className="font-mono text-[11px]">
                  Latest status: {conflictInfo.currentLabStatus ?? 'unknown'}
                  {conflictInfo.currentConfirmedAt ? ` · Confirmed: ${conflictInfo.currentConfirmedAt}` : ''}
                </p>
              )}
              <Button
                variant="secondary"
                size="sm"
                loading={predictionsQuery.isFetching}
                onClick={() => void handleRefreshAfterConflict()}
              >
                Refresh record
              </Button>
            </div>
          )}
          <div>
            <label htmlFor="confirmed-mdr" className="block font-medium text-[var(--text-secondary)]">
              Final laboratory MDR determination
            </label>
            <select
              id="confirmed-mdr"
              value={confirmedMdrInput}
              onChange={(e) => setConfirmedMdrInput(e.target.value as 'true' | 'false')}
              className="mt-1.5 w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="true">Confirmed Multidrug-Resistant (MDR)</option>
              <option value="false">Confirmed Non-MDR</option>
            </select>
          </div>
          <div>
            <label htmlFor="outcome-notes" className="block font-medium text-[var(--text-secondary)]">
              Confirmation notes / susceptibility profile
            </label>
            <textarea
              id="outcome-notes"
              rows={3}
              value={outcomeNotes}
              onChange={(e) => setOutcomeNotes(e.target.value)}
              placeholder="Optional confirmatory culture details..."
              className="mt-1.5 w-full p-2.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
