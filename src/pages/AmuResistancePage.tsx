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

interface AmuResponse {
  points: Array<{ county: string; dddPer1000: number; mdrRate: number; sector: string }>;
  total_n: number;
  aware_shares: { access: number; watch: number; reserve: number };
  pearson_r: number | null;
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

  const { points, total_n: totalN, aware_shares: shares, pearson_r: pearsonR } = amuQuery.data;
  const minSectorThreshold = 3;
  const belowThreshold = points.length < minSectorThreshold;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Antimicrobial Stewardship</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Antimicrobial Use (AMU) & Resistance Correlation
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Defined Daily Doses (DDD / 1,000 inhabitant-days) paired with county MDR prevalence.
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
        <StatCard label="Access group share" value={`${shares.access}%`} n={totalN} subtitle="WHO target >= 60%" />
        <StatCard label="Watch group share" value={`${shares.watch}%`} n={totalN} subtitle="Primary stewardship focus" />
        <StatCard label="Reserve group share" value={`${shares.reserve}%`} n={totalN} subtitle="Restricted / pre-authorised" />
      </div>

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">AMU Consumption vs MDR Rate</h2>
          {!belowThreshold && pearsonR !== null && (
            <Badge tone="info" label={`Pearson r = ${pearsonR} (n=${points.length} reporting cohorts)`} />
          )}
        </div>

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
                  name="DDD / 1,000"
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
    </div>
  );
}
