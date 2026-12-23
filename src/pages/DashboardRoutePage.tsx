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
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  FlaskConical,
  PackageX,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { RegionDetailDrawer } from '@/src/components/geo/RegionDetailDrawer';
import { KenyaSurveillanceMap } from '@/src/components/map/KenyaSurveillanceMap';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Card,
  ErrorState,
  LoadingSkeleton,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type {
  AlertItem,
  CountyMetric,
  DashboardSummaryResponse,
  PredictionRecord,
  SamplingSite,
  SectorType,
} from '@/src/types/amr';

type PrimaryView = 'trend' | 'map' | 'sector';
type TableTab = 'glass' | 'bppl';

export function DashboardRoutePage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);

  const [selectedScope, setSelectedScope] = useState<string>(user?.county || 'NATIONAL');
  const [windowFilter, setWindowFilter] = useState<'all' | '30d' | '90d' | '180d'>('all');
  const [sectorFilter, setSectorFilter] = useState<'all' | SectorType>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'hospital' | 'community'>('all');
  const [deduplicate, setDeduplicate] = useState<boolean>(true);
  const [showMoreFilters, setShowMoreFilters] = useState<boolean>(false);

  const [primaryView, setPrimaryView] = useState<PrimaryView>('trend');
  const [tableTab, setTableTab] = useState<TableTab>('glass');
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const activeCountyScope = user?.county
    ? user.county
    : selectedScope !== 'NATIONAL'
      ? selectedScope
      : null;

  const isCountyScoped = Boolean(activeCountyScope);
  const isOperationalRole = user?.role === 'clinician';

  const baseCountyParam = useMemo(
    () => (activeCountyScope ? { county: activeCountyScope } : undefined),
    [activeCountyScope]
  );

  const summaryParams = useMemo(
    () => ({
      ...(activeCountyScope ? { county: activeCountyScope } : {}),
      window: windowFilter,
      sector: sectorFilter,
      origin: originFilter,
      deduplicate: deduplicate ? 'true' : 'false',
    }),
    [activeCountyScope, windowFilter, sectorFilter, originFilter, deduplicate]
  );

  const summaryQuery = useQuery({
    queryKey: queryKeys.analytics.dashboard(summaryParams),
    queryFn: () =>
      apiClient.get<DashboardSummaryResponse>(API_ENDPOINTS.analytics.dashboardSummary, {
        params: summaryParams,
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const alertsQuery = useQuery({
    queryKey: queryKeys.alerts.list(baseCountyParam),
    queryFn: () =>
      apiClient.get<{ items: AlertItem[] }>(API_ENDPOINTS.alerts.list, { params: baseCountyParam }),
    staleTime: STALE_TIMES.alerts,
  });

  const predictionsQuery = useQuery({
    queryKey: queryKeys.predictions.list(baseCountyParam),
    queryFn: () =>
      apiClient.get<{ items: PredictionRecord[] }>(API_ENDPOINTS.predictions.list, {
        params: baseCountyParam,
      }),
    staleTime: STALE_TIMES.predictions,
  });

  const samplingSitesQuery = useQuery({
    queryKey: ['analytics', 'sampling_sites', baseCountyParam] as const,
    queryFn: () =>
      apiClient.get<{ items: SamplingSite[] }>(API_ENDPOINTS.analytics.samplingSites, {
        params: baseCountyParam,
      }),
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
    metricBasis: 'Isolate AST exposure proxy',
  };
  const countiesList = summary.counties ?? [];
  const glassIndicators = summary.glass_indicators ?? [];
  const priorityPhenotypes = summary.priority_phenotypes ?? [];
  const mdrTrend = summary.mdr_trend ?? [];
  const bySector = summary.by_sector ?? [];
  const nationalBaselineRate = summary.national_baseline_rate ?? 40.7;
  const countyMetric = activeCountyScope ? countiesList[0] ?? null : null;
  const countySites = samplingSitesQuery.data?.items ?? [];
  const pulse = summary.operational_pulse;
  const readiness = summary.lab_readiness_summary;
  const m39 = summary.m39_summary;
  const amuDdd = summary.stewardship_and_reporting?.amu_ddd;
  const khisSync = summary.stewardship_and_reporting?.khis_sync;

  const accessPct = amuDdd?.access_pct ?? aware.accessPct ?? 0;
  const accessTarget = aware.targetAccessPct ?? 70;
  const accessBelowTarget = accessPct < accessTarget;

  const mdrDelta = isCountyScoped && countyMetric
    ? (countyMetric.delta_vs_national_pp ?? 0)
    : (summary.delta_vs_prev_period_pp ?? 0);

  const openAlertsTotal = summary.open_alerts ?? countyAlerts.filter((a) => a.status !== 'resolved').length;
  const criticalOpen = countyAlerts.filter((a) => a.severity === 'Critical' && a.status !== 'resolved').length;
  const stockAlertsCount = (readiness?.stockout ?? 0) + (readiness?.low_stock ?? 0);
  const topCluster = pulse?.cluster_items?.[0] ?? null;

  const activeFilterCount =
    (sectorFilter !== 'all' ? 1 : 0) +
    (originFilter !== 'all' ? 1 : 0) +
    (!deduplicate ? 1 : 0);

  const dashboardTitle = isCountyScoped
    ? `${activeCountyScope} County Overview`
    : isOperationalRole
      ? 'Clinical & Lab Operations'
      : 'National AMR Overview';

  const dashboardModeLabel = isOperationalRole
    ? 'Operational view'
    : user?.role === 'analyst'
      ? 'Analytical view'
      : 'Strategic overview';

  return (
    <div className="space-y-5">
      {/* Slim Header + Minimal Controls (3 essentials upfront, rest collapsible) */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">
            {isCountyScoped ? `${activeCountyScope} County` : 'Kenya · 47 Counties'} · {dashboardModeLabel}
          </p>
          <h1 className="font-display text-2xl sm:text-[1.75rem] font-bold tracking-[-0.02em] text-[var(--text-primary)] leading-tight">
            {dashboardTitle}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Pre-AST decision support only. Confirm definitive therapy with CLSI/EUCAST culture and susceptibility testing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Time window"
            value={windowFilter}
            onChange={(e) => setWindowFilter(e.target.value as 'all' | '30d' | '90d' | '180d')}
            className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full cursor-pointer"
          >
            <option value="all">Last 6 months</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="180d">Last 180 days</option>
          </select>

          {!user?.county && (
            <select
              aria-label="County scope"
              value={selectedScope}
              onChange={(e) => {
                setSelectedScope(e.target.value);
                setPrimaryView('trend');
              }}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full cursor-pointer"
            >
              <option value="NATIONAL">National scope</option>
              {KENYA_COUNTIES_LIST.map((c) => (
                <option key={c} value={c}>
                  {c} County
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowMoreFilters((prev) => !prev)}
            aria-expanded={showMoreFilters}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-full border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              showMoreFilters || activeFilterCount > 0
                ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] border-[var(--accent-teal-border)]'
                : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              More filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${showMoreFilters ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Collapsible Secondary Filters */}
      {showMoreFilters && (
        <div className="p-4 rounded-[var(--radius-card)] bg-[var(--bg-tertiary)] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Sector filter"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value as 'all' | SectorType)}
              className="min-h-[34px] px-3 py-1 bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full"
            >
              <option value="all">Sector: All Pillars</option>
              <option value="Human">Human Clinical</option>
              <option value="Animal">Animal Health</option>
              <option value="Environment">Environment</option>
            </select>

            <select
              aria-label="Infection origin filter"
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value as 'all' | 'hospital' | 'community')}
              className="min-h-[34px] px-3 py-1 bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full"
            >
              <option value="all">Origin: All Settings</option>
              <option value="hospital">Hospital-origin (&gt;48h)</option>
              <option value="community">Community-origin (&le;48h)</option>
            </select>

            <button
              type="button"
              onClick={() => setDeduplicate((d) => !d)}
              aria-pressed={deduplicate}
              className={`min-h-[34px] px-3 py-1 rounded-full border cursor-pointer transition-colors tabular-nums ${
                deduplicate
                  ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] border-[var(--accent-teal-border)] font-medium'
                  : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-secondary)]'
              }`}
            >
              CLSI M39 First-Isolate: {deduplicate ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center gap-3 text-[var(--text-muted)]">
            {m39 && m39.duplicates_removed > 0 && (
              <span className="font-mono tabular-nums">
                {m39.duplicates_removed} repeats excluded
              </span>
            )}
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSectorFilter('all');
                  setOriginFilter('all');
                  setDeduplicate(true);
                }}
                className="font-semibold text-[var(--accent-teal-text)] hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      {/* ROW 1: 4 Single-Glance KPI Cards with Context & Drill-Down */}
      <section aria-label="Key surveillance indicators" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/history"
          className="group p-5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] hover:border-[var(--accent-teal-border)] transition-colors flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>Total isolates</span>
            <ArrowRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-[var(--accent-teal-text)]" aria-hidden="true" />
          </div>
          <div>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {totalIsolates.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
              Completeness {summary.completeness_rate ?? 0}% · {summary.confirmed_outcomes ?? 0} lab confirmed
            </p>
          </div>
        </Link>

        <Link
          to="/analytics"
          className="group p-5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] hover:border-[var(--accent-teal-border)] transition-colors flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>MDR prevalence</span>
            <span
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                mdrDelta > 0
                  ? 'text-[var(--status-critical-text)]'
                  : 'text-[var(--status-success-text)]'
              }`}
            >
              {mdrDelta > 0 ? `+${mdrDelta.toFixed(1)}` : mdrDelta.toFixed(1)} pp
            </span>
          </div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {(mdrCi.rate ?? 0).toFixed(1)}%
              </p>
              <p className="mt-1 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                95% CI [{(mdrCi.low ?? 0).toFixed(1)}–{(mdrCi.high ?? 0).toFixed(1)}%]
              </p>
            </div>
            {mdrTrend.length > 1 && (
              <div className="w-20 h-9 shrink-0" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={mdrTrend}>
                    <Line
                      type="monotone"
                      dataKey="mdr_rate"
                      stroke={mdrDelta > 0 ? palette.criticalRed : palette.primaryTeal}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </Link>

        <Link
          to="/amu"
          className="group p-5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] hover:border-[var(--accent-teal-border)] transition-colors flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>AWaRe Access share</span>
            <span
              className={`text-[11px] font-semibold ${
                accessBelowTarget
                  ? 'text-[var(--status-warning-text)]'
                  : 'text-[var(--status-success-text)]'
              }`}
            >
              Target &ge; {accessTarget}%
            </span>
          </div>
          <div className="space-y-2">
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {accessPct.toFixed(1)}%
            </p>
            <div className="relative h-2 rounded-full bg-[var(--bg-tertiary)] overflow-visible">
              <div
                className={`h-full rounded-full ${
                  accessBelowTarget
                    ? 'bg-[var(--status-warning-text)]'
                    : 'bg-[var(--accent-teal)]'
                }`}
                style={{ width: `${Math.min(100, Math.max(0, accessPct))}%` }}
              />
              <span
                aria-hidden="true"
                title={`UNGA target ${accessTarget}%`}
                className="absolute top-[-3px] bottom-[-3px] w-[2px] bg-[var(--text-primary)]"
                style={{ left: `${accessTarget}%` }}
              />
            </div>
          </div>
        </Link>

        <Link
          to={isOperationalRole ? '/lab-queue' : '/alerts'}
          className="group p-5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] hover:border-[var(--accent-teal-border)] transition-colors flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>{isOperationalRole ? 'Pending Lab Queue' : 'Open alerts'}</span>
            {criticalOpen > 0 && (
              <span className="text-[11px] font-semibold text-[var(--status-critical-text)] tabular-nums">
                {criticalOpen} critical
              </span>
            )}
          </div>
          <div>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {(isOperationalRole ? (pulse?.lab_queue_pending ?? 0) : openAlertsTotal).toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
              {pulse?.active_clusters ?? 0} IPC clusters · {stockAlertsCount} stock alerts
            </p>
          </div>
        </Link>
      </section>

      {/* ROW 2: Dominant Visual Anchor (8 cols) + Actionable Needs Attention Panel (4 cols) */}
      <section aria-label="Primary surveillance view and urgent actions" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <Card padding="md" className="lg:col-span-8 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                {primaryView === 'trend'
                  ? isCountyScoped
                    ? `${activeCountyScope} vs. National MDR Trend`
                    : 'Monthly National MDR Trend'
                  : primaryView === 'map'
                    ? 'County MDR Geographic Distribution'
                    : 'MDR Prevalence by One Health Sector'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {primaryView === 'trend'
                  ? `National baseline ${nationalBaselineRate.toFixed(1)}% · Hover for monthly figures`
                  : primaryView === 'map'
                    ? 'Click any county marker to inspect its surveillance drawer'
                    : 'Comparing Human, Animal, and Environment sentinel pillars'}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Primary visualization"
              className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-tertiary)]"
            >
              {([
                { id: 'trend', label: 'Trend' },
                { id: 'map', label: 'Map' },
                { id: 'sector', label: 'One Health' },
              ] as const).map((tab) => {
                const active = primaryView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPrimaryView(tab.id)}
                    className={`min-h-[32px] px-3.5 py-1 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="w-full min-h-[290px] flex-1">
            {primaryView === 'trend' && (
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {isCountyScoped && countyMetric ? (
                    <LineChart data={countyMetric.monthly_rates}>
                      <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                      <YAxis domain={[20, 65]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: palette.tooltipBg,
                          borderColor: palette.tooltipBorder,
                          color: palette.tooltipText,
                          borderRadius: 12,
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
                  ) : (
                    <AreaChart data={mdrTrend}>
                      <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                      <YAxis domain={[25, 55]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                      <ReferenceLine
                        y={nationalBaselineRate}
                        stroke={palette.mutedSlate}
                        strokeDasharray="4 4"
                        label={{
                          value: `Baseline ${nationalBaselineRate.toFixed(1)}%`,
                          position: 'insideTopRight',
                          fill: palette.tickText,
                          fontSize: 11,
                        }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: palette.tooltipBg,
                          borderColor: palette.tooltipBorder,
                          color: palette.tooltipText,
                          borderRadius: 12,
                          fontSize: 12,
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="mdr_rate"
                        name="MDR Rate (%)"
                        stroke={palette.primaryTeal}
                        fill={palette.primaryTeal}
                        fillOpacity={0.14}
                        strokeWidth={2.5}
                      />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              </div>
            )}

            {primaryView === 'map' && (
              <KenyaSurveillanceMap
                counties={isCountyScoped && countyMetric ? [countyMetric] : countiesList}
                selectedCounty={drawerCounty?.county ?? (countyMetric?.county || undefined)}
                onSelectCounty={(c) => setDrawerCounty(c)}
                samplingSites={isCountyScoped ? countySites : undefined}
              />
            )}

            {primaryView === 'sector' && (
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bySector} barSize={46}>
                    <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="sector" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 12 }} />
                    <YAxis domain={[0, 60]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: palette.tooltipBg,
                        borderColor: palette.tooltipBorder,
                        color: palette.tooltipText,
                        borderRadius: 12,
                        fontSize: 12,
                      }}
                    />
                    <Bar
                      dataKey="mdr_rate"
                      name="MDR Rate (%)"
                      fill={palette.infoBlue}
                      radius={[10, 10, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </Card>

        {/* Right: Needs Attention Queue (Clean hairline-divided list, max 4–5 rows) */}
        <Card padding="md" className="lg:col-span-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-primary)]">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Needs attention
              </h2>
              <Link to="/alerts" className="text-xs font-semibold text-[var(--accent-teal-text)] hover:underline whitespace-nowrap">
                View all alerts
              </Link>
            </div>

            <ul className="divide-y divide-[var(--border-primary)]">
              <li className="py-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldAlert className="h-4 w-4 text-[var(--status-critical-text)] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                      {pulse?.active_clusters ?? 0} active IPC {(pulse?.active_clusters ?? 0) === 1 ? 'cluster' : 'clusters'}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                      {topCluster
                        ? `${topCluster.facility_name} (${topCluster.ward_type}) · ${topCluster.mechanism}`
                        : 'No 14-day ward clusters in current scope.'}
                    </p>
                  </div>
                </div>
                {user?.role !== 'viewer' && (
                  <Link to="/cases" className="text-xs font-semibold text-[var(--accent-teal-text)] hover:underline shrink-0">
                    Cases
                  </Link>
                )}
              </li>

              <li className="py-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <FlaskConical className="h-4 w-4 text-[var(--accent-teal-text)] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                      {pulse?.lab_queue_pending ?? 0} lab verifications pending
                    </p>
                    <p className="text-xs text-[var(--text-muted)] tabular-nums">
                      {(pulse?.lab_queue_breached ?? 0) > 0
                        ? `${pulse?.lab_queue_breached} SLA breached · `
                        : ''}
                      {pulse?.discrepancies_open ?? 0} CLSI discrepancies open
                    </p>
                  </div>
                </div>
                {user?.role !== 'viewer' && (
                  <Link to="/lab-queue" className="text-xs font-semibold text-[var(--accent-teal-text)] hover:underline shrink-0">
                    Queue
                  </Link>
                )}
              </li>

              <li className="py-3.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <PackageX className="h-4 w-4 text-[var(--status-warning-text)] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                      {stockAlertsCount} diagnostic stock alerts
                    </p>
                    <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                      {readiness?.blind_spot_counties && readiness.blind_spot_counties.length > 0
                        ? readiness.blind_spot_counties.map((b) => b.county).join(', ')
                        : 'All monitored sites report AST media operational.'}
                    </p>
                  </div>
                </div>
                {(user?.role === 'admin' || user?.role === 'analyst') && (
                  <Link to="/data-quality" className="text-xs font-semibold text-[var(--accent-teal-text)] hover:underline shrink-0">
                    Audit
                  </Link>
                )}
              </li>

              {countyAlerts
                .filter((a) => a.status !== 'resolved')
                .slice(0, 2)
                .map((alert) => (
                  <li key={alert.id} className="py-3.5 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle
                        className={`h-4 w-4 shrink-0 mt-0.5 ${
                          alert.severity === 'Critical'
                            ? 'text-[var(--status-critical-text)]'
                            : 'text-[var(--status-warning-text)]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {alert.title}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {alert.severity} · {alert.county || 'National'}
                        </p>
                      </div>
                    </div>
                    <Link to="/alerts" className="text-xs font-semibold text-[var(--accent-teal-text)] hover:underline shrink-0">
                      Open
                    </Link>
                  </li>
                ))}
            </ul>
          </div>

          <div className="pt-3 border-t border-[var(--border-primary)] flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
            <span>KHIS counties: {khisSync?.reporting_counties ?? 0}/{khisSync?.target_counties ?? 47}</span>
            <span>{summary.data_as_of ? `Updated ${summary.data_as_of.slice(0, 10)}` : 'Live feed'}</span>
          </div>
        </Card>
      </section>

      {/* ROW 3: Compact Ranked Summary Table (Zero Nested Cards, Hairline Dividers) */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-primary)]">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              {isCountyScoped ? `${activeCountyScope} breakdown` : 'Priority resistance summary'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isCountyScoped
                ? 'Sub-county MDR rates and top pre-AST priority isolates'
                : 'Click a column view or open Pathogen Explorer for full antibiogram details'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div
              role="tablist"
              aria-label="Summary table view"
              className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-tertiary)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tableTab === 'glass'}
                onClick={() => setTableTab('glass')}
                className={`min-h-[30px] px-3 py-1 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer transition-colors ${
                  tableTab === 'glass'
                    ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isCountyScoped ? 'Sub-counties' : 'WHO GLASS'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tableTab === 'bppl'}
                onClick={() => setTableTab('bppl')}
                className={`min-h-[30px] px-3 py-1 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer transition-colors ${
                  tableTab === 'bppl'
                    ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isCountyScoped ? 'Priority isolates' : 'BPPL 2024'}
              </button>
            </div>

            <Link
              to={isCountyScoped ? '/history' : '/pathogen-explorer'}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-teal-text)] hover:underline whitespace-nowrap"
            >
              <span>{isCountyScoped ? 'All isolates' : 'Pathogen Explorer'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          {!isCountyScoped && tableTab === 'glass' && (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="px-5 py-2.5 font-medium">Pathogen</th>
                  <th className="px-4 py-2.5 font-medium">Priority</th>
                  <th className="px-4 py-2.5 font-medium text-right">Isolates (n)</th>
                  <th className="px-4 py-2.5 font-medium text-right">MDR Rate (95% CI)</th>
                  <th className="px-5 py-2.5 font-medium w-44">Burden</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {glassIndicators.slice(0, 6).map((ind) => {
                  const rate = ind.mdr_rate ?? 0;
                  const highBurden = rate >= 50;
                  return (
                    <tr key={ind.code} className="hover:bg-[var(--bg-tertiary)]/50 transition-colors">
                      <td className="px-5 py-3 font-medium italic text-[var(--text-primary)]">
                        {ind.name}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        {ind.who_priority}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {(ind.n ?? 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                        {rate.toFixed(1)}%{' '}
                        <span className="font-normal text-[var(--text-muted)]">
                          [{(ind.ci_low ?? 0).toFixed(1)}–{(ind.ci_high ?? 0).toFixed(1)}%]
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="h-2 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              highBurden
                                ? 'bg-[var(--status-critical-text)]'
                                : 'bg-[var(--accent-teal)]'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {!isCountyScoped && tableTab === 'bppl' && (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="px-5 py-2.5 font-medium">Phenotype</th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 font-medium">Tier</th>
                  <th className="px-4 py-2.5 font-medium text-right">Tested (n)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Rate</th>
                  <th className="px-5 py-2.5 font-medium w-40">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {priorityPhenotypes.slice(0, 6).map((pp) => {
                  const pct = pp.pct ?? pp.rate ?? 0;
                  const tier = pp.tier ?? pp.who_tier ?? 'High';
                  const count = pp.n ?? pp.tested_n ?? 0;
                  return (
                    <tr key={pp.code} className="hover:bg-[var(--bg-tertiary)]/50 transition-colors">
                      <td className="px-5 py-3 font-mono font-semibold text-[var(--text-primary)]">
                        {pp.code}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">{pp.label}</td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">{tier}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {count.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                        {pct.toFixed(1)}%
                      </td>
                      <td className="px-5 py-3">
                        <div className="h-2 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              tier === 'Critical'
                                ? 'bg-[var(--status-critical-text)]'
                                : 'bg-[var(--accent-teal)]'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {isCountyScoped && countyMetric && tableTab === 'glass' && (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="px-5 py-2.5 font-medium">Sub-county</th>
                  <th className="px-4 py-2.5 font-medium text-right">Isolates (n)</th>
                  <th className="px-4 py-2.5 font-medium text-right">MDR Rate (95% CI)</th>
                  <th className="px-5 py-2.5 font-medium w-44">Burden</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {countyMetric.sub_counties.slice(0, 6).map((sc) => {
                  const ci = wilsonInterval(sc.mdr_count, sc.n);
                  return (
                    <tr key={sc.sub_county} className="hover:bg-[var(--bg-tertiary)]/50 transition-colors">
                      <td className="px-5 py-3 font-medium text-[var(--text-primary)]">
                        {sc.sub_county}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {ci.n.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                        {ci.rate.toFixed(1)}%{' '}
                        <span className="font-normal text-[var(--text-muted)]">
                          [{ci.low.toFixed(1)}–{ci.high.toFixed(1)}%]
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="h-2 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              ci.rate >= 50 ? 'bg-[var(--status-critical-text)]' : 'bg-[var(--accent-teal)]'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, ci.rate))}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {isCountyScoped && tableTab === 'bppl' && (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="px-5 py-2.5 font-medium">Pathogen</th>
                  <th className="px-4 py-2.5 font-medium">Specimen</th>
                  <th className="px-4 py-2.5 font-medium">Patient Hash</th>
                  <th className="px-5 py-2.5 font-medium text-right">Pre-AST MDR Prob.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {priorityIsolates.map((iso) => (
                  <tr key={iso.id} className="hover:bg-[var(--bg-tertiary)]/50 transition-colors">
                    <td className="px-5 py-3 font-medium italic text-[var(--text-primary)]">
                      <Link
                        to={`/history?record=${encodeURIComponent(iso.id)}`}
                        className="hover:underline"
                      >
                        {iso.pathogen}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{iso.specimen_type}</td>
                    <td className="px-4 py-3 font-mono text-[var(--text-muted)]">
                      {iso.patient_id_hash}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                      {(iso.mdr_probability * 100).toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
