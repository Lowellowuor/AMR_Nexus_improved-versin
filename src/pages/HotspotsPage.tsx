import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { HelpCircle } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { RegionDetailDrawer } from '@/src/components/geo/RegionDetailDrawer';
import { KenyaSurveillanceMap } from '@/src/components/map/KenyaSurveillanceMap';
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

interface HotspotsResponse {
  items: CountyMetric[];
  hotspot_definitions?: Record<string, string>;
}

export function HotspotsPage() {
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const hotspotsQuery = useQuery({
    queryKey: ['analytics', 'hotspots'] as const,
    queryFn: () => apiClient.get<HotspotsResponse>(API_ENDPOINTS.analytics.hotspots),
    staleTime: STALE_TIMES.analytics,
  });

  if (hotspotsQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={4} />;
  }

  if (hotspotsQuery.isError) {
    return (
      <ErrorState
        message={isApiError(hotspotsQuery.error) ? hotspotsQuery.error.message : 'Failed to load hotspot data.'}
        onRetry={() => void hotspotsQuery.refetch()}
      />
    );
  }

  const counties = hotspotsQuery.data?.items ?? [];
  const definitions = hotspotsQuery.data?.hotspot_definitions ?? {
    Persistent: 'Empirical Bayes rate > national baseline (+5 pp) across >= 3 consecutive months with FDR q < 0.05.',
    Emerging: 'Rapid >= +4 pp rise over the last 60 days with positive exceedance probability.',
    Episodic: 'Single-month spike above +5 pp baseline without multi-month persistence.',
    Baseline: 'Within expected Empirical Bayes confidence envelope.',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Spatial Clustering · Empirical Bayes &amp; BH FDR</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            AMR Surveillance Hotspots
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Counties classified by Empirical-Bayes smoothed longitudinal exceedance and Benjamini–Hochberg FDR q-values.
          </p>
        </div>

        <div
          title={Object.entries(definitions).map(([k, v]) => `${k}: ${v}`).join(' ')}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)] cursor-help"
        >
          <HelpCircle className="h-4 w-4 text-[var(--accent-teal-text)] shrink-0" aria-hidden="true" />
          <span>Empirical Bayes &amp; FDR rules</span>
        </div>
      </div>

      <Card padding="sm" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-[var(--bg-primary)]">
        {Object.entries(definitions).map(([tier, rule]) => (
          <div key={tier} className="space-y-0.5">
            <span className="font-semibold text-[var(--text-primary)]">{tier}:</span>{' '}
            <span className="text-[var(--text-muted)]">{rule}</span>
          </div>
        ))}
      </Card>

      <Card padding="md">
        <KenyaSurveillanceMap
          counties={counties}
          selectedCounty={drawerCounty?.county}
          onSelectCounty={setDrawerCounty}
        />
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {counties.map((c) => (
          <Card
            key={c.county}
            padding="md"
            className="cursor-pointer hover:border-[var(--accent-teal-border)] transition-colors"
            onClick={() => setDrawerCounty(c)}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold">{c.county}</h2>
              <Badge preset="hotspot" label={c.hotspot_class} />
            </div>

            {c.small_cell_suppressed ? (
              <div className="mt-3 p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs text-[var(--text-muted)]">
                Suppressed (&lt; 5 isolates) for privacy under Kenya DPA 2019 viewer disclosure rules.
              </div>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <ConfidenceInterval rate={c.mdr_rate} low={c.ci_low} high={c.ci_high} n={c.isolates_n} />
                  <DeltaPill deltaPp={c.delta_vs_national_pp} contextLabel="vs national" />
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  {c.eb_shrunk_rate != null && <span>EB rate: {c.eb_shrunk_rate.toFixed(1)}%</span>}
                  {c.fdr_q_value != null && <span>FDR q={c.fdr_q_value.toFixed(3)}</span>}
                  {c.cultures_per_1000_admissions != null && (
                    <span>{c.cultures_per_1000_admissions.toFixed(1)}/1k adm</span>
                  )}
                </div>
              </>
            )}

            {(c.diagnostic_blind_spot || c.readiness_status === 'stockout' || c.readiness_status === 'low_stock') && (
              <div className="mt-3 pt-2.5 border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
                {c.diagnostic_blind_spot ? (
                  <Badge
                    tone="warning"
                    label="Diagnostic Blind Spot"
                    title="Zero reported MDR or reagent stockout may mask underlying resistance."
                  />
                ) : (
                  <Badge
                    tone={c.readiness_status === 'stockout' ? 'critical' : 'warning'}
                    label={c.readiness_status === 'stockout' ? 'Reagent Stockout' : 'Low Reagent Stock'}
                  />
                )}
                {c.missing_agents && c.missing_agents.length > 0 ? (
                  <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[180px]" title={c.missing_agents.join(', ')}>
                    Out: {c.missing_agents.join(', ')}
                  </span>
                ) : (
                  <span className="text-[11px] text-[var(--text-muted)]">Verify testing coverage</span>
                )}
              </div>
            )}
          </Card>
        ))}
      </div>

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
