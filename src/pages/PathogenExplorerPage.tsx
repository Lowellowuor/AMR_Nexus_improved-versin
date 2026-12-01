import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CartesianGrid,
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
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const pathogensQuery = useQuery({
    queryKey: ['analytics', 'pathogens'] as const,
    queryFn: () => apiClient.get<{ items: PathogenProfile[] }>(API_ENDPOINTS.analytics.pathogens),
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
          { id: 'trends', label: 'Trends' },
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
          <h2 className="font-display text-base font-semibold">Antibiogram Heatmap</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="py-2 pr-4">Antibiotic</th>
                  <th className="py-2 pr-4">AWaRe</th>
                  <th className="py-2 pr-4 text-right">Susceptible %</th>
                  <th className="py-2 pr-4 text-right">Resistant %</th>
                  <th className="py-2 text-right">Tested (n)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {pathogen.antibiogram.map((ab) => {
                  const sPct = (ab.susceptible_n / Math.max(1, ab.total_n)) * 100;
                  const rPct = (ab.resistant_n / Math.max(1, ab.total_n)) * 100;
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
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-[var(--status-critical-text)]">
                        {rPct.toFixed(1)}%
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
        <Card padding="md">
          <h2 className="font-display text-base font-semibold mb-3">6-Month MDR Trend</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={pathogen.monthly_trend}>
                <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                <YAxis domain={[20, 80]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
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
