import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { Card, ErrorState, Skeleton, StatCard } from '@/src/design-system/primitives';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { CountyMetric } from '@/src/types/amr';

interface DataQualityResponse {
  overall_completeness: number;
  total_n: number;
  empty_sir_pct: number;
  fields: Array<{
    field: string;
    completeness: number;
    valid: number;
    note: string;
  }>;
  counties: CountyMetric[];
}

export function DataQualityPage() {
  const query = useQuery({
    queryKey: ['analytics', 'data_quality'] as const,
    queryFn: () => apiClient.get<DataQualityResponse>(API_ENDPOINTS.analytics.dataQuality),
    staleTime: STALE_TIMES.analytics,
  });

  if (query.isLoading) {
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

  if (query.isError || !query.data) {
    return (
      <ErrorState
        message={isApiError(query.error) ? query.error.message : 'Failed to load data quality metrics.'}
        requestId={isApiError(query.error) ? query.error.requestId : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const data = query.data;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Surveillance Hygiene</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Data Quality & Completeness
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Field-level and county-level completeness and validity metrics across ingested records.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Overall field completeness" value={`${data.overall_completeness.toFixed(1)}%`} n={data.total_n} />
        <StatCard label="Empty sir_result share" value={`${data.empty_sir_pct.toFixed(1)}%`} n={data.total_n} subtitle="Target: 0.0% (mandatory field)" />
        <StatCard
          label="Counties >= 90% complete"
          value={`${data.counties.filter((c) => c.completeness_rate >= 90).length} / ${data.counties.length}`}
        />
      </div>

      <div className="flex items-start gap-2.5 p-3.5 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Empty sir_result alert:</strong> {data.empty_sir_pct.toFixed(1)}% of legacy bulk-import rows lacked a valid
          S/I/R determination and are quarantined until laboratory verification.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card padding="md" className="space-y-3">
          <h2 className="font-display text-base font-semibold">Completeness by field</h2>
          <div className="divide-y divide-[var(--border-primary)]">
            {data.fields.map((row) => (
              <div key={row.field} className="py-2.5 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium font-mono">{row.field}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {row.completeness.toFixed(1)}%
                  </span>
                </div>
                <p className="text-[var(--text-muted)]">{row.note}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card padding="md" className="space-y-3">
          <h2 className="font-display text-base font-semibold">Completeness by county</h2>
          <div className="divide-y divide-[var(--border-primary)]">
            {data.counties.map((c) => (
              <div key={c.county} className="py-2 flex items-center justify-between text-xs">
                <span>{c.county} (n={c.isolates_n})</span>
                <span className="font-mono tabular-nums font-semibold">
                  {c.completeness_rate.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
