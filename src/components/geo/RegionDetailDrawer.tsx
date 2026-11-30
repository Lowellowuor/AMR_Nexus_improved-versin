import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { apiClient } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  ConfidenceInterval,
  DeltaPill,
  Drawer,
} from '@/src/design-system/primitives';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type { CountyMetric, PredictionRecord } from '@/src/types/amr';

export interface RegionDetailDrawerProps {
  county: CountyMetric | null;
  isOpen: boolean;
  onClose: () => void;
}

export function RegionDetailDrawer({ county, isOpen, onClose }: RegionDetailDrawerProps) {
  const predictionsQuery = useQuery({
    queryKey: queryKeys.predictions.list({ county: county?.county }),
    queryFn: () =>
      apiClient.get<{ items: PredictionRecord[] }>(API_ENDPOINTS.predictions.list, {
        params: { county: county?.county },
      }),
    enabled: isOpen && Boolean(county?.county),
    staleTime: STALE_TIMES.predictions,
  });

  if (!county) {
    return (
      <Drawer isOpen={isOpen} onClose={onClose} title="County details">
        <p className="text-sm text-[var(--text-muted)]">Select a county on the map to inspect details.</p>
      </Drawer>
    );
  }

  const recentIsolates = (predictionsQuery.data?.items ?? []).slice(0, 5);

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={`${county.county} County Surveillance`}
      subtitle={`Data completeness: ${county.completeness_rate.toFixed(1)}% · ${county.sub_counties.length} sub-counties reporting`}
    >
      <div className="space-y-6">
        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-[var(--radius-card)] bg-[var(--bg-primary)] border border-[var(--border-primary)]">
          <div>
            <p className="text-xs text-[var(--text-muted)]">MDR prevalence (95% Wilson CI)</p>
            <div className="mt-1">
              <ConfidenceInterval
                rate={county.mdr_rate}
                low={county.ci_low}
                high={county.ci_high}
                n={county.isolates_n}
              />
            </div>
          </div>
          <div className="flex flex-col items-start sm:items-end justify-between gap-2">
            <DeltaPill deltaPp={county.delta_vs_national_pp} contextLabel="vs national" />
            <Badge preset="hotspot" label={county.hotspot_class} />
          </div>
        </div>

        {/* Top Pathogens */}
        <section>
          <h3 className="font-display text-sm font-semibold mb-2">Top pathogens</h3>
          <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
            {county.top_pathogens.map((p) => {
              const ci = wilsonInterval(p.mdr_count, p.n);
              return (
                <div key={p.pathogen} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium italic text-[var(--text-primary)]">{p.pathogen}</span>
                  <ConfidenceInterval rate={ci.rate} low={ci.low} high={ci.high} n={ci.n} />
                </div>
              );
            })}
          </div>
        </section>

        {/* Sector & Specimen Split */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <section>
            <h3 className="font-display text-sm font-semibold mb-2">One Health sector split</h3>
            <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
              {county.sector_split.map((s) => {
                const ci = wilsonInterval(s.mdr_count, s.n);
                return (
                  <div key={s.sector} className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">{s.sector}</span>
                    <span className="font-mono tabular-nums text-[var(--text-primary)]">
                      {ci.rate.toFixed(1)}% (n={s.n})
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section>
            <h3 className="font-display text-sm font-semibold mb-2">Specimen split</h3>
            <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
              {county.specimen_split.map((sp) => (
                <div key={sp.specimen} className="px-3 py-2 flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">{sp.specimen}</span>
                  <span className="font-mono tabular-nums text-[var(--text-primary)]">
                    n={sp.n}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Antibiotic-Class Resistance */}
        <section>
          <h3 className="font-display text-sm font-semibold mb-2">Antibiotic-class resistance</h3>
          <div className="space-y-2">
            {county.class_resistance.map((cls) => {
              const ci = wilsonInterval(cls.resistant_n, cls.total_n);
              return (
                <div key={cls.antibiotic_class} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">{cls.antibiotic_class}</span>
                    <ConfidenceInterval rate={ci.rate} low={ci.low} high={ci.high} n={ci.n} />
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent-teal)]"
                      style={{ width: `${Math.min(100, ci.rate)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Recent Isolates */}
        <section>
          <h3 className="font-display text-sm font-semibold mb-2">Recent isolates</h3>
          {recentIsolates.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No individual isolate records cached for this county in the current view.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
              {recentIsolates.map((iso) => (
                <Link
                  key={iso.id}
                  to={`/history?record=${encodeURIComponent(iso.id)}`}
                  onClick={onClose}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-[var(--bg-tertiary)] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      <span className="italic">{iso.pathogen}</span> · {iso.specimen_type}
                    </p>
                    <p className="text-[11px] font-mono text-[var(--text-muted)]">
                      {iso.patient_id_hash} · {iso.antibiotic_tested} ({iso.sir_result})
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums font-semibold">
                      {(iso.mdr_probability * 100).toFixed(0)}%
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
}
