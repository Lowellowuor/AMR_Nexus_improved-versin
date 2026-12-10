import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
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
  Tabs,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { CaseRecord } from '@/src/types/amr';

export function CasesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const [episodeTab, setEpisodeTab] = useState<'all' | 'patient' | 'ipc_cluster'>('all');
  const [search, setSearch] = useState('');
  const [validationFilter, setValidationFilter] = useState('all');

  const casesQuery = useQuery({
    queryKey: queryKeys.cases.list(),
    queryFn: () => apiClient.get<{ items: CaseRecord[] }>(API_ENDPOINTS.cases.list),
    staleTime: STALE_TIMES.cases,
  });

  const scopedCases = useMemo(
    () => (casesQuery.data?.items ?? []).filter((c) => !user?.county || c.county === user.county),
    [casesQuery.data?.items, user?.county]
  );

  const isCluster = (c: CaseRecord) => Boolean(c.is_ipc_cluster || c.id.startsWith('CASE-IPC-'));

  const cases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedCases.filter((c) => {
      if (episodeTab === 'ipc_cluster' && !isCluster(c)) return false;
      if (episodeTab === 'patient' && isCluster(c)) return false;
      if (validationFilter !== 'all' && c.validation_state !== validationFilter) return false;
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.patient_id_hash.toLowerCase().includes(q) ||
        c.primary_pathogen.toLowerCase().includes(q) ||
        c.facility_name.toLowerCase().includes(q) ||
        (c.ward_type ?? '').toLowerCase().includes(q)
      );
    });
  }, [scopedCases, episodeTab, search, validationFilter]);

  const handleBulkExport = () => {
    const lines = [
      'case_id,dossier_type,patient_id_hash,county,sector,ward_type,patient_count,primary_pathogen,validation_state,status,isolates_n',
      ...cases.map((c) =>
        [
          c.id,
          isCluster(c) ? 'IPC_Cluster' : 'Patient_Episode',
          c.patient_id_hash,
          c.county,
          c.sector,
          c.ward_type || '',
          c.patient_count ?? 1,
          c.primary_pathogen,
          c.validation_state,
          c.status,
          c.isolate_ids.length,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'amr-nexus-cases.csv';
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ title: `Exported ${cases.length} case(s) to CSV`, tone: 'success' });
  };

  const columns: DataTableColumn<CaseRecord>[] = [
    {
      key: 'id',
      header: 'Case ID / Hash',
      sortable: true,
      sortValue: (c) => c.id,
      render: (c) => (
        <div className="text-xs space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono font-semibold">{c.id}</span>
            {isCluster(c) && <Badge tone="critical" label="IPC Outbreak" />}
          </div>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">{c.patient_id_hash}</p>
        </div>
      ),
    },
    {
      key: 'pathogen',
      header: 'Primary Pathogen & Facility',
      render: (c) => (
        <div className="text-xs">
          <p className="font-medium italic">{c.primary_pathogen}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {c.facility_name} ({c.county} · {c.sector})
          </p>
        </div>
      ),
    },
    {
      key: 'ward_patients',
      header: 'Ward / Patients',
      render: (c) => (
        <div className="text-xs">
          <p>{c.ward_type || 'General / Mixed'}</p>
          <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            {c.patient_count ?? 1} patient(s)
          </p>
        </div>
      ),
    },
    {
      key: 'isolates',
      header: 'Isolates',
      align: 'right',
      render: (c) => <span className="font-mono tabular-nums text-xs">n={c.isolate_ids.length}</span>,
    },
    {
      key: 'validation_state',
      header: 'Validation',
      render: (c) => <Badge preset="validation" label={c.validation_state} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => (
        <Badge tone={c.status === 'open' ? 'info' : 'neutral'} label={c.status} />
      ),
    },
  ];

  if (casesQuery.isLoading) {
    return <LoadingSkeleton variant="table" count={4} />;
  }

  if (casesQuery.isError) {
    return (
      <ErrorState
        message={
          isApiError(casesQuery.error) ? casesQuery.error.message : 'Failed to load cases.'
        }
        onRetry={() => void casesQuery.refetch()}
      />
    );
  }

  const clusterCount = scopedCases.filter(isCluster).length;
  const patientCount = scopedCases.length - clusterCount;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Episode &amp; Outbreak Surveillance</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">AMR Cases &amp; IPC Dossiers</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Grouped patient episodes and nosocomial ward outbreak dossiers linked across serial isolates, alerts, and IPC bundles.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={handleBulkExport}
          leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Export CSV ({cases.length})
        </Button>
      </div>

      <Tabs
        ariaLabel="Case dossier scope"
        activeId={episodeTab}
        onChange={(tab) => setEpisodeTab(tab as typeof episodeTab)}
        items={[
          { id: 'all', label: 'All Cases', count: scopedCases.length },
          { id: 'patient', label: 'Patient Episodes', count: patientCount },
          { id: 'ipc_cluster', label: 'IPC Outbreak Dossiers', count: clusterCount },
        ]}
      />

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by case ID, ward, patient hash, pathogen, or facility..."
        hasActiveFilters={Boolean(search || validationFilter !== 'all')}
        onReset={() => {
          setSearch('');
          setValidationFilter('all');
        }}
      >
        <select
          aria-label="Filter by validation state"
          value={validationFilter}
          onChange={(e) => setValidationFilter(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Validation States</option>
          <option value="confirmed">Confirmed</option>
          <option value="pending">Pending</option>
          <option value="discrepancy">Discrepancy</option>
        </select>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={cases}
        rowKey={(c) => c.id}
        onRowClick={(c) => navigate(`/cases/${encodeURIComponent(c.id)}`)}
        caption="AMR case episodes and IPC outbreak dossiers"
        emptySlot={
          <EmptyState
            title="No cases match current filters"
            description="Adjust the dossier tab, validation state filter, or search query."
          />
        }
      />
    </div>
  );
}
