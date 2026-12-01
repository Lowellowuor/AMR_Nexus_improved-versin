import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { RegionDetailDrawer } from '@/src/components/geo/RegionDetailDrawer';
import { KenyaSurveillanceMap } from '@/src/components/map/KenyaSurveillanceMap';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Card,
  ConfidenceInterval,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatCard,
  Tabs,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type {
  ActionItem,
  AlertItem,
  CountyMetric,
  PathogenProfile,
  PredictionRecord,
  SamplingSite,
  SectorType,
} from '@/src/types/amr';

interface DashboardSummaryResponse {
  national_baseline_rate: number;
  total_isolates: number;
  total_mdr: number;
  mdr_ci: { rate: number; low: number; high: number; n: number; k: number };
  delta_vs_prev_period_pp: number;
  open_alerts: number;
  confirmed_outcomes: number;
  completeness_rate: number;
  aware_consumption: {
    accessPct: number;
    watchPct: number;
    reservePct: number;
    n: number;
    targetAccessPct?: number;
    metricBasis?: string;
  };
  testing_intensity?: {
    cultures_per_1000_admissions: number;
    blood_culture_rate_pct: number;
    ast_completeness_pct?: number;
    facilities_reporting: number;
  };
  data_as_of?: string;
  priority_phenotypes?: Array<{
    code: string;
    label: string;
    tier?: 'Critical' | 'High' | 'Medium';
    who_tier?: 'Critical' | 'High' | 'Medium';
    n?: number;
    tested_n?: number;
    pct?: number;
    rate?: number;
  }>;
  mdr_trend: Array<{ month: string; mdr_rate: number; ci_low: number; ci_high: number; n: number }>;
  by_sector: Array<{ sector: SectorType; n: number; mdr_count: number; mdr_rate: number; ci_low: number; ci_high: number }>;
  by_pathogen: PathogenProfile[];
  glass_indicators: Array<{
    code: string;
    name: string;
    who_priority: 'Critical' | 'High' | 'Medium';
    n: number;
    mdr_rate: number;
    ci_low: number;
    ci_high: number;
  }>;
  counties: CountyMetric[];
}

