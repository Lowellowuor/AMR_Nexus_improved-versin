import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { RegionDetailDrawer } from '@/src/components/geo/RegionDetailDrawer';
import { KenyaSurveillanceMap } from '@/src/components/map/KenyaSurveillanceMap';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Button,
  Card,
  ConfidenceInterval,
  DateRangePicker,
  type DateRangeValue,
  DeltaPill,
  ErrorState,
  FilterBar,
  LoadingSkeleton,
  StatCard,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type { CountyMetric, DashboardSummaryResponse, PathogenProfile } from '@/src/types/amr';

function inferWindowFromDates(range: DateRangeValue): 'all' | '30d' | '90d' | '180d' {
  const start = Date.parse(range.startDate);
  const end = Date.parse(range.endDate);
  if (Number.isNaN(start) || Number.isNaN(end)) return 'all';
  const days = Math.max(1, Math.round((end - start) / 86_400_000));
  if (days <= 35) return '30d';
  if (days <= 100) return '90d';
  if (days <= 185) return '180d';
  return 'all';
}

export function AnalyticsPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const { pushToast } = useToast();

  const [dateRange, setDateRange] = useState<DateRangeValue>({
    startDate: '2026-06-01',
    endDate: '2026-11-29',
  });
  const [sector, setSector] = useState('');
  const [county, setCounty] = useState(user?.county || '');
  const [pathogen, setPathogen] = useState('');
  const [origin, setOrigin] = useState<'all' | 'hospital' | 'community'>('all');
  const [deduplicate, setDeduplicate] = useState(true);
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const windowParam = inferWindowFromDates(dateRange);

  const summaryQuery = useQuery({
    queryKey: ['analytics', 'dashboard_summary', windowParam, sector, county, pathogen, origin, deduplicate] as const,
    queryFn: () =>
      apiClient.get<DashboardSummaryResponse>(API_ENDPOINTS.analytics.dashboardSummary, {
        params: {
          window: windowParam,
          ...(sector ? { sector } : {}),
          ...(county ? { county } : {}),
          ...(pathogen ? { pathogen } : {}),
          origin,
          deduplicate: deduplicate ? 'true' : 'false',
        },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const pathogensQuery = useQuery({
    queryKey: ['analytics', 'pathogens', deduplicate] as const,
    queryFn: () =>
      apiClient.get<{ items: PathogenProfile[] }>(API_ENDPOINTS.analytics.pathogens, {
        params: { deduplicate: deduplicate ? 'true' : 'false' },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const summary = summaryQuery.data;
  const filteredCounties = useMemo(() => summary?.counties ?? [], [summary?.counties]);
  const pathogens = useMemo(() => pathogensQuery.data?.items ?? [], [pathogensQuery.data?.items]);

  const classBars = useMemo(() => {
    const classes = ['3rd Gen Cephalosporin', 'Fluoroquinolone', 'Aminoglycoside', 'Carbapenem'];
    return classes.map((cls) => {
      let resistant = 0;
      let total = 0;
      for (const c of filteredCounties) {
        const row = c.class_resistance.find((r) => r.antibiotic_class === cls);
        resistant += row?.resistant_n ?? 0;
        total += row?.total_n ?? 0;
      }
      const ci = wilsonInterval(resistant, total);
      return {
        antibiotic_class: cls,
        rate: Number(ci.rate.toFixed(1)),
        low: Number(ci.low.toFixed(1)),
        high: Number(ci.high.toFixed(1)),
        n: total,
      };
    });
  }, [filteredCounties]);

  const handleExportGlassCsv = () => {
    const glassRows = summary?.glass_ris_rows ?? [];
    let lines: string[];
    if (glassRows.length > 0) {
      const headers = [
        'pathogen_code',
        'pathogen',
        'antibiotic',
        'aware_class',
        'tested_n',
        'susceptible_n',
        'intermediate_n',
        'resistant_n',
        'pct_susceptible',
        'pct_resistant',
        'deduplicated',
        'county_scope',
        'period_start',
        'period_end',
      ];
      lines = [
        headers.join(','),
        ...glassRows.map((r) =>
          [
            r.pathogen_code,
            `"${r.pathogen}"`,
            `"${r.antibiotic}"`,
            r.aware_class,
            r.tested_n,
            r.susceptible_n,
            r.intermediate_n,
            r.resistant_n,
            r.pct_susceptible,
            r.pct_resistant,
            r.deduplicated,
            `"${r.county_scope}"`,
            dateRange.startDate,
            dateRange.endDate,
          ].join(',')
        ),
      ];
    } else {
      const headers = ['county', 'isolates_n', 'mdr_count', 'mdr_rate_pct', 'ci_low_pct', 'ci_high_pct', 'period_start', 'period_end'];
      lines = [
        headers.join(','),
        ...filteredCounties.map((c) =>
          [c.county, c.isolates_n, c.mdr_count, c.mdr_rate, c.ci_low, c.ci_high, dateRange.startDate, dateRange.endDate].join(',')
        ),
      ];
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `amr-nexus-glass-ris-${dateRange.endDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ title: `Exported WHO GLASS RIS CSV (${glassRows.length || filteredCounties.length} rows)`, tone: 'success' });
  };

  if (summaryQuery.isLoading || pathogensQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={3} />;
  }

  if (summaryQuery.isError || !summary) {
    return (
      <ErrorState
        message={isApiError(summaryQuery.error) ? summaryQuery.error.message : 'Failed to load analytics.'}
        onRetry={() => void summaryQuery.refetch()}
      />
    );
  }

  const deltaPp = summary.delta_vs_prev_period_pp ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Epidemiological Analytics</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Surveillance Analytics
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live server-stratified denominators, 95% Wilson confidence intervals, CLSI M39 deduplication, and WHO GLASS RIS export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSector('Human');
              setPathogen('Klebsiella pneumoniae');
            }}
          >
            Saved view: Human K. pneumoniae
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleExportGlassCsv}
            leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Export GLASS RIS CSV
          </Button>
        </div>
      </div>

      <FilterBar
        hasActiveFilters={Boolean(sector || (!user?.county && county) || pathogen || origin !== 'all' || !deduplicate)}
        onReset={() => {
          setSector('');
          setCounty(user?.county || '');
          setPathogen('');
          setOrigin('all');
          setDeduplicate(true);
        }}
      >
        <DateRangePicker value={dateRange} onChange={setDateRange} />
        <select
          aria-label="Filter by sector"
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="">All Sectors</option>
          <option value="Human">Human</option>
          <option value="Animal">Animal</option>
          <option value="Environment">Environment</option>
        </select>

        {!user?.county && (
          <select
            aria-label="Filter by county"
            value={county}
            onChange={(e) => setCounty(e.target.value)}
            className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="">All Counties</option>
            {KENYA_COUNTIES_LIST.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Filter by pathogen"
          value={pathogen}
          onChange={(e) => setPathogen(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="">All Pathogens</option>
          {pathogens.map((p) => (
            <option key={p.code} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by infection origin"
          value={origin}
          onChange={(e) => setOrigin(e.target.value as typeof origin)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Origins</option>
          <option value="hospital">Hospital-onset (&gt;2d)</option>
          <option value="community">Community-onset (&le;2d)</option>
        </select>

        <label className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)] flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={deduplicate}
            onChange={(e) => setDeduplicate(e.target.checked)}
            className="accent-[var(--accent-teal)]"
          />
          <span>M39 Dedup</span>
        </label>
      </FilterBar>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          label="Filtered cohort MDR rate"
          value={`${summary.mdr_ci.rate.toFixed(1)}%`}
          n={summary.mdr_ci.n}
          subtitle={`95% Wilson CI [${summary.mdr_ci.low.toFixed(1)}%–${summary.mdr_ci.high.toFixed(1)}%]`}
        />
        <Card padding="md" className="flex flex-col justify-between">
          <p className="text-xs font-medium text-[var(--text-muted)]">Period-over-period shift</p>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="font-display text-2xl font-semibold tabular-nums">
              {deltaPp > 0 ? `+${deltaPp.toFixed(1)}` : deltaPp.toFixed(1)} pp
            </span>
            <DeltaPill deltaPp={deltaPp} contextLabel={`window: ${windowParam}`} />
          </div>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            {dateRange.startDate} to {dateRange.endDate}
          </p>
        </Card>
        <StatCard
          label="Reporting counties"
          value={filteredCounties.length}
          subtitle={
            summary.m39_summary?.duplicates_removed
              ? `${summary.m39_summary.duplicates_removed} repeat isolates removed`
              : 'Active surveillance regions in filter'
          }
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card padding="md">
          <h2 className="font-display text-sm font-semibold mb-1">Resistance by Antibiotic Class</h2>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            With 95% Wilson confidence intervals below
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classBars}>
                <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="antibiotic_class" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 10 }} />
                <YAxis domain={[0, 'auto']} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: palette.tooltipBg,
                    borderColor: palette.tooltipBorder,
                    color: palette.tooltipText,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="rate" name="Resistance %" fill={palette.primaryTeal} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 divide-y divide-[var(--border-primary)] border-t border-[var(--border-primary)]">
            {classBars.map((row) => (
              <div key={row.antibiotic_class} className="py-2 flex items-center justify-between text-xs">
                <span>{row.antibiotic_class}</span>
                <ConfidenceInterval rate={row.rate} low={row.low} high={row.high} n={row.n} />
              </div>
            ))}
          </div>
        </Card>

        <Card padding="md">
          <h2 className="font-display text-sm font-semibold mb-3">Geographic Resistance Distribution</h2>
          <KenyaSurveillanceMap
            counties={filteredCounties}
            selectedCounty={drawerCounty?.county}
            onSelectCounty={setDrawerCounty}
            heightClass="h-[310px]"
          />
        </Card>
      </div>

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
