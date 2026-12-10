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
import { ExternalLink, Filter, FlaskConical, ShieldAlert } from 'lucide-react';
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
  DashboardSummaryResponse,
  PredictionRecord,
  SamplingSite,
  SectorType,
} from '@/src/types/amr';

export function DashboardRoutePage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);

  const [selectedScope, setSelectedScope] = useState<string>(user?.county || 'NATIONAL');
  const [windowFilter, setWindowFilter] = useState<'all' | '30d' | '90d' | '180d'>('all');
  const [sectorFilter, setSectorFilter] = useState<'all' | SectorType>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'hospital' | 'community'>('all');
  const [deduplicate, setDeduplicate] = useState<boolean>(true);

  const activeCountyScope = user?.county
    ? user.county
    : selectedScope !== 'NATIONAL'
      ? selectedScope
      : null;

  const isCountyScoped = Boolean(activeCountyScope);
  const [countyTab, setCountyTab] = useState('overview');
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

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

  const actionsQuery = useQuery({
    queryKey: ['actions', baseCountyParam] as const,
    queryFn: () =>
      apiClient.get<{ items: ActionItem[] }>(API_ENDPOINTS.actions.list, { params: baseCountyParam }),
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
  const pulse = summary.operational_pulse;
  const readiness = summary.lab_readiness_summary;
  const m39 = summary.m39_summary;
  const amuDdd = summary.stewardship_and_reporting?.amu_ddd;
  const khisSync = summary.stewardship_and_reporting?.khis_sync;
  const topCluster = pulse?.cluster_items?.[0] ?? null;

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

      {/* Global Surveillance Filter Bar */}
      <Card padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              Cohort filters:
            </span>
            <div className="inline-flex rounded-[var(--radius-btn)] border border-[var(--border-secondary)] overflow-hidden" role="group" aria-label="Time window filter">
              {([
                { id: 'all', label: 'All 6m' },
                { id: '30d', label: '30d' },
                { id: '90d', label: '90d' },
                { id: '180d', label: '180d' },
              ] as const).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWindowFilter(w.id)}
                  aria-pressed={windowFilter === w.id}
                  className={`px-2.5 py-1.5 cursor-pointer transition-colors ${
                    windowFilter === w.id
                      ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] font-medium'
                      : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Sector filter"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value as 'all' | SectorType)}
              className="min-h-[32px] px-2.5 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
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
              className="min-h-[32px] px-2.5 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="all">Origin: All Settings</option>
              <option value="hospital">Hospital-origin (&gt;48h)</option>
              <option value="community">Community-origin (&le;48h)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setDeduplicate((d) => !d)}
              aria-pressed={deduplicate}
              className={`px-2.5 py-1.5 rounded-[var(--radius-btn)] border cursor-pointer transition-colors tabular-nums ${
                deduplicate
                  ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] border-[var(--accent-teal-border)] font-medium'
                  : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-secondary)]'
              }`}
            >
              CLSI M39 First-Isolate: {deduplicate ? 'On' : 'Off'}
            </button>
            {m39 && m39.duplicates_removed > 0 && (
              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                {m39.duplicates_removed} repeat isolates excluded
              </span>
            )}
          </div>
        </div>
      </Card>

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
          subtitle={`Open alerts: ${summary.open_alerts ?? 0} · KHIS counties: ${khisSync?.reporting_counties ?? 0}/${khisSync?.target_counties ?? 47}`}
        />
      </div>

      {/* Operational IPC, Lab SLA & Reagent Readiness Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card padding="md" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
              <ShieldAlert className="h-3.5 w-3.5 text-[var(--status-critical-text)]" aria-hidden="true" />
              Active 14-day ward clusters (IPC)
            </span>
            <Link to="/cases" className="text-xs text-[var(--accent-teal-text)] hover:underline">
              IPC dossiers
            </Link>
          </div>
          <p className="font-display text-xl font-semibold tabular-nums">
            {pulse?.active_clusters ?? 0} active {(pulse?.active_clusters ?? 0) === 1 ? 'cluster' : 'clusters'}
          </p>
          {topCluster ? (
            <p className="text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">{topCluster.facility_name}</span> ({topCluster.ward_type}) ·{' '}
              <span className="italic">{topCluster.pathogen}</span> · {topCluster.mechanism} ({topCluster.patient_count} patients)
            </p>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">No &ge;2-patient 14-day nosocomial clusters detected in current scope.</p>
          )}
        </Card>

        <Card padding="md" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
              <FlaskConical className="h-3.5 w-3.5 text-[var(--accent-teal-text)]" aria-hidden="true" />
              Lab verification queue & SLA
            </span>
            <Link to="/lab-queue" className="text-xs text-[var(--accent-teal-text)] hover:underline">
              Open Lab Queue
            </Link>
          </div>
          <p className="font-display text-xl font-semibold tabular-nums">
            {pulse?.lab_queue_pending ?? 0} pending
            {(pulse?.lab_queue_breached ?? 0) > 0 && (
              <span className="ml-2 text-xs font-mono text-[var(--status-critical-text)]">
                ({pulse?.lab_queue_breached} SLA breached)
              </span>
            )}
          </p>
          <p className="text-xs text-[var(--text-secondary)] tabular-nums">
            Open CLSI/model discrepancies: <span className="font-mono font-medium">{pulse?.discrepancies_open ?? 0}</span> · Closed-loop verification feeds retraining.
          </p>
        </Card>

        <Card padding="md" className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">Diagnostic blind spots & KHIS/DHIS2</span>
            <Link to="/data-quality" className="text-xs text-[var(--accent-teal-text)] hover:underline">
              Readiness check
            </Link>
          </div>
          <p className="font-display text-xl font-semibold tabular-nums">
            {(readiness?.stockout ?? 0) + (readiness?.low_stock ?? 0)} stock alerts
          </p>
          {readiness?.blind_spot_counties && readiness.blind_spot_counties.length > 0 ? (
            <p className="text-xs text-[var(--status-warning-text)]">
              {readiness.blind_spot_counties.map((b) => `${b.county} (${b.status.replace('_', ' ')}${b.missing_agents.length ? `: ${b.missing_agents.join(', ')}` : ''})`).join(' · ')}
            </p>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              All monitored labs report AST disks & culture media operational · KHIS sync: {khisSync?.last_system || 'ready'}.
            </p>
          )}
        </Card>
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

            <Card padding="md" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold">WHO AWaRe Stewardship</h2>
                <Badge
                  tone={
                    (amuDdd?.access_pct ?? aware.accessPct ?? 0) >= (aware.targetAccessPct ?? 70)
                      ? 'success'
                      : 'warning'
                  }
                  label={`UNGA >= ${aware.targetAccessPct ?? 70}% Access`}
                />
              </div>

              {/* Clinical AMU DDD/1,000 */}
              {amuDdd && (
                <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">Hospital AMU Consumption (DDD/1k)</span>
                    <span className="font-mono tabular-nums font-semibold">{amuDdd.mean_ddd_per_1000.toFixed(1)} DDD/1k</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                    <div className="p-1.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                      <p className="text-[10px] text-[var(--text-muted)]">Access</p>
                      <p className="font-semibold text-[var(--status-success-text)]">{amuDdd.access_pct.toFixed(1)}%</p>
                    </div>
                    <div className="p-1.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                      <p className="text-[10px] text-[var(--text-muted)]">Watch</p>
                      <p className="font-semibold text-[var(--status-warning-text)]">{amuDdd.watch_pct.toFixed(1)}%</p>
                    </div>
                    <div className="p-1.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                      <p className="text-[10px] text-[var(--text-muted)]">Reserve</p>
                      <p className="font-semibold text-[var(--status-critical-text)]">{amuDdd.reserve_pct.toFixed(1)}%</p>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  {aware.metricBasis || 'Isolate AST exposure proxy'} (n={(aware.n ?? 0).toLocaleString()})
                </p>
                <div className="mt-2.5 space-y-2 text-xs">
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
                      <div className="h-2 rounded-sm bg-[var(--bg-tertiary)] overflow-hidden">
                        <div className={`h-full ${item.color}`} style={{ width: `${item.pct}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-primary)]">
                <span>UNGA 2024 target: &ge; 70% Access</span>
                <Link to="/amu" className="text-[var(--accent-teal-text)] hover:underline">
                  AMU &amp; Scorecard
                </Link>
              </div>
            </Card>
          </div>

          {/* Interactive County Map */}
          <Card padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-base font-semibold">Kenya County MDR Choropleth & Evolution</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Click any county marker or county selector below to open its full surveillance drawer.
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
