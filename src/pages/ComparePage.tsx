import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Card,
  ConfidenceInterval,
  DeltaPill,
  ErrorState,
  LoadingSkeleton,
} from '@/src/design-system/primitives';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { CountyMetric } from '@/src/types/amr';

interface ComparePeriodsResponse {
  counties: CountyMetric[];
  scope_a: CountyMetric;
  scope_b: CountyMetric;
  delta_pp: number;
}

export function ComparePage() {
  const [scopeA, setScopeA] = useState('Nairobi');
  const [scopeB, setScopeB] = useState('Kisumu');

  const compareQuery = useQuery({
    queryKey: ['analytics', 'compare_periods', scopeA, scopeB] as const,
    queryFn: () =>
      apiClient.get<ComparePeriodsResponse>(API_ENDPOINTS.analytics.comparePeriods, {
        params: { scope_a: scopeA, scope_b: scopeB },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  if (compareQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={2} />;
  }

  if (compareQuery.isError || !compareQuery.data) {
    return (
      <ErrorState
        message={isApiError(compareQuery.error) ? compareQuery.error.message : 'Failed to load cohort comparison.'}
        onRetry={() => void compareQuery.refetch()}
      />
    );
  }

  const { counties, scope_a: metricA, scope_b: metricB, delta_pp: deltaPp } = compareQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Comparative Surveillance</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Compare Scopes & Periods
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Side-by-side comparison of resistance prevalence, denominators, and antibiotic-class shifts.
        </p>
      </div>

      <Card padding="md" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="scope-a" className="block text-xs font-medium text-[var(--text-secondary)]">
            Cohort / County A
          </label>
          <select
            id="scope-a"
            value={metricA.county}
            onChange={(e) => setScopeA(e.target.value)}
            className="mt-1.5 w-full min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            {counties.map((c) => (
              <option key={c.county} value={c.county}>
                {c.county}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="scope-b" className="block text-xs font-medium text-[var(--text-secondary)]">
            Cohort / County B (Reference)
          </label>
          <select
            id="scope-b"
            value={metricB.county}
            onChange={(e) => setScopeB(e.target.value)}
            className="mt-1.5 w-full min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            {counties.map((c) => (
              <option key={c.county} value={c.county}>
                {c.county}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-primary)] pb-4">
          <div>
            <p className="text-xs text-[var(--text-muted)]">Head-to-head MDR difference ({metricA.county} vs {metricB.county})</p>
            <h2 className="mt-1 font-display text-xl font-semibold tabular-nums">
              {deltaPp >= 0 ? '+' : ''}{deltaPp.toFixed(1)} percentage points
            </h2>
          </div>
          <DeltaPill deltaPp={deltaPp} contextLabel={`vs ${metricB.county}`} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <h3 className="font-display text-base font-semibold">{metricA.county}</h3>
            <ConfidenceInterval rate={metricA.mdr_rate} low={metricA.ci_low} high={metricA.ci_high} n={metricA.isolates_n} />
            <p className="text-xs text-[var(--text-muted)]">Completeness: {metricA.completeness_rate}% · Hotspot: {metricA.hotspot_class}</p>
          </div>
          <div className="space-y-2">
            <h3 className="font-display text-base font-semibold">{metricB.county}</h3>
            <ConfidenceInterval rate={metricB.mdr_rate} low={metricB.ci_low} high={metricB.ci_high} n={metricB.isolates_n} />
            <p className="text-xs text-[var(--text-muted)]">Completeness: {metricB.completeness_rate}% · Hotspot: {metricB.hotspot_class}</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
