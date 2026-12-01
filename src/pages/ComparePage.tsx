import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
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
  diff_ci?: {
    ci_low_pp: number;
    ci_high_pp: number;
    p_value: number;
    statistically_distinguishable: boolean;
  };
  min_n_warning?: string | null;
  intensity_warning?: string | null;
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

  const {
    counties,
    scope_a: metricA,
    scope_b: metricB,
    delta_pp: deltaPp,
    diff_ci: diffCi,
    min_n_warning: minNWarning,
    intensity_warning: intensityWarning,
  } = compareQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Comparative Surveillance · Newcombe-Wilson CI</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Compare Scopes & Periods
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Side-by-side comparison of resistance prevalence, Newcombe 95% difference intervals, testing intensity, and denominators.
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

      {(minNWarning || intensityWarning) && (
        <div
          role="note"
          className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs space-y-1"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            {minNWarning && <p>{minNWarning}</p>}
            {intensityWarning && <p>{intensityWarning}</p>}
          </div>
        </div>
      )}

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-primary)] pb-4">
          <div>
            <p className="text-xs text-[var(--text-muted)]">Head-to-head MDR difference ({metricA.county} vs {metricB.county})</p>
            <h2 className="mt-1 font-display text-xl font-semibold tabular-nums">
              {deltaPp >= 0 ? '+' : ''}{deltaPp.toFixed(1)} percentage points
            </h2>
            {diffCi && (
              <p className="mt-1 text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                Newcombe 95% CI [{diffCi.ci_low_pp >= 0 ? '+' : ''}{diffCi.ci_low_pp} pp, {diffCi.ci_high_pp >= 0 ? '+' : ''}{diffCi.ci_high_pp} pp] · p={diffCi.p_value.toFixed(4)}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {diffCi && !diffCi.statistically_distinguishable && (
              <Badge tone="neutral" label="Indistinguishable from chance" />
            )}
            <DeltaPill deltaPp={deltaPp} contextLabel={`vs ${metricB.county}`} />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <h3 className="font-display text-base font-semibold">{metricA.county}</h3>
            <ConfidenceInterval rate={metricA.mdr_rate} low={metricA.ci_low} high={metricA.ci_high} n={metricA.isolates_n} />
            <p className="text-xs text-[var(--text-muted)]">
              Completeness: {metricA.completeness_rate}% · Hotspot: {metricA.hotspot_class}
              {metricA.cultures_per_1000_admissions != null
                ? ` · ${metricA.cultures_per_1000_admissions.toFixed(1)} cultures/1k adm`
                : ''}
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-display text-base font-semibold">{metricB.county}</h3>
            <ConfidenceInterval rate={metricB.mdr_rate} low={metricB.ci_low} high={metricB.ci_high} n={metricB.isolates_n} />
            <p className="text-xs text-[var(--text-muted)]">
              Completeness: {metricB.completeness_rate}% · Hotspot: {metricB.hotspot_class}
              {metricB.cultures_per_1000_admissions != null
                ? ` · ${metricB.cultures_per_1000_admissions.toFixed(1)} cultures/1k adm`
                : ''}
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
