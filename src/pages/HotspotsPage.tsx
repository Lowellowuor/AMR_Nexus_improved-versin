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

export function HotspotsPage() {
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const hotspotsQuery = useQuery({
    queryKey: ['analytics', 'hotspots'] as const,
    queryFn: () => apiClient.get<{ items: CountyMetric[] }>(API_ENDPOINTS.analytics.hotspots),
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Spatial Clustering</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            AMR Surveillance Hotspots
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Counties classified by longitudinal exceedance against national resistance baselines.
          </p>
        </div>

        <div
          title="Persistent: >= 3 consecutive months above +5 pp baseline; Emerging: rapid >= +4 pp 60-day rise; Episodic: single-month spike; Baseline: within expected range."
          className="inline-flex items-center gap-2 px-3 py-2 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)] cursor-help"
        >
          <HelpCircle className="h-4 w-4 text-[var(--accent-teal-text)] shrink-0" aria-hidden="true" />
          <span>Classification thresholds (hover for rule)</span>
        </div>
      </div>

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
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <ConfidenceInterval rate={c.mdr_rate} low={c.ci_low} high={c.ci_high} n={c.isolates_n} />
              <DeltaPill deltaPp={c.delta_vs_national_pp} contextLabel="vs national" />
            </div>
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
