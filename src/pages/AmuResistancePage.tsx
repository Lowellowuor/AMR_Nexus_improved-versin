import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatCard,
} from '@/src/design-system/primitives';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';

import type { AwareScorecardResponse } from '@/src/types/amr';

interface AmuResponse {
  points: Array<{ county: string; dddPer1000: number; mdrRate: number; sector: string }>;
  total_n: number;
  aware_shares: { access: number; watch: number; reserve: number };
  pearson_r: number | null;
  spearman?: { rho: number; ci_low: number; ci_high: number; n: number } | null;
  consumption_unit?: string;
  ecological_note?: string;
  who_target_access_pct?: number;
}

export function AmuResistancePage() {
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const [sectorFilter, setSectorFilter] = useState<'all' | 'Human' | 'Animal' | 'Environment'>('all');

  const amuQuery = useQuery({
    queryKey: ['analytics', 'amu', sectorFilter] as const,
    queryFn: () =>
      apiClient.get<AmuResponse>(API_ENDPOINTS.analytics.amu, {
        params: { sector: sectorFilter },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const scorecardQuery = useQuery({
    queryKey: ['analytics', 'aware-scorecard'] as const,
    queryFn: () => apiClient.get<AwareScorecardResponse>(API_ENDPOINTS.analytics.awareScorecard),
    staleTime: STALE_TIMES.analytics,
  });

  if (amuQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={3} />;
  }

  if (amuQuery.isError || !amuQuery.data) {
    return (
      <ErrorState
        message={isApiError(amuQuery.error) ? amuQuery.error.message : 'Failed to load AMU analytics.'}
        onRetry={() => void amuQuery.refetch()}
      />
    );
  }

  const {
    points,
    total_n: totalN,
    aware_shares: shares,
    pearson_r: pearsonR,
    spearman,
    consumption_unit: consumptionUnit,
    ecological_note: ecologicalNote,
    who_target_access_pct: amuTargetPct,
  } = amuQuery.data;
  const minSectorThreshold = 3;
  const belowThreshold = points.length < minSectorThreshold;
  const scorecard = scorecardQuery.data;
  const targetAccessPct = scorecard?.who_target_access_pct ?? amuTargetPct ?? 70;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Antimicrobial Stewardship · WHO AWaRe 2025</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Antimicrobial Use (AMU) & Resistance Correlation
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {consumptionUnit || 'DDD / 1,000 inhabitant-days'} paired with county MDR prevalence and UNGA 2024 &ge; {targetAccessPct}% Access targets.
          </p>
        </div>

        <select
          aria-label="Filter AMU sector"
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value as typeof sectorFilter)}
          className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Sectors</option>
          <option value="Human">Human</option>
          <option value="Animal">Animal</option>
          <option value="Environment">Environment (not applicable for DDD)</option>
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Access group share" value={`${shares.access}%`} n={totalN} subtitle={`UNGA 2024 target >= ${targetAccessPct}%`} />
        <StatCard label="Watch group share" value={`${shares.watch}%`} n={totalN} subtitle="Primary stewardship focus" />
        <StatCard label="Reserve group share" value={`${shares.reserve}%`} n={totalN} subtitle="Restricted / pre-authorised" />
      </div>

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">AMU Consumption vs MDR Rate</h2>
          {!belowThreshold && (
            <div className="flex flex-wrap items-center gap-2">
              {spearman ? (
                <Badge
                  tone="info"
                  label={`Spearman rho = ${spearman.rho} (95% CI [${spearman.ci_low}, ${spearman.ci_high}], n=${spearman.n})`}
                />
              ) : (
                pearsonR !== null && (
                  <Badge tone="info" label={`Pearson r = ${pearsonR} (n=${points.length} reporting cohorts)`} />
                )
              )}
            </div>
          )}
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          {ecologicalNote ||
            'Ecological county-level correlation between antimicrobial consumption and isolate MDR rate; does not establish individual-level causality and is subject to testing intensity confounding.'}
        </p>

        {belowThreshold ? (
          <EmptyState
            title="Minimum sector threshold not met"
            description={`Correlation requires at least ${minSectorThreshold} reporting county cohorts in the selected sector (currently n=${points.length}).`}
          />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="dddPer1000"
                  name={consumptionUnit || 'DDD / 1,000'}
                  stroke={palette.axisStroke}
                  tick={{ fill: palette.tickText, fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="mdrRate"
                  name="MDR %"
                  unit="%"
                  domain={[25, 55]}
                  stroke={palette.axisStroke}
                  tick={{ fill: palette.tickText, fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  contentStyle={{
                    backgroundColor: palette.tooltipBg,
                    borderColor: palette.tooltipBorder,
                    color: palette.tooltipText,
                    fontSize: 12,
                  }}
                />
                <Scatter name="Counties" data={points} fill={palette.primaryTeal} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold">
              WHO AWaRe Facility Stewardship Scorecard (&ge; {targetAccessPct}% Access Target)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {scorecard?.metric_basis || 'Isolate AST exposure proxy'} — tracks facility Access-group share against the UNGA 2024 &ge; {targetAccessPct}% benchmark and flags Reserve-agent spikes.
            </p>
          </div>
          {scorecard && (
            <Badge
              tone={scorecard.facilities_meeting_target > 0 ? 'info' : 'warning'}
              label={`${scorecard.facilities_meeting_target} / ${scorecard.facilities_total} facilities >= ${targetAccessPct}% Access`}
            />
          )}
        </div>

        {scorecardQuery.isLoading ? (
          <LoadingSkeleton variant="table" count={4} />
        ) : !scorecard || scorecard.facilities.length === 0 ? (
          <EmptyState
            title="No facility AWaRe records yet"
            description="Facility stewardship rows appear once isolates with AWaRe antimicrobial classifications are recorded."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-medium">Facility</th>
                  <th className="py-2 px-3 font-medium">County</th>
                  <th className="py-2 px-3 font-medium text-right">Isolates (n)</th>
                  <th className="py-2 px-3 font-medium text-right">Access %</th>
                  <th className="py-2 px-3 font-medium text-right">Watch %</th>
                  <th className="py-2 px-3 font-medium text-right">Reserve %</th>
                  <th className="py-2 px-3 font-medium text-right">MDR %</th>
                  <th className="py-2 pl-3 font-medium">Stewardship Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {scorecard.facilities.map((row) => {
                  const meetsTarget = row.meets_who_70_target ?? row.meets_who_60_target;
                  return (
                    <tr key={`${row.facility_name}-${row.county}`} className="hover:bg-[var(--bg-secondary)]/50">
                      <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">{row.facility_name}</td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">{row.county}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.total_n}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                        {row.access_pct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.watch_pct.toFixed(1)}%</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.reserve_pct.toFixed(1)}%</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.mdr_rate.toFixed(1)}%</td>
                      <td className="py-2.5 pl-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            tone={meetsTarget ? 'success' : 'warning'}
                            label={meetsTarget ? `Meets >=${targetAccessPct}% Access` : `Below ${targetAccessPct}% Access`}
                          />
                          {row.reserve_alert && <Badge tone="critical" label="Reserve Spike" />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
