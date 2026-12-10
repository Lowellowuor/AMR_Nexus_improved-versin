import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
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
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatCard,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { AwareScorecardResponse } from '@/src/types/amr';

interface AmuResponse {
  points: Array<{ county: string; dddPer1000: number; mdrRate: number; sector: string }>;
  total_n: number;
  pair?: string;
  x_label?: string;
  y_label?: string;
  aware_shares: { access: number; watch: number; reserve: number };
  aware_proxy_comparison?: {
    pharmacy_ddd_access_pct: number;
    isolate_ast_access_pct: number;
    gap_pp: number;
  } | null;
  under_culturing_alert?: string | null;
  pearson_r: number | null;
  spearman?: { rho: number | null; ci_low: number | null; ci_high: number | null; n: number } | null;
  consumption_unit?: string;
  ecological_note?: string;
  who_target_access_pct?: number;
}

export function AmuResistancePage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);

  const [sectorFilter, setSectorFilter] = useState<'all' | 'Human' | 'Animal' | 'Environment'>('all');
  const [countyFilter, setCountyFilter] = useState(user?.county || '');
  const [windowFilter, setWindowFilter] = useState<'all' | '90d' | '30d'>('all');
  const [pairFilter, setPairFilter] = useState<'overall' | '3gc_esbl' | 'carbapenem_cre' | 'fq_fqr' | 'lag_1q'>('overall');

  const amuQuery = useQuery({
    queryKey: ['analytics', 'amu', sectorFilter, countyFilter, windowFilter, pairFilter] as const,
    queryFn: () =>
      apiClient.get<AmuResponse>(API_ENDPOINTS.analytics.amu, {
        params: {
          sector: sectorFilter,
          ...(countyFilter ? { county: countyFilter } : {}),
          window: windowFilter,
          pair: pairFilter,
        },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const scorecardQuery = useQuery({
    queryKey: ['analytics', 'aware-scorecard', countyFilter, sectorFilter, windowFilter] as const,
    queryFn: () =>
      apiClient.get<AwareScorecardResponse>(API_ENDPOINTS.analytics.awareScorecard, {
        params: {
          ...(countyFilter ? { county: countyFilter } : {}),
          ...(sectorFilter !== 'all' ? { sector: sectorFilter } : {}),
          window: windowFilter,
        },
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

  const {
    points,
    total_n: totalN,
    aware_shares: shares,
    aware_proxy_comparison: proxyComparison,
    under_culturing_alert: underCulturingAlert,
    x_label: xLabel,
    y_label: yLabel,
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
            Antimicrobial Use (AMU) &amp; Resistance Correlation
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {consumptionUnit || 'DDD / 1,000 inhabitant-days'} paired with drug-class resistance and UNGA 2024 &ge; {targetAccessPct}% Access targets.
          </p>
        </div>
      </div>

      <Card padding="md" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="amu-pair" className="block text-[11px] font-medium text-[var(--text-muted)]">
            Drug-Pathogen / Lag Pairing
          </label>
          <select
            id="amu-pair"
            value={pairFilter}
            onChange={(e) => setPairFilter(e.target.value as typeof pairFilter)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="overall">Total DDD vs Overall MDR %</option>
            <option value="3gc_esbl">3GC DDD vs ESBL / 3GC-R %</option>
            <option value="carbapenem_cre">Carbapenem DDD vs CRE / CRAB %</option>
            <option value="fq_fqr">Fluoroquinolone DDD vs FQ-R %</option>
            <option value="lag_1q">Prior-Quarter (-1Q) DDD vs MDR %</option>
          </select>
        </div>

        <div>
          <label htmlFor="amu-sector" className="block text-[11px] font-medium text-[var(--text-muted)]">
            One Health Sector
          </label>
          <select
            id="amu-sector"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value as typeof sectorFilter)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Sectors</option>
            <option value="Human">Human</option>
            <option value="Animal">Animal</option>
            <option value="Environment">Environment (not applicable for DDD)</option>
          </select>
        </div>

        <div>
          <label htmlFor="amu-county" className="block text-[11px] font-medium text-[var(--text-muted)]">
            County Scope
          </label>
          <select
            id="amu-county"
            disabled={Boolean(user?.county)}
            value={countyFilter}
            onChange={(e) => setCountyFilter(e.target.value)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="">All Kenya Counties</option>
            {KENYA_COUNTIES_LIST.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="amu-window" className="block text-[11px] font-medium text-[var(--text-muted)]">
            Time Window
          </label>
          <select
            id="amu-window"
            value={windowFilter}
            onChange={(e) => setWindowFilter(e.target.value as typeof windowFilter)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">Full Reporting Period</option>
            <option value="90d">Last 90 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>
      </Card>

      {underCulturingAlert && (
        <div className="flex items-start gap-2.5 p-3 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{underCulturingAlert}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Pharmacy Access share" value={`${shares.access}%`} n={totalN} subtitle={`UNGA 2024 target >= ${targetAccessPct}%`} />
        <StatCard label="Watch group share" value={`${shares.watch}%`} n={totalN} subtitle="Primary stewardship focus" />
        <StatCard label="Reserve group share" value={`${shares.reserve}%`} n={totalN} subtitle="Restricted / pre-authorised" />
        <Card padding="md" className="space-y-1">
          <p className="text-xs font-medium text-[var(--text-muted)]">DDD vs AST Proxy Gap</p>
          {proxyComparison ? (
            <>
              <p className="font-display text-2xl font-semibold tabular-nums">
                {proxyComparison.gap_pp > 0 ? `+${proxyComparison.gap_pp}` : proxyComparison.gap_pp} pp
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                Pharmacy {proxyComparison.pharmacy_ddd_access_pct}% vs AST {proxyComparison.isolate_ast_access_pct}%
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">Insufficient paired AST volume</p>
          )}
        </Card>
      </div>

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">
            {xLabel || 'AMU Consumption'} vs {yLabel || 'MDR Rate'}
          </h2>
          {!belowThreshold && (
            <div className="flex flex-wrap items-center gap-2">
              {spearman && spearman.rho !== null ? (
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
            description={`Correlation requires at least ${minSectorThreshold} reporting county cohorts in the selected scope (currently n=${points.length}).`}
          />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="dddPer1000"
                  name={xLabel || consumptionUnit || 'DDD / 1,000'}
                  stroke={palette.axisStroke}
                  tick={{ fill: palette.tickText, fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="mdrRate"
                  name={yLabel || 'Resistance %'}
                  unit="%"
                  domain={['auto', 'auto']}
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
                  <th className="py-2 pr-3 font-medium">County</th>
                  <th className="py-2 pr-3 font-medium text-right">Isolates (n)</th>
                  <th className="py-2 pr-3 font-medium text-right">Access %</th>
                  <th className="py-2 pr-3 font-medium text-right">Watch %</th>
                  <th className="py-2 pr-3 font-medium text-right">Reserve %</th>
                  <th className="py-2 pr-3 font-medium text-right">MDR %</th>
                  <th className="py-2 pl-3 font-medium">Stewardship Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {scorecard.facilities.map((row) => {
                  const meetsTarget = row.meets_who_70_target ?? row.meets_who_60_target;
                  return (
                    <tr key={`${row.facility_name}-${row.county}`} className="hover:bg-[var(--bg-secondary)]/50">
                      <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">{row.facility_name}</td>
                      <td className="py-2.5 pr-3 text-[var(--text-secondary)]">{row.county}</td>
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
