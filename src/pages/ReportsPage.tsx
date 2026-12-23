import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Download, FileDown, Printer } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import {
  Badge,
  Button,
  Card,
  DisclaimerBanner,
  ErrorState,
  Skeleton,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { exportClinicalPdf } from '@/src/lib/pdfExport';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { ReportArchiveItem, ReportPreviewResponse } from '@/src/types/amr';

const REPORT_TEMPLATES = [
  { id: 'monthly_amr', name: 'Monthly National AMR Surveillance Summary', cadence: 'Monthly', scope: '47 Counties · All Sectors' },
  { id: 'quarterly_policy', name: 'National Antimicrobial Policy & AWaRe Brief', cadence: 'Quarterly', scope: 'UNGA 70% Access & Stewardship' },
  { id: 'county_scorecard', name: 'County AMR Executive Scorecard', cadence: 'Monthly', scope: 'County Facilities, Readiness & Clusters' },
  { id: 'one_health', name: 'One Health Tricycle & Cross-Sector Dossier', cadence: 'Quarterly', scope: 'Human + DVS Animal + NEMA Environment' },
] as const;

export function ReportsPage() {
  const { user } = useAuth();
  const isReadOnly = user?.role === 'viewer';
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>('monthly_amr');
  const [countyFilter, setCountyFilter] = useState<string>(user?.county || '');
  const [selectedArchive, setSelectedArchive] = useState<ReportArchiveItem | null>(null);

  const previewQuery = useQuery({
    queryKey: ['analytics', 'report-preview', selectedId, countyFilter] as const,
    queryFn: () => {
      const params = new URLSearchParams({ template: selectedId });
      if (countyFilter) params.set('county', countyFilter);
      return apiClient.get<ReportPreviewResponse>(`${API_ENDPOINTS.analytics.reportPreview}?${params.toString()}`);
    },
    staleTime: STALE_TIMES.analytics,
  });

  const archiveQuery = useQuery({
    queryKey: ['reports', 'archive'] as const,
    queryFn: () => apiClient.get<{ items: ReportArchiveItem[] }>(API_ENDPOINTS.analytics.reportsArchive),
    staleTime: STALE_TIMES.analytics,
  });

  const archiveMutation = useMutation({
    mutationFn: (preview: ReportPreviewResponse) =>
      apiClient.post<ReportArchiveItem>(API_ENDPOINTS.analytics.reportsArchive, {
        template_id: preview.template_id,
        title: preview.title,
        scope: preview.scope,
        format: 'PDF + CSV',
        period: preview.period,
        summary: {
          headline_metrics: preview.headline_metrics,
          key_findings: preview.key_findings,
          total_isolates: preview.summary.total_isolates,
          mdr_rate: preview.summary.mdr_ci.rate,
        },
      }),
    onSuccess: (created) => {
      setSelectedArchive(created);
      void queryClient.invalidateQueries({ queryKey: ['reports', 'archive'] });
      pushToast({ title: `Saved archive snapshot ${created.id}`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to save report snapshot.', tone: 'error' });
    },
  });

  if (previewQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (previewQuery.isError || !previewQuery.data) {
    return (
      <ErrorState
        message={isApiError(previewQuery.error) ? previewQuery.error.message : 'Failed to load surveillance report data.'}
        requestId={isApiError(previewQuery.error) ? previewQuery.error.requestId : undefined}
        onRetry={() => void previewQuery.refetch()}
      />
    );
  }

  const preview = previewQuery.data;
  const dash = preview.summary;
  const activeTemplate = REPORT_TEMPLATES.find((r) => r.id === selectedId) ?? REPORT_TEMPLATES[0];
  const archivedItems = archiveQuery.data?.items ?? [];

  const handleExportPdf = async () => {
    await exportClinicalPdf({
      title: preview.title,
      subtitle: `Scope: ${preview.scope} · Period: ${preview.period} · Cadence: ${activeTemplate.cadence}`,
      sections: [
        {
          heading: 'Headline Surveillance Metrics',
          lines: preview.headline_metrics.map((m) => `${m.label}: ${m.value}`),
        },
        {
          heading: 'Key Epidemiological Findings',
          lines: preview.key_findings,
        },
        {
          heading: 'WHO GLASS Priority Pathogens',
          lines: dash.glass_indicators.map(
            (g) => `${g.name} (${g.who_priority}): ${g.mdr_rate}% [95% CI ${g.ci_low}%–${g.ci_high}%], n=${g.n}`
          ),
        },
      ],
      filename: `amr-nexus-${preview.template_id}-${preview.scope.toLowerCase().replace(/\s+/g, '-')}.pdf`,
    });
  };

  const handleExportCsv = () => {
    const lines = [
      `# TEMPLATE=${preview.template_id},SCOPE=${preview.scope},PERIOD=${preview.period}`,
      'pathogen_code,pathogen_name,who_priority,isolates_n,mdr_rate_pct,ci_low_pct,ci_high_pct',
      ...dash.glass_indicators.map((g) =>
        [g.code, g.name, g.who_priority, g.n, g.mdr_rate, g.ci_low, g.ci_high].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `amr-nexus-${preview.template_id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ title: `${preview.title} CSV exported`, tone: 'success' });
  };

  const handleExportArchiveSnapshot = async (item: ReportArchiveItem) => {
    const metrics = Array.isArray(item.summary?.headline_metrics)
      ? (item.summary.headline_metrics as Array<{ label: string; value: string }>).map((m) => `${m.label}: ${m.value}`)
      : [`MDR Rate: ${String(item.summary?.mdr_rate ?? 'N/A')}%`, `Total Isolates: ${String(item.summary?.total_isolates ?? 'N/A')}`];
    const findings = Array.isArray(item.summary?.key_findings)
      ? (item.summary.key_findings as string[])
      : ['Archived surveillance snapshot retrieved from repository.'];

    await exportClinicalPdf({
      title: `${item.title} (Archived Snapshot)`,
      subtitle: `Snapshot ${item.id} · Scope: ${item.scope} · Period: ${item.period} · Created by ${item.created_by}`,
      sections: [
        { heading: 'Archived Headline Metrics', lines: metrics },
        { heading: 'Archived Findings', lines: findings },
      ],
      filename: `${item.id}-${item.template_id}.pdf`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Reports &amp; WHO GLASS Exports
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Generate live previews, save versioned snapshots, and export PDF and GLASS CSV submissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <select
            aria-label="Filter report county scope"
            value={countyFilter}
            disabled={Boolean(user?.county)}
            onChange={(e) => setCountyFilter(e.target.value)}
            className="min-h-[36px] px-3 text-xs bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded-full cursor-pointer"
          >
            <option value="">National scope</option>
            {KENYA_COUNTIES_LIST.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <Button variant="secondary" size="sm" onClick={() => window.print()} leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}>
            Print
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportCsv} leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}>
            Export CSV
          </Button>
          {!isReadOnly && (
            <Button
              variant="secondary"
              size="sm"
              loading={archiveMutation.isPending}
              onClick={() => archiveMutation.mutate(preview)}
              leftIcon={<Archive className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Save snapshot
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => void handleExportPdf()} leftIcon={<FileDown className="h-3.5 w-3.5" aria-hidden="true" />}>
            Export PDF
          </Button>
        </div>
      </div>

      <DisclaimerBanner />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="no-print bg-[var(--bg-secondary)] border border-[var(--border-primary)] rounded-[var(--radius-card)] divide-y divide-[var(--border-primary)] overflow-hidden self-start">
          {REPORT_TEMPLATES.map((tpl) => {
            const active = tpl.id === selectedId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setSelectedId(tpl.id);
                  setSelectedArchive(null);
                }}
                className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)]'
                    : 'hover:bg-[var(--bg-tertiary)]/70 text-[var(--text-primary)]'
                }`}
              >
                <p className="text-sm font-semibold">{tpl.name}</p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {tpl.cadence} · {tpl.scope}
                </p>
              </button>
            );
          })}
        </div>

        <Card padding="lg" className="lg:col-span-2 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-3">
            <div>
              <h2 className="font-display text-lg font-semibold">{preview.title}</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Scope: {preview.scope} · Period: {preview.period}
              </p>
            </div>
            <Badge tone="info" label={`Schedule: ${activeTemplate.cadence}`} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {preview.headline_metrics.map((m) => (
              <div
                key={m.label}
                className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)]"
              >
                <p className="text-[11px] text-[var(--text-muted)]">{m.label}</p>
                <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-[var(--text-primary)]">
                  {m.value}
                </p>
              </div>
            ))}
          </div>

          <div className="text-xs space-y-2 text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">Key Surveillance Findings</p>
            <ul className="list-disc pl-5 space-y-1">
              {preview.key_findings.map((finding, idx) => (
                <li key={idx}>{finding}</li>
              ))}
            </ul>
          </div>

          <div className="text-xs space-y-2 text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">WHO GLASS Priority Pathogens</p>
            <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
              {dash.glass_indicators.map((g) => (
                <div key={g.code} className="px-3 py-2 flex items-center justify-between">
                  <span className="italic font-medium">{g.name}</span>
                  <span className="font-mono tabular-nums">
                    {g.mdr_rate}% [{g.ci_low}%–{g.ci_high}%] · n={g.n}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--border-primary)] space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold">Saved Report Archive ({archivedItems.length})</h3>
              <span className="text-[11px] text-[var(--text-muted)]">Click an archived snapshot to export PDF</span>
            </div>
            {archivedItems.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No report snapshots archived yet. Click &ldquo;Save Snapshot&rdquo; above to freeze this briefing.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-primary)]">
                {archivedItems.map((v) => {
                  const isActive = selectedArchive?.id === v.id;
                  return (
                    <div
                      key={v.id}
                      className={`py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                        isActive ? 'bg-[var(--bg-primary)] px-2 rounded-[var(--radius-btn)]' : ''
                      }`}
                    >
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">{v.title}</p>
                        <p className="text-[11px] font-mono text-[var(--text-muted)]">
                          {v.id} · {v.scope} · {v.period} · by {v.created_by}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {v.created_at.slice(0, 10)} · {v.format}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedArchive(v);
                            void handleExportArchiveSnapshot(v);
                          }}
                        >
                          Export Snapshot
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