export function DashboardRoutePage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);

  const [selectedScope, setSelectedScope] = useState<string>(user?.county || 'NATIONAL');
  const activeCountyScope = user?.county
    ? user.county
    : selectedScope !== 'NATIONAL'
      ? selectedScope
      : null;

  const isCountyScoped = Boolean(activeCountyScope);
  const [countyTab, setCountyTab] = useState('overview');
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const filters = useMemo(
    () => (activeCountyScope ? { county: activeCountyScope } : undefined),
    [activeCountyScope]
  );

  const summaryQuery = useQuery({
    queryKey: queryKeys.analytics.dashboard(filters),
    queryFn: () =>
      apiClient.get<DashboardSummaryResponse>(API_ENDPOINTS.analytics.dashboardSummary, {
        params: filters,
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const alertsQuery = useQuery({
    queryKey: queryKeys.alerts.list(filters),
    queryFn: () =>
      apiClient.get<{ items: AlertItem[] }>(API_ENDPOINTS.alerts.list, { params: filters }),
    staleTime: STALE_TIMES.alerts,
  });

  const predictionsQuery = useQuery({
    queryKey: queryKeys.predictions.list(filters),
    queryFn: () =>
      apiClient.get<{ items: PredictionRecord[] }>(API_ENDPOINTS.predictions.list, {
        params: filters,
      }),
    staleTime: STALE_TIMES.predictions,
  });

  const samplingSitesQuery = useQuery({
    queryKey: ['analytics', 'sampling_sites', filters] as const,
    queryFn: () =>
      apiClient.get<{ items: SamplingSite[] }>(API_ENDPOINTS.analytics.samplingSites, {
        params: filters,
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const actionsQuery = useQuery({
    queryKey: ['actions', filters] as const,
    queryFn: () =>
      apiClient.get<{ items: ActionItem[] }>(API_ENDPOINTS.actions.list, { params: filters }),
    enabled: Boolean(user && user.role !== 'viewer'),
    staleTime: STALE_TIMES.analytics,
  });

  const countyAlerts = useMemo(
    () => alertsQuery.data?.items ?? [],
    [alertsQuery.data?.items]
  );

  const priorityIsolates = useMemo(
    () =>
      [...(predictionsQuery.data?.items ?? [])]
        .sort((a, b) => b.mdr_probability - a.mdr_probability)
        .slice(0, 5),
    [predictionsQuery.data?.items]
  );

  if (summaryQuery.isLoading) {
    return <LoadingSkeleton variant="kpi" count={4} />;
  }

  if (summaryQuery.isError || !summaryQuery.data) {
    return (
      <ErrorState
        message={
          isApiError(summaryQuery.error)
            ? summaryQuery.error.message
            : 'Failed to load dashboard summary.'
        }
        requestId={isApiError(summaryQuery.error) ? summaryQuery.error.requestId : undefined}
        onRetry={() => void summaryQuery.refetch()}
      />
    );
  }

  const summary = summaryQuery.data;
  const totalIsolates = summary.total_isolates ?? 0;
  const mdrCi = summary.mdr_ci ?? { rate: 0, low: 0, high: 0, n: totalIsolates, k: summary.total_mdr ?? 0 };
  const aware = summary.aware_consumption ?? {
    accessPct: 0,
    watchPct: 0,
    reservePct: 0,
    targetAccessPct: 70,
    n: totalIsolates,
    metricBasis: 'Isolate AST susceptibility exposure proxy',
  };
  const countiesList = summary.counties ?? [];
  const glassIndicators = summary.glass_indicators ?? [];
  const priorityPhenotypes = summary.priority_phenotypes ?? [];
  const mdrTrend = summary.mdr_trend ?? [];
  const bySector = summary.by_sector ?? [];
  const nationalBaselineRate = summary.national_baseline_rate ?? 40.7;
  const countyMetric = activeCountyScope ? countiesList[0] ?? null : null;
  const countyActions = actionsQuery.data?.items ?? [];
  const countySites = samplingSitesQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">
            {isCountyScoped ? `${activeCountyScope} County Surveillance` : 'Republic of Kenya · National Surveillance'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            {isCountyScoped ? `${activeCountyScope} County AMR Cockpit` : 'National AMR Surveillance Dashboard'}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Isolate-level multidrug resistance surveillance across Human, Animal, and Environment sectors.
          </p>
        </div>

        {!user?.county && (
          <div className="flex items-center gap-2">
            <label htmlFor="scope-switcher" className="text-xs text-[var(--text-muted)]">
              County scope:
            </label>
            <select
              id="scope-switcher"
              value={selectedScope}
              onChange={(e) => {
                setSelectedScope(e.target.value);
                setCountyTab('overview');
              }}
              className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="NATIONAL">National Dashboard (All Counties)</option>
              {KENYA_COUNTIES_LIST.map((c) => (
                <option key={c} value={c}>
                  County View: {c}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Headline KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total isolates"
          value={totalIsolates.toLocaleString()}
          n={totalIsolates}
          subtitle={`Completeness: ${summary.completeness_rate ?? 0}%${summary.data_as_of ? ` · As of ${summary.data_as_of.slice(0, 10)}` : ''}`}
        />
        <StatCard
          label="MDR prevalence"
          value={`${(mdrCi.rate ?? 0).toFixed(1)}%`}
          n={totalIsolates}
          subtitle={`95% CI [${(mdrCi.low ?? 0).toFixed(1)}%–${(mdrCi.high ?? 0).toFixed(1)}%]`}
          delta={{
            value: isCountyScoped && countyMetric
              ? (countyMetric.delta_vs_national_pp ?? 0)
              : (summary.delta_vs_prev_period_pp ?? 0),
            label: isCountyScoped ? 'vs national' : 'vs prior 6m',
            higherIsWorse: true,
          }}
        />
        <StatCard
          label="Testing intensity"
          value={
            summary.testing_intensity
              ? `${(summary.testing_intensity.cultures_per_1000_admissions ?? 0).toFixed(1)} / 1k`
              : `${(summary.open_alerts ?? 0).toLocaleString()} alerts`
          }
          subtitle={
            summary.testing_intensity
              ? `Blood culture ${(summary.testing_intensity.blood_culture_rate_pct ?? 0).toFixed(1)}% · ${summary.testing_intensity.facilities_reporting ?? 0} sites`
              : `${countyAlerts.filter((a) => a.severity === 'Critical' && a.status !== 'resolved').length} critical open`
          }
        />
        <StatCard
          label="Confirmed lab outcomes"
          value={(summary.confirmed_outcomes ?? 0).toLocaleString()}
          subtitle={`Open alerts: ${summary.open_alerts ?? 0} · Reserve proxy: ${aware.reservePct ?? 0}%`}
        />
      </div>

      {/* County 5-Tab Navigation */}
      {isCountyScoped && (
        <Tabs
          ariaLabel="County dashboard sections"
          activeId={countyTab}
          onChange={setCountyTab}
          items={[
            { id: 'overview', label: 'Overview' },
            { id: 'coverage', label: 'Coverage & operations' },
            { id: 'geography', label: 'Geography' },
            { id: 'alerts', label: 'Alerts', count: countyAlerts.length },
            { id: 'trends', label: 'Trends' },
          ]}
        />
      )}

      {/* NATIONAL VIEW */}
      {!isCountyScoped && (
        <>
          {/* WHO GLASS Indicator Strip + WHO BPPL 2024 + AWaRe Isolate Exposure */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card padding="md" className="lg:col-span-2 space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="font-display text-sm font-semibold">WHO GLASS Priority Pathogen Strip</h2>
                  <Link to="/pathogen-explorer" className="text-xs text-[var(--accent-teal-text)] hover:underline">
                    Open Pathogen Explorer
                  </Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {glassIndicators.map((ind) => (
                    <div
                      key={ind.code}
                      className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold italic truncate">{ind.name}</span>
                        <Badge
                          tone={ind.who_priority === 'Critical' ? 'critical' : 'warning'}
                          label={ind.who_priority}
                        />
                      </div>
                      <ConfidenceInterval rate={ind.mdr_rate ?? 0} low={ind.ci_low ?? 0} high={ind.ci_high ?? 0} n={ind.n ?? 0} />
                    </div>
                  ))}
                </div>
              </div>

              {priorityPhenotypes.length > 0 && (
                <div className="pt-3 border-t border-[var(--border-primary)]">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      WHO BPPL 2024 Priority Phenotypes
                    </h3>
                    <span className="text-[11px] text-[var(--text-muted)]">CRPA reclassified to High tier (2024)</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {priorityPhenotypes.map((pp) => {
                      const tier = pp.tier ?? pp.who_tier ?? 'High';
                      const pct = pp.pct ?? pp.rate ?? 0;
                      const count = pp.n ?? pp.tested_n ?? 0;
                      return (
                        <div
                          key={pp.code}
                          className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono font-semibold">{pp.code}</span>
                            <Badge tone={tier === 'Critical' ? 'critical' : 'warning'} label={tier} />
                          </div>
                          <p className="text-[11px] text-[var(--text-muted)] truncate" title={pp.label}>
                            {pp.label}
                          </p>
                          <p className="font-mono tabular-nums font-medium">
                            {pct.toFixed(1)}% <span className="text-[var(--text-muted)]">({count})</span>
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </Card>

            <Card padding="md">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold">WHO AWaRe Isolate Mix</h2>
                <Badge
                  tone={
                    (aware.accessPct ?? 0) >= (aware.targetAccessPct ?? 70)
                      ? 'success'
                      : 'warning'
                  }
                  label={`Target >= ${aware.targetAccessPct ?? 70}%`}
                />
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                {aware.metricBasis || 'Isolate AST susceptibility exposure proxy'} (n=
                {(aware.n ?? 0).toLocaleString()}) · distinct from ATC/DDD consumption
              </p>
              <div className="mt-4 space-y-2.5 text-xs">
                {[
                  { label: 'Access', pct: aware.accessPct ?? 0, color: 'bg-[var(--status-success-text)]' },
                  { label: 'Watch', pct: aware.watchPct ?? 0, color: 'bg-[var(--status-warning-text)]' },
                  { label: 'Reserve', pct: aware.reservePct ?? 0, color: 'bg-[var(--status-critical-text)]' },
                ].map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span>{item.label}</span>
                      <span className="font-mono tabular-nums font-medium">{item.pct.toFixed(1)}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                      <div className={`h-full ${item.color}`} style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-[var(--text-muted)]">
                UNGA 2024 AMR Political Declaration benchmark: &ge; 70% Access group share by 2030.
              </p>
            </Card>
          </div>

          {/* Interactive County Map */}
          <Card padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-base font-semibold">Kenya County MDR Choropleth & Evolution</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Click any county marker or selector pill below to open its full surveillance drawer.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                National baseline: {nationalBaselineRate.toFixed(1)}%
              </span>
            </div>
            <KenyaSurveillanceMap
              counties={countiesList}
              selectedCounty={drawerCounty?.county}
              onSelectCounty={(c) => setDrawerCounty(c)}
            />
          </Card>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card padding="md">
              <h2 className="font-display text-sm font-semibold mb-1">Monthly National MDR Trend</h2>
              <p className="text-xs text-[var(--text-muted)] mb-4">
                Percentage of multidrug-resistant isolates with 95% Wilson upper/lower bounds
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={mdrTrend}>
                    <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                    <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                    <YAxis domain={[25, 55]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: palette.tooltipBg,
                        borderColor: palette.tooltipBorder,
                        color: palette.tooltipText,
                        fontSize: 12,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="mdr_rate"
                      name="MDR Rate (%)"
                      stroke={palette.primaryTeal}
                      fill={palette.primaryTeal}
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card padding="md">
              <h2 className="font-display text-sm font-semibold mb-1">MDR Prevalence by One Health Sector</h2>
              <p className="text-xs text-[var(--text-muted)] mb-4">
                Human, Animal, and Environment isolate burden across active sites
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bySector}>
                    <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                    <XAxis dataKey="sector" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                    <YAxis domain={[0, 60]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: palette.tooltipBg,
                        borderColor: palette.tooltipBorder,
                        color: palette.tooltipText,
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="mdr_rate" name="MDR Rate (%)" fill={palette.infoBlue} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </>
      )}

      {/* COUNTY VIEW TABS */}
      {isCountyScoped && countyMetric && (
        <>
          {countyTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card padding="md" className="lg:col-span-2 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold">County situation summary</h2>
                  <Badge preset="hotspot" label={countyMetric.hotspot_class} />
                </div>
                <p className="text-sm text-[var(--text-secondary)]">
                  {countyMetric.county} reported{' '}
                  <span className="font-mono font-semibold">{countyMetric.isolates_n}</span> isolates
                  with an MDR rate of{' '}
                  <ConfidenceInterval
                    rate={countyMetric.mdr_rate}
                    low={countyMetric.ci_low}
                    high={countyMetric.ci_high}
                    n={countyMetric.isolates_n}
                  />
                  .
                </p>

                <div>
                  <h3 className="font-display text-sm font-semibold mb-2">Sub-county burden ranking</h3>
                  <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                    {countyMetric.sub_counties.map((sc) => {
                      const ci = wilsonInterval(sc.mdr_count, sc.n);
                      return (
                        <div key={sc.sub_county} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                          <span className="font-medium">{sc.sub_county}</span>
                          <ConfidenceInterval rate={ci.rate} low={ci.low} high={ci.high} n={ci.n} />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>

              <Card padding="md" className="space-y-3">
                <h2 className="font-display text-base font-semibold">Priority isolates (top 5)</h2>
                {priorityIsolates.length === 0 ? (
                  <EmptyState
                    title="No priority isolates"
                    description="No individual priority isolates are recorded for this county yet."
                  />
                ) : (
                  <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                    {priorityIsolates.map((iso) => (
                      <Link
                        key={iso.id}
                        to={`/history?record=${encodeURIComponent(iso.id)}`}
                        className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-[var(--bg-tertiary)]"
                      >
                        <div className="min-w-0">
                          <p className="font-medium italic truncate">{iso.pathogen}</p>
                          <p className="font-mono text-[11px] text-[var(--text-muted)]">
                            {iso.patient_id_hash} · {iso.specimen_type}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono font-semibold shrink-0">
                          {(iso.mdr_probability * 100).toFixed(0)}%
                          <ExternalLink className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {countyTab === 'coverage' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card padding="md" className="space-y-3">
                <h2 className="font-display text-base font-semibold">Reporting completeness & sectors</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Field completeness: <span className="font-mono font-semibold">{countyMetric.completeness_rate}%</span>
                </p>
                <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                  {countyMetric.sector_split.map((s) => (
                    <div key={s.sector} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                      <span>{s.sector}</span>
                      <span className="font-mono tabular-nums">
                        {s.mdr_count}/{s.n} MDR
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
              <Card padding="md" className="space-y-3">
                <h2 className="font-display text-base font-semibold">Intervention tracker</h2>
                {countyActions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No active county interventions open.</p>
                ) : (
                  <div className="space-y-2">
                    {countyActions.map((act) => (
                      <div key={act.id} className="p-3 rounded-[var(--radius-btn)] border border-[var(--border-primary)] text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{act.title}</span>
                          <Badge preset="sla" label={act.sla_status} />
                        </div>
                        <p className="text-[var(--text-muted)]">
                          Assignee: {act.assignee} · Due {act.due_date}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {countyTab === 'geography' && (
            <Card padding="md">
              <h2 className="font-display text-base font-semibold mb-3">{countyMetric.county} County Geography</h2>
              <KenyaSurveillanceMap
                counties={[countyMetric]}
                selectedCounty={countyMetric.county}
                onSelectCounty={(c) => setDrawerCounty(c)}
                samplingSites={countySites}
              />
            </Card>
          )}

          {countyTab === 'alerts' && (
            <Card padding="md" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">County alerts</h2>
                <Link to="/alerts" className="text-xs text-[var(--accent-teal-text)] hover:underline">
                  Open full Alerts queue
                </Link>
              </div>
              {countyAlerts.length === 0 ? (
                <EmptyState title="No active alerts" description="No surveillance alerts are currently open for this county." />
              ) : (
                <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                  {countyAlerts.map((alt) => (
                    <div key={alt.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge preset="severity" label={alt.severity} />
                          <span className="text-sm font-medium">{alt.title}</span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">{alt.description}</p>
                      </div>
                      <Badge preset="sla" label={alt.sla_status} />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {countyTab === 'trends' && (
            <Card padding="md">
              <h2 className="font-display text-base font-semibold mb-1">
                {countyMetric.county} vs National Monthly MDR Trend
              </h2>
              <p className="text-xs text-[var(--text-muted)] mb-4">
                Month-by-month comparison against national baseline
              </p>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={countyMetric.monthly_rates}>
                    <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                    <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                    <YAxis domain={[20, 65]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: palette.tooltipBg,
                        borderColor: palette.tooltipBorder,
                        color: palette.tooltipText,
                        fontSize: 12,
                      }}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="county_rate"
                      name={`${countyMetric.county} MDR %`}
                      stroke={palette.criticalRed}
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="national_rate"
                      name="National Baseline %"
                      stroke={palette.primaryTeal}
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </>
      )}

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
