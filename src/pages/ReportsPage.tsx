import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileDown, Printer } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  Card,
  DisclaimerBanner,
  ErrorState,
  Skeleton,
  useToast,
} from '@/src/design-system/primitives';
import { exportClinicalPdf } from '@/src/lib/pdfExport';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';

interface ReportSummaryResponse {
  total_isolates: number;
  mdr_ci: { rate: number; low: number; high: number; n: number; k: number };
  completeness_rate: number;
  open_alerts: number;
  glass_indicators: Array<{
    code: string;
    name: string;
    who_priority: 'Critical' | 'High' | 'Medium';
    n: number;
    mdr_rate: number;
    ci_low: number;
    ci_high: number;
  }>;
}

const REPORT_TEMPLATES = [
  { id: 'glass', name: 'WHO GLASS National Submission', cadence: 'Quarterly', scope: 'National Human Blood/Urine/Stool' },
  { id: 'moh', name: 'Ministry of Health Surveillance Brief', cadence: 'Monthly', scope: '47 Counties · All Sectors' },
  { id: 'county', name: 'County AMR Executive Report', cadence: 'Monthly', scope: 'County-Scoped Facilities & Sub-Counties' },
  { id: 'one_health', name: 'One Health Integrated Tripartite Report', cadence: 'Quarterly', scope: 'Human + DVS Animal + NEMA Environment' },
] as const;

const ARCHIVE_VERSIONS = [
  { id: 'rep_2026_11', title: 'MoH Monthly AMR Brief — Nov 2026', format: 'PDF + CSV', published_at: '2026-11-28', version: 'v1.2' },
  { id: 'rep_2026_q3', title: 'WHO GLASS Q3 2026 Submission', format: 'GLASS CSV', published_at: '2026-10-15', version: 'v2.0' },
];

export function ReportsPage() {
  const { pushToast } = useToast();
  const [selectedId, setSelectedId] = useState<string>('glass');

  const summaryQuery = useQuery({
    queryKey: queryKeys.analytics.dashboard(),
    queryFn: () => apiClient.get<ReportSummaryResponse>(API_ENDPOINTS.analytics.dashboardSummary),
    staleTime: STALE_TIMES.analytics,
  });

  if (summaryQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (summaryQuery.isError || !summaryQuery.data) {
    return (
      <ErrorState
        message={isApiError(summaryQuery.error) ? summaryQuery.error.message : 'Failed to load surveillance report data.'}
        requestId={isApiError(summaryQuery.error) ? summaryQuery.error.requestId : undefined}
        onRetry={() => void summaryQuery.refetch()}
      />
    );
  }

  const dash = summaryQuery.data;
  const activeTemplate = REPORT_TEMPLATES.find((r) => r.id === selectedId) ?? REPORT_TEMPLATES[0];

  const handleExportPdf = async () => {
    await exportClinicalPdf({
      title: activeTemplate.name,
      subtitle: `Scope: ${activeTemplate.scope} · Cadence: ${activeTemplate.cadence}`,
      sections: [
        {
          heading: 'Executive Summary',
          lines: [
            `Total Isolates: n=${dash.total_isolates.toLocaleString()} | National MDR Prevalence: ${dash.mdr_ci.rate.toFixed(1)}% [95% CI ${dash.mdr_ci.low.toFixed(1)}%–${dash.mdr_ci.high.toFixed(1)}%]`,
            `Field Completeness: ${dash.completeness_rate}% | Active Alerts: ${dash.open_alerts}`,
          ],
        },
        {
          heading: 'WHO GLASS Priority Pathogens',
          lines: dash.glass_indicators.map(
            (g) => `${g.name} (${g.who_priority}): ${g.mdr_rate}% [95% CI ${g.ci_low}%–${g.ci_high}%], n=${g.n}`
          ),
        },
      ],
      filename: `amr-nexus-${activeTemplate.id}-report.pdf`,
    });
  };

  const handleExportCsv = () => {
    const lines = [
      'pathogen_code,pathogen_name,who_priority,isolates_n,mdr_rate_pct,ci_low_pct,ci_high_pct',
      ...dash.glass_indicators.map((g) =>
        [g.code, g.name, g.who_priority, g.n, g.mdr_rate, g.ci_low, g.ci_high].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `amr-nexus-${activeTemplate.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ title: `${activeTemplate.name} CSV exported`, tone: 'success' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Official Reporting</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Reports & WHO GLASS Exports
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Generate print-ready reports and GLASS-compliant CSV submissions with confidence intervals and clinical disclaimers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <Button variant="secondary" size="sm" onClick={() => window.print()} leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}>
            Print
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportCsv} leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}>
            Export CSV
          </Button>
          <Button variant="primary" size="sm" onClick={() => void handleExportPdf()} leftIcon={<FileDown className="h-3.5 w-3.5" aria-hidden="true" />}>
            Export PDF
          </Button>
        </div>
      </div>

      <DisclaimerBanner />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-2 no-print">
          {REPORT_TEMPLATES.map((tpl) => {
            const active = tpl.id === selectedId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setSelectedId(tpl.id)}
                className={`w-full text-left p-3.5 rounded-[var(--radius-card)] border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-teal-surface)] border-[var(--accent-teal-border)]'
                    : 'bg-[var(--bg-secondary)] border-[var(--border-primary)] hover:bg-[var(--bg-tertiary)]'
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

        <Card padding="lg" className="lg:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-3">
            <div>
              <h2 className="font-display text-lg font-semibold">{activeTemplate.name}</h2>
              <p className="text-xs text-[var(--text-muted)]">{activeTemplate.scope}</p>
            </div>
            <Badge tone="info" label={`Schedule: ${activeTemplate.cadence}`} />
          </div>

          <div className="text-xs space-y-2 text-[var(--text-secondary)]">
            <p>
              <strong>Summary metrics:</strong> Total isolates n={dash.total_isolates.toLocaleString()},
              MDR prevalence {dash.mdr_ci.rate.toFixed(1)}% [95% CI {dash.mdr_ci.low.toFixed(1)}%–
              {dash.mdr_ci.high.toFixed(1)}%], field completeness {dash.completeness_rate}%.
            </p>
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

          <div className="pt-3 border-t border-[var(--border-primary)]">
            <h3 className="font-display text-sm font-semibold mb-2">Versioned Report Archive</h3>
            <div className="divide-y divide-[var(--border-primary)]">
              {ARCHIVE_VERSIONS.map((v) => (
                <div key={v.id} className="py-2 flex items-center justify-between text-xs">
                  <span>
                    {v.title} ({v.version})
                  </span>
                  <span className="font-mono text-[var(--text-muted)]">
                    {v.published_at} · {v.format}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
