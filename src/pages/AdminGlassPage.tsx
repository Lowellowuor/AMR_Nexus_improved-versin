import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Download, Plus, Sparkles, Trash2 } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  Card,
  DataTable,
  type DataTableColumn,
  ErrorState,
  Modal,
  Skeleton,
  useToast,
} from '@/src/design-system/primitives';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { GlassMapping, UnmappedGlassTerm } from '@/src/types/amr';

export function AdminGlassPage() {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [sourceField, setSourceField] = useState<GlassMapping['source_field']>('specimen');
  const [localValue, setLocalValue] = useState('');
  const [glassCode, setGlassCode] = useState('');
  const [glassLabel, setGlassLabel] = useState('');
  const [terminologySystem, setTerminologySystem] = useState('SNOMED CT');
  const [termVersion, setTermVersion] = useState('2026-09');

  const mappingsQuery = useQuery({
    queryKey: ['admin', 'glass-mappings'] as const,
    queryFn: () => apiClient.get<{ items: GlassMapping[] }>(API_ENDPOINTS.admin.glassMappings),
    staleTime: STALE_TIMES.reference,
  });

  const unmappedDiscoveryQuery = useQuery({
    queryKey: ['admin', 'glass-mappings-unmapped'] as const,
    queryFn: () => apiClient.get<{ items: UnmappedGlassTerm[] }>(API_ENDPOINTS.admin.glassMappingsUnmapped),
    staleTime: STALE_TIMES.analytics,
  });

  const createMutation = useMutation({
    mutationFn: (payload: {
      source_field: GlassMapping['source_field'];
      local_value: string;
      glass_code: string | null;
      glass_label: string | null;
      terminology_system: string;
      version: string;
    }) => apiClient.post<GlassMapping>(API_ENDPOINTS.admin.glassMappings, payload),
    onSuccess: () => {
      setLocalValue('');
      setGlassCode('');
      setGlassLabel('');
      setModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'glass-mappings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'glass-mappings-unmapped'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-events'] });
      pushToast({ title: 'GLASS mapping saved', tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to save mapping', tone: 'critical' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete<void>(API_ENDPOINTS.admin.glassMappingById(id)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'glass-mappings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'glass-mappings-unmapped'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-events'] });
      pushToast({ title: 'Removed GLASS mapping', tone: 'info' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to remove mapping', tone: 'critical' });
    },
  });

  if (mappingsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (mappingsQuery.isError) {
    return (
      <ErrorState
        message={isApiError(mappingsQuery.error) ? mappingsQuery.error.message : 'Failed to load GLASS mappings.'}
        requestId={isApiError(mappingsQuery.error) ? mappingsQuery.error.requestId : undefined}
        onRetry={() => void mappingsQuery.refetch()}
      />
    );
  }

  const mappings = mappingsQuery.data?.items ?? [];
  const mappedCount = mappings.filter((m) => m.mapped).length;
  const coveragePct = mappings.length > 0 ? (mappedCount / mappings.length) * 100 : 0;
  const unmapped = mappings.filter((m) => !m.mapped);
  const discoveredUnmapped = unmappedDiscoveryQuery.data?.items ?? [];

  const openModalWithSuggestion = (term: UnmappedGlassTerm) => {
    setSourceField(term.source_field);
    setLocalValue(term.local_value);
    setGlassCode(term.suggested_code);
    setGlassLabel(term.suggested_label);
    setTerminologySystem(term.terminology_system);
    setModalOpen(true);
  };

  const handleCreate = () => {
    if (!localValue.trim()) return;
    createMutation.mutate({
      source_field: sourceField,
      local_value: localValue.trim(),
      glass_code: glassCode.trim() || null,
      glass_label: glassLabel.trim() || null,
      terminology_system: terminologySystem,
      version: termVersion.trim() || '2026-09',
    });
  };

  const handleDownloadCsv = () => {
    const lines = [
      `# GLASS_COVERAGE_PCT=${coveragePct.toFixed(1)},MAPPED=${mappedCount},TOTAL=${mappings.length}`,
      'source_field,local_value,glass_code,glass_label,terminology_system,version,approved_at,mapped',
      ...mappings.map((m) =>
        [
          m.source_field,
          m.local_value,
          m.glass_code || '',
          m.glass_label || '',
          m.terminology_system || 'WHO GLASS',
          m.version || '',
          m.approved_at || '',
          m.mapped,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'amr-nexus-glass-mappings.csv';
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'GLASS mapping CSV downloaded with coverage header', tone: 'success' });
  };

  const columns: DataTableColumn<GlassMapping>[] = [
    {
      key: 'source_field',
      header: 'Field',
      render: (m) => <span className="font-mono text-xs">{m.source_field}</span>,
    },
    {
      key: 'local_value',
      header: 'Local Term',
      render: (m) => <span className="text-xs font-medium">{m.local_value}</span>,
    },
    {
      key: 'glass_code',
      header: 'Code, Terminology & Approval',
      render: (m) =>
        m.mapped ? (
          <div className="text-xs space-y-0.5">
            <div>
              <code className="font-mono font-semibold">{m.glass_code}</code> · {m.glass_label}
            </div>
            <div className="text-[11px] font-mono text-[var(--text-muted)]">
              {m.terminology_system || 'WHO GLASS'} {m.version ? `v${m.version}` : ''}
              {m.approved_at ? ` · Approved ${m.approved_at.slice(0, 10)}` : ''}
            </div>
          </div>
        ) : (
          <Badge tone="warning" label="Unmapped" />
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (m) => (
        <Button
          variant="ghost"
          size="sm"
          disabled={deleteMutation.isPending}
          onClick={() => deleteMutation.mutate(m.id)}
          leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Delete
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">WHO GLASS Governance</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            GLASS Reference Mapping
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={handleDownloadCsv} leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}>
            Download CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setLocalValue('');
              setGlassCode('');
              setGlassLabel('');
              setModalOpen(true);
            }}
            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Add mapping
          </Button>
        </div>
      </div>

      {/* Coverage Bar */}
      <Card padding="md" className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium">Reference mapping coverage</span>
          <span className="font-mono tabular-nums font-semibold">
            {coveragePct.toFixed(1)}% ({mappedCount}/{mappings.length})
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
          <div className="h-full bg-[var(--accent-teal)]" style={{ width: `${coveragePct}%` }} />
        </div>
      </Card>

      {/* Auto-Discovered Unmapped Terms from Live Surveillance Data */}
      {discoveredUnmapped.length > 0 && (
        <Card padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[var(--accent-teal-text)]" aria-hidden="true" />
                <span>Unmapped Terms Auto-Discovery ({discoveredUnmapped.length})</span>
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Pathogen, antibiotic, and specimen strings appearing in submitted isolates without an active GLASS mapping rule.
              </p>
            </div>
          </div>
          <div className="divide-y divide-[var(--border-primary)] text-xs">
            {discoveredUnmapped.slice(0, 10).map((term) => (
              <div
                key={`${term.source_field}-${term.local_value}`}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="warning" label={term.source_field} />
                    <span className="font-semibold text-[var(--text-primary)]">{term.local_value}</span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      {term.occurrences} isolate(s)
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[var(--text-secondary)]">
                    Suggested: {term.suggested_code} · {term.suggested_label} ({term.terminology_system})
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openModalWithSuggestion(term)}
                >
                  Map with suggestion
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Gap Banner */}
      {unmapped.length > 0 && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            <strong>Unmapped catalog rows ({unmapped.length}):</strong>{' '}
            {unmapped.map((u) => u.local_value).join(', ')}
          </span>
        </div>
      )}

      <DataTable columns={columns} rows={mappings} rowKey={(m) => m.id} caption="GLASS mappings" />

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add WHO GLASS mapping"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" loading={createMutation.isPending} onClick={handleCreate}>
              Save mapping
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="gm-field" className="block font-medium">Source field</label>
            <select id="gm-field" value={sourceField} onChange={(e) => setSourceField(e.target.value as GlassMapping['source_field'])} className="mt-1 w-full min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]">
              <option value="pathogen">pathogen</option>
              <option value="antibiotic">antibiotic</option>
              <option value="specimen">specimen</option>
            </select>
          </div>
          <div>
            <label htmlFor="gm-local" className="block font-medium">Local value</label>
            <input id="gm-local" type="text" value={localValue} onChange={(e) => setLocalValue(e.target.value)} className="mt-1 w-full min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]" />
          </div>
          <div>
            <label htmlFor="gm-code" className="block font-medium">WHO GLASS code</label>
            <input id="gm-code" type="text" value={glassCode} onChange={(e) => setGlassCode(e.target.value)} className="mt-1 w-full min-h-[36px] px-2.5 font-mono bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]" />
          </div>
          <div>
            <label htmlFor="gm-label" className="block font-medium">WHO GLASS label</label>
            <input id="gm-label" type="text" value={glassLabel} onChange={(e) => setGlassLabel(e.target.value)} className="mt-1 w-full min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="gm-system" className="block font-medium">Terminology System</label>
              <select id="gm-system" value={terminologySystem} onChange={(e) => setTerminologySystem(e.target.value)} className="mt-1 w-full min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]">
                <option value="SNOMED CT">SNOMED CT</option>
                <option value="LOINC">LOINC</option>
                <option value="WHO ATC">WHO ATC</option>
                <option value="WHO ATC / LOINC">WHO ATC / LOINC</option>
                <option value="WHO Tricycle / VET">WHO Tricycle / VET</option>
                <option value="WHO GLASS">WHO GLASS</option>
              </select>
            </div>
            <div>
              <label htmlFor="gm-version" className="block font-medium">Version</label>
              <input id="gm-version" type="text" value={termVersion} onChange={(e) => setTermVersion(e.target.value)} className="mt-1 w-full min-h-[36px] px-2.5 font-mono bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]" />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
