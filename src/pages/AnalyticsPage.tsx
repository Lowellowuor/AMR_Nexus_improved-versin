import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookmarkPlus, Download, FileJson, Trash2 } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  AnalyticsDriversSection,
  AnalyticsHeadToHeadSection,
} from '@/src/components/analytics/AnalyticsDriversAndCompareTab';
import { AnalyticsMatrixTab } from '@/src/components/analytics/AnalyticsMatrixTab';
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
  Tabs,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type { CountyMetric, DashboardSummaryResponse, PathogenProfile } from '@/src/types/amr';

type AnalyticsTabId = 'overview' | 'matrix' | 'drivers' | 'compare';

interface SavedCohortView {
  id: string;
  label: string;
  sector: string;
  county: string;
  pathogen: string;
  specimenType: string;
  origin: 'all' | 'hospital' | 'community';
  deduplicate: boolean;
  builtin?: boolean;
}

interface EwsForecastResponse {
  county_scope: string;
  pathogen_scope: string;
  forecast_model?: string;
  ml_drivers?: Array<{ factor: string; coefficient: number }>;
  series: Array<{
    month: string;
    observed: number | null;
    forecast: number | null;
    band_low: number | null;
    band_high: number | null;
    n: number;
  }>;
  projected_slope_pp_per_month: number;
  exceedance_counties: CountyMetric[];
  forecast_label?: string;
}

const SAVED_VIEWS_STORAGE_KEY = 'amr_analytics_saved_views_v1';

const DEFAULT_SAVED_VIEWS: SavedCohortView[] = [
  {
    id: 'builtin-human-kpn',
    label: 'Human K. pneumoniae',
    sector: 'Human',
    county: '',
    pathogen: 'Klebsiella pneumoniae',
    specimenType: 'all',
    origin: 'all',
    deduplicate: true,
    builtin: true,
  },
  {
    id: 'builtin-hosp-blood',
    label: 'Hospital Bloodstream',
    sector: 'Human',
    county: '',
    pathogen: '',
    specimenType: 'Blood',
    origin: 'hospital',
    deduplicate: true,
    builtin: true,
  },
  {
    id: 'builtin-comm-uti',
    label: 'Community Urinary',
    sector: 'Human',
    county: '',
    pathogen: '',
    specimenType: 'Urine',
    origin: 'community',
    deduplicate: true,
    builtin: true,
  },
];

