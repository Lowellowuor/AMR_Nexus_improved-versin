import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BookOpen } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { RegionDetailDrawer } from '@/src/components/geo/RegionDetailDrawer';
import { KenyaSurveillanceMap } from '@/src/components/map/KenyaSurveillanceMap';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Button,
  Card,
  ConfidenceInterval,
  ErrorState,
  LoadingSkeleton,
  Tabs,
} from '@/src/design-system/primitives';
import { getChartTheme } from '@/src/lib/chartTheme';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type { CountyMetric, PathogenProfile, PredictionRecord } from '@/src/types/amr';

export function PathogenExplorerPage() {
  const { theme } = useTheme();
  const palette = getChartTheme(theme);

  const [selectedCode, setSelectedCode] = useState('KPN');
  const [activeTab, setActiveTab] = useState('overview');
  const [deduplicate, setDeduplicate] = useState(true);
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const pathogensQuery = useQuery({
    queryKey: ['analytics', 'pathogens', deduplicate] as const,
    queryFn: () =>
      apiClient.get<{ items: PathogenProfile[] }>(API_ENDPOINTS.analytics.pathogens, {
        params: { deduplicate: deduplicate ? 'true' : 'false' },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const countiesQuery = useQuery({
    queryKey: ['analytics', 'county_mdr'] as const,
    queryFn: () => apiClient.get<{ items: CountyMetric[] }>(API_ENDPOINTS.analytics.countyMdr),
    staleTime: STALE_TIMES.analytics,
  });

  const predictionsQuery = useQuery({
    queryKey: queryKeys.predictions.list(),
    queryFn: () => apiClient.get<{ items: PredictionRecord[] }>(API_ENDPOINTS.predictions.list),
    staleTime: STALE_TIMES.predictions,
  });

  const pathogens = useMemo(
    () => pathogensQuery.data?.items ?? [],
    [pathogensQuery.data?.items]
  );

  const pathogen = useMemo(
    () => pathogens.find((p) => p.code === selectedCode) ?? pathogens[0] ?? null,
    [pathogens, selectedCode]
  );

  const recentIsolates = useMemo(() => {
    if (!pathogen) return [];
    return (predictionsQuery.data?.items ?? []).filter((p) => p.pathogen === pathogen.name);
  }, [predictionsQuery.data?.items, pathogen]);

  const mechanismKeys = useMemo(() => {
    const trend = pathogen?.mechanism_trend ?? [];
    if (trend.length === 0) return [];
    return Object.keys(trend[0]).filter((k) => k !== 'month' && k !== 'n');
  }, [pathogen]);

  if (pathogensQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={3} />;
  }

  if (pathogensQuery.isError || !pathogen) {
    return (
      <ErrorState
        message={isApiError(pathogensQuery.error) ? pathogensQuery.error.message : 'Failed to load pathogens.'}
        onRetry={() => void pathogensQuery.refetch()}
      />
    );
  }

  const mdrCi = wilsonInterval(pathogen.mdr_count, pathogen.isolates_n);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Microbiology Intelligence</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-semibold tracking-tight italic">
              {pathogen.name}
            </h1>
            <Badge
              tone={pathogen.who_priority === 'Critical' ? 'critical' : 'warning'}
              label={`WHO BPPL 2024: ${pathogen.who_priority}`}
            />
            {pathogen.who_bppl_2024_phenotype && (
              <Badge tone="info" label={pathogen.who_bppl_2024_phenotype} />
            )}
          </div>
          <div className="mt-1.5">
            <ConfidenceInterval rate={mdrCi.rate} low={mdrCi.low} high={mdrCi.high} n={mdrCi.n} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)] flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={deduplicate}
              onChange={(e) => setDeduplicate(e.target.checked)}
              className="accent-[var(--accent-teal)]"
            />
            <span>CLSI M39 Dedup</span>
          </label>
          <select
            aria-label="Select pathogen"
            value={pathogen.code}
            onChange={(e) => setSelectedCode(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            {pathogens.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name} (n={p.isolates_n})
              </option>
            ))}
          </select>
          <Link to={`/guidance?pathogen=${encodeURIComponent(pathogen.name)}`}>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<BookOpen className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Treatment guidance
            </Button>
          </Link>
        </div>
      </div>

      <Tabs
        ariaLabel="Pathogen Explorer tabs"
        activeId={activeTab}
        onChange={setActiveTab}
        items={[
          { id: 'overview', label: 'Overview' },
          { id: 'resistance', label: 'Resistance & Antibiogram' },
          { id: 'geography', label: 'Geography' },
          { id: 'trends', label: 'Trends & Mechanisms' },
          { id: 'recent', label: 'Recent', count: recentIsolates.length },
        ]}
      />

      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card padding="md" className="space-y-3">
            <h2 className="font-display text-base font-semibold">AWaRe resistance breakdown</h2>
            <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
              {pathogen.aware_resistance.map((row) => {
                const ci = wilsonInterval(row.resistant_n, row.total_n);
                return (
                  <div key={row.aware_class} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <Badge preset="aware" label={row.aware_class} />
                    <ConfidenceInterval rate={ci.rate} low={ci.low} high={ci.high} n={ci.n} />
                  </div>
                );
              })}
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <h2 className="font-display text-base font-semibold">Top affected counties</h2>
            <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
              {pathogen.top_counties.map((tc) => {
                const ci = wilsonInterval(tc.mdr_count, tc.n);
                return (
                  <div key={tc.county} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-medium">{tc.county}</span>
                    <ConfidenceInterval rate={ci.rate} low={ci.low} high={ci.high} n={ci.n} />
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'resistance' && (
        <Card padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold">Antibiogram Profile (S / I / R &amp; 95% Wilson CI)</h2>
            <span className="text-[11px] text-[var(--text-muted)]">
              {deduplicate ? 'CLSI M39 first-isolate deduplicated' : 'Un-deduplicated isolates'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="py-2 pr-4">Antibiotic</th>
                  <th className="py-2 pr-4">AWaRe</th>
                  <th className="py-2 pr-4 text-right">%S (95% CI)</th>
                  <th className="py-2 pr-4 text-right">%I</th>
                  <th className="py-2 pr-4 text-right">%R (95% CI)</th>
                  <th className="py-2 text-right">Tested (n)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {pathogen.antibiogram.map((ab) => {
                  const sCi = wilsonInterval(ab.susceptible_n, ab.total_n);
                  const rCi = wilsonInterval(ab.resistant_n, ab.total_n);
                  const sPct = ab.pct_s ?? sCi.rate;
                  const iPct = ab.pct_i ?? (ab.intermediate_n / Math.max(1, ab.total_n)) * 100;
                  const rPct = ab.pct_r ?? rCi.rate;
                  const sLow = ab.ci_s_low ?? sCi.low;
                  const sHigh = ab.ci_s_high ?? sCi.high;
                  const rLow = ab.ci_r_low ?? rCi.low;
                  const rHigh = ab.ci_r_high ?? rCi.high;
                  return (
                    <tr key={ab.antibiotic}>
                      <td className="py-2.5 pr-4 font-medium">
                        {ab.antibiotic}
                        <span className="block text-[11px] text-[var(--text-muted)]">{ab.antibiotic_class}</span>
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge preset="aware" label={ab.aware_class} />
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[var(--status-success-text)]">
                        {sPct.toFixed(1)}%
                        <span className="block text-[10px] opacity-80">
                          [{sLow.toFixed(0)}–{sHigh.toFixed(0)}%]
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[var(--status-warning-text)]">
                        {iPct.toFixed(1)}%
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[var(--status-critical-text)]">
                        {rPct.toFixed(1)}%
                        <span className="block text-[10px] opacity-80">
                          [{rLow.toFixed(0)}–{rHigh.toFixed(0)}%]
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums">
                        n={ab.total_n}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'geography' && (
        <Card padding="md">
          <h2 className="font-display text-base font-semibold mb-3">County geographic distribution</h2>
          <KenyaSurveillanceMap
            counties={countiesQuery.data?.items ?? []}
            selectedCounty={drawerCounty?.county}
            onSelectCounty={setDrawerCounty}
          />
        </Card>
      )}

      {activeTab === 'trends' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card padding="md">
            <h2 className="font-display text-base font-semibold mb-3">6-Month MDR Trend</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={pathogen.monthly_trend}>
                  <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                  <YAxis domain={['auto', 'auto']} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: palette.tooltipBg,
                      borderColor: palette.tooltipBorder,
                      color: palette.tooltipText,
                      fontSize: 12,
                    }}
                  />
                  <Line type="monotone" dataKey="mdr_rate" name="MDR %" stroke={palette.primaryTeal} strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card padding="md">
            <h2 className="font-display text-base font-semibold mb-3">Resistance Mechanism Trend</h2>
            {mechanismKeys.length === 0 || !(pathogen.mechanism_trend?.length) ? (
              <p className="text-xs text-[var(--text-muted)]">
                Mechanism trend series not available for this pathogen.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={pathogen.mechanism_trend}>
                    <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                    <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                    <YAxis domain={['auto', 'auto']} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: palette.tooltipBg,
                        borderColor: palette.tooltipBorder,
                        color: palette.tooltipText,
                        fontSize: 12,
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {mechanismKeys.map((key, idx) => (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        name={`${key.toUpperCase()} %`}
                        stroke={idx === 0 ? palette.primaryTeal : idx === 1 ? palette.warningAmber : palette.criticalRed}
                        strokeWidth={2}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'recent' && (
        <Card padding="md">
          <h2 className="font-display text-base font-semibold mb-3">Recent isolates</h2>
          <div className="divide-y divide-[var(--border-primary)]">
            {recentIsolates.map((iso) => (
              <Link
                key={iso.id}
                to={`/history?record=${encodeURIComponent(iso.id)}`}
                className="py-2.5 flex items-center justify-between text-xs hover:bg-[var(--bg-tertiary)] px-2 rounded"
              >
                <span>
                  {iso.collection_date} · {iso.facility_name} ({iso.county}) · {iso.antibiotic_tested}: {iso.sir_result}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {(iso.mdr_probability * 100).toFixed(0)}%
                </span>
              </Link>
            ))}
          </div>
        </Card>
      )}

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