function loadCustomSavedViews(): SavedCohortView[] {
  try {
    const raw = window.localStorage.getItem(SAVED_VIEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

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

  const [activeTab, setActiveTab] = useState<AnalyticsTabId>('overview');
  const [dateRange, setDateRange] = useState<DateRangeValue>({
    startDate: '2026-06-01',
    endDate: '2026-11-29',
  });
  const [sector, setSector] = useState('');
  const [county, setCounty] = useState(user?.county || '');
  const [pathogen, setPathogen] = useState('');
  const [specimenType, setSpecimenType] = useState('all');
  const [origin, setOrigin] = useState<'all' | 'hospital' | 'community'>('all');
  const [deduplicate, setDeduplicate] = useState(true);
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const [customViews, setCustomViews] = useState<SavedCohortView[]>(() => loadCustomSavedViews());
  const [showSaveViewInput, setShowSaveViewInput] = useState(false);
  const [newViewLabel, setNewViewLabel] = useState('');

  const windowParam = inferWindowFromDates(dateRange);
  const savedViews = useMemo(() => [...DEFAULT_SAVED_VIEWS, ...customViews], [customViews]);

  const summaryQuery = useQuery({
    queryKey: [
      'analytics',
      'dashboard_summary',
      windowParam,
      sector,
      county,
      pathogen,
      specimenType,
      origin,
      deduplicate,
    ] as const,
    queryFn: () =>
      apiClient.get<DashboardSummaryResponse>(API_ENDPOINTS.analytics.dashboardSummary, {
        params: {
          window: windowParam,
          ...(sector ? { sector } : {}),
          ...(county ? { county } : {}),
          ...(pathogen ? { pathogen } : {}),
          ...(specimenType !== 'all' ? { specimen_type: specimenType } : {}),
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

  const ewsQuery = useQuery({
    queryKey: ['analytics', 'ews_forecast', county, pathogen] as const,
    queryFn: () =>
      apiClient.get<EwsForecastResponse>(API_ENDPOINTS.analytics.ewsForecast, {
        params: {
          ...(county ? { county } : {}),
          ...(pathogen ? { pathogen } : {}),
        },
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

  const trendOverlaySeries = useMemo(() => {
    const observedMap = new Map((summary?.mdr_trend ?? []).map((pt) => [pt.month, pt]));
    const ewsSeries = ewsQuery.data?.series ?? [];
    if (ewsSeries.length > 0 && !sector && origin === 'all' && specimenType === 'all') {
      return ewsSeries.map((pt) => {
        const obs = observedMap.get(pt.month);
        return {
          month: pt.month,
          observed: obs ? obs.mdr_rate : pt.observed,
          ci_low: obs?.ci_low ?? null,
          ci_high: obs?.ci_high ?? null,
          forecast: pt.forecast,
          band_low: pt.band_low,
          band_high: pt.band_high,
          n: obs?.n ?? pt.n,
        };
      });
    }
    const baseTrend = (summary?.mdr_trend ?? []).map((pt) => ({
      month: pt.month,
      observed: pt.mdr_rate as number | null,
      ci_low: pt.ci_low as number | null,
      ci_high: pt.ci_high as number | null,
      forecast: null as number | null,
      band_low: null as number | null,
      band_high: null as number | null,
      n: pt.n,
    }));
    const forecastOnly = ewsSeries.filter((pt) => pt.observed === null && pt.forecast !== null);
    return [...baseTrend, ...forecastOnly.map((pt) => ({ ...pt, ci_low: null, ci_high: null }))];
  }, [ewsQuery.data?.series, origin, sector, specimenType, summary?.mdr_trend]);

  const applySavedView = (view: SavedCohortView) => {
    setSector(view.sector);
    if (!user?.county) setCounty(view.county);
    setPathogen(view.pathogen);
    setSpecimenType(view.specimenType);
    setOrigin(view.origin);
    setDeduplicate(view.deduplicate);
    pushToast({ title: `Applied view: ${view.label}`, tone: 'info' });
  };

  const handleSaveCurrentView = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newViewLabel.trim();
    if (!trimmed) return;
    const item: SavedCohortView = {
      id: `custom-${Date.now()}`,
      label: trimmed,
      sector,
      county: user?.county || county,
      pathogen,
      specimenType,
      origin,
      deduplicate,
    };
    const next = [...customViews, item];
    setCustomViews(next);
    try {
      window.localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    setNewViewLabel('');
    setShowSaveViewInput(false);
    pushToast({ title: `Saved cohort bookmark "${trimmed}"`, tone: 'success' });
  };

  const handleDeleteCustomView = (id: string) => {
    const next = customViews.filter((v) => v.id !== id);
    setCustomViews(next);
    try {
      window.localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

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

  const handleExportCountyMatrixCsv = (rows: CountyMetric[]) => {
    const headers = [
      'county',
      'isolates_n',
      'mdr_count',
      'mdr_rate_pct',
      'ci_low_pct',
      'ci_high_pct',
      'eb_shrunk_rate_pct',
      'exceedance_prob',
      'fdr_q_value',
      'hotspot_class',
      'cultures_per_1000_admissions',
      'completeness_rate_pct',
      'readiness_status',
    ];
    const lines = [
      headers.join(','),
      ...rows.map((c) =>
        [
          `"${c.county}"`,
          c.isolates_n,
          c.mdr_count,
          c.mdr_rate,
          c.ci_low,
          c.ci_high,
          c.eb_shrunk_rate ?? c.mdr_rate,
          c.exceedance_prob ?? '',
          c.fdr_q_value ?? '',
          c.hotspot_class,
          c.cultures_per_1000_admissions ?? '',
          c.completeness_rate,
          c.readiness_status ?? 'operational',
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `amr-nexus-county-matrix-${dateRange.endDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ title: `Exported County Matrix CSV (${rows.length} counties)`, tone: 'success' });
  };

  const handleExportJsonBundle = () => {
    const bundle = {
      exported_at: new Date().toISOString(),
      period: dateRange,
      filters: summary?.active_filters,
      summary,
      ews_forecast: ewsQuery.data ?? null,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `amr-nexus-analytics-bundle-${dateRange.endDate}.json`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Exported stratified surveillance JSON bundle', tone: 'success' });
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
  const criticalPhenotypeCount = (summary.priority_phenotypes ?? []).filter(
    (p) => (p.tier ?? p.who_tier) === 'Critical'
  ).length;
  const blindSpotsCount = summary.lab_readiness_summary?.blind_spot_counties?.length ?? 0;
  const specimenBreakdown = summary.specimen_breakdown ?? [];
  const activeFilterSummary = [
    county || 'National',
    sector || 'All Sectors',
    pathogen || 'All Pathogens',
    specimenType === 'all' ? 'All Specimens' : specimenType,
    origin === 'all' ? 'All Origins' : `${origin}-onset`,
    deduplicate ? 'M39 Dedup On' : 'M39 Dedup Off',
  ];

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Epidemiological Analytics Workbench</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Surveillance Analytics
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Multi-stratified denominators, Multivariate Ridge EWS forecast overlay, county league statistics, and stewardship drivers.
          </p>
          <p className="mt-1.5 text-xs text-[var(--text-muted)] tabular-nums">
            Scope: {activeFilterSummary.join(' · ')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowSaveViewInput((prev) => !prev)}
            leftIcon={<BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Save Cohort View
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportJsonBundle}
            leftIcon={<FileJson className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Export JSON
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

      {/* Saved Cohort Bookmarks Strip */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[var(--text-muted)]">Saved views:</span>
          {savedViews.map((view) => (
            <div key={view.id} className="inline-flex items-center">
              <button
                type="button"
                onClick={() => applySavedView(view)}
                className="px-2.5 py-1 text-xs rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {view.label}
              </button>
              {!view.builtin && (
                <button
                  type="button"
                  onClick={() => handleDeleteCustomView(view.id)}
                  aria-label={`Remove saved view ${view.label}`}
                  className="ml-1 p-1 text-[var(--text-muted)] hover:text-[var(--status-critical-text)] cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>

        {showSaveViewInput && (
          <form onSubmit={handleSaveCurrentView} className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="text"
              value={newViewLabel}
              onChange={(e) => setNewViewLabel(e.target.value)}
              placeholder="Bookmark name (e.g., Kisumu Blood ESBL)"
              aria-label="New saved cohort view name"
              className="min-h-[34px] w-64 px-3 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
            <Button type="submit" variant="primary" size="sm">
              Save Bookmark
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowSaveViewInput(false)}>
              Cancel
            </Button>
          </form>
        )}
      </div>

      {/* Cohort Filter Bar */}
      <FilterBar
        hasActiveFilters={Boolean(
          sector || (!user?.county && county) || pathogen || specimenType !== 'all' || origin !== 'all' || !deduplicate
        )}
        onReset={() => {
          setSector('');
          setCounty(user?.county || '');
          setPathogen('');
          setSpecimenType('all');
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
          aria-label="Filter by specimen type"
          value={specimenType}
          onChange={(e) => setSpecimenType(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="all">All Specimens</option>
          <option value="Blood">Blood</option>
          <option value="Urine">Urine</option>
          <option value="Wound Swab">Wound Swab</option>
          <option value="Stool / Env / Milk">Stool / Env / Milk</option>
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

      {/* 5-KPI Executive Telemetry Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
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
          <p className="mt-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
            {dateRange.startDate} to {dateRange.endDate}
          </p>
        </Card>
        <StatCard
          label="Surveillance intensity"
          value={`${(summary.testing_intensity?.cultures_per_1000_admissions ?? 0).toFixed(1)} / 1k`}
          subtitle={
            summary.m39_summary?.duplicates_removed
              ? `${summary.m39_summary.duplicates_removed} repeat isolates removed`
              : `Blood cultures ${(summary.testing_intensity?.blood_culture_rate_pct ?? 0).toFixed(1)}%`
          }
        />
        <StatCard
          label="Critical BPPL &amp; IPC"
          value={`${criticalPhenotypeCount} · ${summary.operational_pulse?.active_clusters ?? 0}`}
          subtitle={`${criticalPhenotypeCount} Critical WHO BPPL · ${summary.operational_pulse?.active_clusters ?? 0} ward clusters`}
        />
        <StatCard
          label="Reporting &amp; readiness"
          value={`${filteredCounties.filter((c) => c.isolates_n > 0).length} counties`}
          subtitle={
            blindSpotsCount > 0
              ? `${blindSpotsCount} diagnostic stock alert${blindSpotsCount === 1 ? '' : 's'}`
              : `Completeness ${summary.completeness_rate.toFixed(1)}%`
          }
        />
      </div>

      {/* Workbench View Switcher */}
      <Tabs
        ariaLabel="Surveillance analytics views"
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as AnalyticsTabId)}
        items={[
          { id: 'overview', label: 'Overview & EWS Forecast' },
          { id: 'matrix', label: 'County League & Heatmap', count: filteredCounties.length },
          { id: 'drivers', label: 'BPPL, AWaRe & Risk Drivers' },
          { id: 'compare', label: 'Cohort Comparator & Funnel' },
        ]}
      />

      {/* TAB 1: Overview & EWS Forecast */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* MDR Trajectory + 3-Month Ridge EWS Overlay */}
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold">
                  MDR Temporal Trajectory &amp; 3-Month Multivariate Ridge EWS Forecast
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Observed monthly cohort MDR % (95% Wilson CI) seamlessly extended with Ridge regression seasonal and AWaRe-pressure projections.
                </p>
              </div>
              {ewsQuery.data && (
                <div className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                  Projected slope: {ewsQuery.data.projected_slope_pp_per_month >= 0 ? '+' : ''}
                  {ewsQuery.data.projected_slope_pp_per_month.toFixed(2)} pp/mo ·{' '}
                  {ewsQuery.data.exceedance_counties.length} EWS exceedance counties
                </div>
              )}
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trendOverlaySeries}>
                  <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                  <YAxis domain={[15, 75]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: palette.tooltipBg,
                      borderColor: palette.tooltipBorder,
                      color: palette.tooltipText,
                      fontSize: 12,
                    }}
                  />
                  <Legend />
                  <ReferenceLine
                    y={40.7}
                    stroke={palette.mutedSlate}
                    strokeDasharray="3 3"
                    label={{ value: 'National 40.7%', fill: palette.tickText, fontSize: 10 }}
                  />
                  <ReferenceLine
                    y={44.0}
                    stroke={palette.criticalRed}
                    strokeDasharray="4 4"
                    label={{ value: 'EWS Threshold 44.0%', fill: palette.criticalRed, fontSize: 10 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="observed"
                    name="Observed MDR %"
                    stroke={palette.primaryTeal}
                    fill={palette.primaryTeal}
                    fillOpacity={0.16}
                    strokeWidth={2.5}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="forecast"
                    name="Ridge EWS Forecast %"
                    stroke={palette.warningAmber}
                    strokeWidth={2.5}
                    strokeDasharray="5 4"
                    dot={{ r: 3 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="band_high"
                    name="Forecast Upper Bound"
                    stroke={palette.warningAmber}
                    strokeWidth={1}
                    strokeDasharray="2 3"
                    dot={false}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {ewsQuery.data?.ml_drivers && ewsQuery.data.ml_drivers.length > 0 && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-[var(--border-primary)] text-xs">
                {ewsQuery.data.ml_drivers.map((drv) => (
                  <div key={drv.factor} className="space-y-0.5">
                    <p className="text-[var(--text-muted)]">{drv.factor}</p>
                    <p className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                      {drv.coefficient >= 0 ? `+${drv.coefficient.toFixed(3)}` : drv.coefficient.toFixed(3)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Class Resistance + Specimen & Sector Stratification */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card padding="md">
              <h2 className="font-display text-sm font-semibold mb-1">Resistance by Antibiotic Class</h2>
              <p className="text-xs text-[var(--text-muted)] mb-4">
                95% Wilson confidence intervals across tested denominators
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

            <Card padding="md" className="space-y-4">
              <div>
                <h2 className="font-display text-sm font-semibold mb-1">Specimen &amp; One Health Stratification</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Clinical specimen burden and cross-sectoral MDR prevalence with 95% Wilson CIs
                </p>
              </div>

              <div>
                <p className="text-xs font-medium text-[var(--text-secondary)] mb-2">By Specimen Type</p>
                <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                  {specimenBreakdown.map((sp) => (
                    <div key={sp.specimen} className="px-3 py-2 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => setSpecimenType(specimenType === sp.specimen ? 'all' : sp.specimen)}
                        className="font-medium text-left hover:underline cursor-pointer"
                      >
                        {sp.specimen}
                      </button>
                      <ConfidenceInterval rate={sp.mdr_rate} low={sp.ci_low} high={sp.ci_high} n={sp.n} />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[var(--text-secondary)] mb-2">By One Health Pillar</p>
                <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                  {summary.by_sector.map((sec) => (
                    <div key={sec.sector} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <button
                          type="button"
                          onClick={() => setSector(sector === sec.sector ? '' : sec.sector)}
                          className="font-medium hover:underline cursor-pointer"
                        >
                          {sec.sector}
                        </button>
                        {sec.breakpoint_basis && (
                          <p className="text-[11px] text-[var(--text-muted)]">{sec.breakpoint_basis}</p>
                        )}
                      </div>
                      <ConfidenceInterval rate={sec.mdr_rate} low={sec.ci_low} high={sec.ci_high} n={sec.n} />
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          {/* Geographic Resistance Map */}
          <Card padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-sm font-semibold">Geographic Resistance Distribution</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Click any county marker or selector to inspect sub-counties, pathogen mix, and recent isolates.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                National baseline: {summary.national_baseline_rate.toFixed(1)}%
              </span>
            </div>
            <KenyaSurveillanceMap
              counties={filteredCounties}
              selectedCounty={drawerCounty?.county}
              onSelectCounty={setDrawerCounty}
              heightClass="h-[340px]"
            />
          </Card>
        </div>
      )}

      {/* TAB 2: County League & Pathogen Heatmap */}
      {activeTab === 'matrix' && (
        <AnalyticsMatrixTab
          counties={filteredCounties}
          pathogens={pathogens}
          activePathogen={pathogen}
          onSelectPathogen={(name) => setPathogen(name)}
          onScopeCounty={(cName) => {
            setCounty(cName);
            pushToast({ title: `Scoped analytics to ${cName} County`, tone: 'info' });
          }}
          onInspectCounty={setDrawerCounty}
          canScopeCounty={!user?.county}
          onExportCountyMatrixCsv={handleExportCountyMatrixCsv}
        />
      )}

      {/* TAB 3: WHO BPPL, AWaRe & Risk Drivers */}
      {activeTab === 'drivers' && (
        <AnalyticsDriversSection
          summary={summary}
          county={county}
          sector={sector}
          pathogen={pathogen}
          windowParam={windowParam}
        />
      )}

      {/* TAB 4: Cohort Comparator & Funnel */}
      {activeTab === 'compare' && (
        <AnalyticsHeadToHeadSection
          counties={filteredCounties}
          defaultScopeA={county || filteredCounties[0]?.county || 'Nairobi'}
          sector={sector}
          origin={origin}
          deduplicate={deduplicate}
          lockedCounty={user?.county || undefined}
        />
      )}

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
