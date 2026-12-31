import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Bookmark,
  BookmarkPlus,
  ChevronDown,
  Download,
  FileJson,
  FileSpreadsheet,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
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
  LoadingSkeleton,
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

  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [showModelDetails, setShowModelDetails] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [viewsMenuOpen, setViewsMenuOpen] = useState(false);
  const [customViews, setCustomViews] = useState<SavedCohortView[]>(() => loadCustomSavedViews());
  const [showSaveViewInput, setShowSaveViewInput] = useState(false);
  const [newViewLabel, setNewViewLabel] = useState('');

  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const viewsMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
      if (viewsMenuRef.current && !viewsMenuRef.current.contains(event.target as Node)) {
        setViewsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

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
    setViewsMenuOpen(false);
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
    pushToast({ title: `Saved cohort view "${trimmed}"`, tone: 'success' });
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

  const resetFilters = () => {
    setSector('');
    setCounty(user?.county || '');
    setPathogen('');
    setSpecimenType('all');
    setOrigin('all');
    setDeduplicate(true);
  };

  const handleExportGlassCsv = () => {
    setExportMenuOpen(false);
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
    setExportMenuOpen(false);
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
    setExportMenuOpen(false);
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
  const blindSpotsCount = summary.lab_readiness_summary?.blind_spot_counties?.length ?? 0;
  const specimenBreakdown = summary.specimen_breakdown ?? [];
  const reportingCountiesCount = filteredCounties.filter((c) => c.isolates_n > 0).length;
  const secondaryActiveCount =
    (sector ? 1 : 0) +
    (specimenType !== 'all' ? 1 : 0) +
    (origin !== 'all' ? 1 : 0) +
    (!deduplicate ? 1 : 0);
  const hasAnyActiveFilter = Boolean(
    sector || (!user?.county && county) || pathogen || specimenType !== 'all' || origin !== 'all' || !deduplicate
  );

  const activeChips: Array<{ label: string; onClear?: () => void }> = [];
  if (!user?.county && county) activeChips.push({ label: `${county} County`, onClear: () => setCounty('') });
  if (pathogen) activeChips.push({ label: pathogen, onClear: () => setPathogen('') });
  if (sector) activeChips.push({ label: `${sector} sector`, onClear: () => setSector('') });
  if (specimenType !== 'all') activeChips.push({ label: specimenType, onClear: () => setSpecimenType('all') });
  if (origin !== 'all') activeChips.push({ label: `${origin}-onset`, onClear: () => setOrigin('all') });
  if (!deduplicate) activeChips.push({ label: 'M39 dedup off', onClear: () => setDeduplicate(true) });

  const tooltipStyle = {
    backgroundColor: palette.tooltipBg,
    borderColor: palette.tooltipBorder,
    color: palette.tooltipText,
    borderRadius: 12,
    fontSize: 12,
  };

  return (
    <div className="space-y-5">
      {/* Slim Header + Single Export Menu */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Surveillance Analytics
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Filter cohorts, inspect resistance forecasts, compare regions, and export WHO GLASS datasets.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowSaveViewInput((prev) => !prev)}
            leftIcon={<BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Save view
          </Button>

          <div ref={exportMenuRef} className="relative">
            <Button
              variant="primary"
              size="sm"
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              onClick={() => setExportMenuOpen((prev) => !prev)}
              leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              rightIcon={<ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Export
            </Button>

            {exportMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-56 rounded-[var(--radius-card)] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] py-1.5 shadow-lg z-40"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportGlassCsv}
                  className="w-full px-3.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--accent-teal-text)] shrink-0" aria-hidden="true" />
                  <span>WHO GLASS RIS CSV</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleExportCountyMatrixCsv(filteredCounties)}
                  className="w-full px-3.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                  <span>County Matrix CSV</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportJsonBundle}
                  className="w-full px-3.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] flex items-center gap-2.5 cursor-pointer"
                >
                  <FileJson className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                  <span>Analytics JSON bundle</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Save View Input */}
      {showSaveViewInput && (
        <form
          onSubmit={handleSaveCurrentView}
          className="flex flex-wrap items-center gap-2 px-4 py-3 rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-secondary)]"
        >
          <input
            type="text"
            value={newViewLabel}
            onChange={(e) => setNewViewLabel(e.target.value)}
            placeholder="Name this cohort view (e.g., Kisumu Blood ESBL)"
            aria-label="New saved cohort view name"
            className="min-h-[36px] flex-1 min-w-[220px] max-w-sm px-3 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          />
          <Button type="submit" variant="primary" size="sm">
            Save bookmark
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowSaveViewInput(false)}>
            Cancel
          </Button>
        </form>
      )}

      {/* Calm Single-Row Filter Bar + Progressive Disclosure */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <DateRangePicker value={dateRange} onChange={setDateRange} />

          {!user?.county && (
            <select
              aria-label="Filter by county"
              value={county}
              onChange={(e) => setCounty(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full whitespace-nowrap cursor-pointer"
            >
              <option value="">All counties</option>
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
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full whitespace-nowrap cursor-pointer"
          >
            <option value="">All pathogens</option>
            {pathogens.map((p) => (
              <option key={p.code} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowMoreFilters((prev) => !prev)}
            aria-expanded={showMoreFilters}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs rounded-full border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showMoreFilters || secondaryActiveCount > 0
                ? 'border-[var(--accent-teal)] bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] font-medium'
                : 'border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>More filters{secondaryActiveCount > 0 ? ` (${secondaryActiveCount})` : ''}</span>
          </button>

          <div ref={viewsMenuRef} className="relative ml-auto">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={viewsMenuOpen}
              onClick={() => setViewsMenuOpen((prev) => !prev)}
              className="min-h-[38px] px-3.5 py-1.5 text-xs rounded-full border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Saved views</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {viewsMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-64 rounded-[var(--radius-card)] border border-[var(--border-secondary)] bg-[var(--bg-secondary)] py-1.5 shadow-lg z-40"
              >
                <p className="px-3.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
                  Cohort presets
                </p>
                {savedViews.map((view) => (
                  <div
                    key={view.id}
                    className="flex items-center justify-between gap-1 px-2 hover:bg-[var(--bg-tertiary)]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => applySavedView(view)}
                      className="flex-1 px-1.5 py-2 text-left text-xs text-[var(--text-primary)] truncate cursor-pointer"
                    >
                      {view.label}
                    </button>
                    {!view.builtin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomView(view.id)}
                        aria-label={`Remove saved view ${view.label}`}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-critical-text)] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Secondary Filters */}
        {showMoreFilters && (
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>Sector</span>
              <select
                aria-label="Filter by sector"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className="min-h-[34px] px-2.5 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                <option value="">All sectors</option>
                <option value="Human">Human</option>
                <option value="Animal">Animal</option>
                <option value="Environment">Environment</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>Specimen</span>
              <select
                aria-label="Filter by specimen type"
                value={specimenType}
                onChange={(e) => setSpecimenType(e.target.value)}
                className="min-h-[34px] px-2.5 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                <option value="all">All specimens</option>
                <option value="Blood">Blood</option>
                <option value="Urine">Urine</option>
                <option value="Wound Swab">Wound Swab</option>
                <option value="Stool / Env / Milk">Stool / Env / Milk</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>Origin</span>
              <select
                aria-label="Filter by infection origin"
                value={origin}
                onChange={(e) => setOrigin(e.target.value as typeof origin)}
                className="min-h-[34px] px-2.5 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                <option value="all">All origins</option>
                <option value="hospital">Hospital-onset (&gt;2d)</option>
                <option value="community">Community-onset (&le;2d)</option>
              </select>
            </label>

            <label className="min-h-[34px] px-2.5 py-1 text-xs text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={deduplicate}
                onChange={(e) => setDeduplicate(e.target.checked)}
                className="accent-[var(--accent-teal)]"
              />
              <span>CLSI M39 deduplication</span>
            </label>
          </div>
        )}

        {/* Active Filter Summary Line */}
        {hasAnyActiveFilter && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
            <span className="text-[var(--text-muted)]">Active:</span>
            {activeChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={chip.onClear}
                className="inline-flex items-center gap-1 text-[var(--text-primary)] hover:text-[var(--accent-teal-text)] cursor-pointer"
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
              </button>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className="ml-1 text-[var(--accent-teal-text)] font-medium hover:underline cursor-pointer"
            >
              Reset all
            </button>
          </div>
        )}
      </div>

      {/* Flat 4-Metric Hairline Context Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-primary)] border-y border-[var(--border-primary)] bg-[var(--bg-secondary)]/60 rounded-[var(--radius-card)]">
        <div className="px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">Cohort MDR rate</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-xl font-semibold tabular-nums text-[var(--text-primary)]">
              {summary.mdr_ci.rate.toFixed(1)}%
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
              n={summary.mdr_ci.n.toLocaleString()}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
            95% CI [{summary.mdr_ci.low.toFixed(1)}–{summary.mdr_ci.high.toFixed(1)}%]
          </p>
        </div>

        <div className="px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">Period shift</p>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-display text-xl font-semibold tabular-nums text-[var(--text-primary)]">
              {deltaPp > 0 ? `+${deltaPp.toFixed(1)}` : deltaPp.toFixed(1)} pp
            </span>
            <DeltaPill deltaPp={deltaPp} contextLabel={windowParam} />
          </div>
          <p className="mt-0.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
            {dateRange.startDate} – {dateRange.endDate}
          </p>
        </div>

        <div className="px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">Cultures / 1k admissions</p>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums text-[var(--text-primary)]">
            {(summary.testing_intensity?.cultures_per_1000_admissions ?? 0).toFixed(1)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-[var(--text-secondary)]">
            {summary.m39_summary?.duplicates_removed
              ? `${summary.m39_summary.duplicates_removed} repeat isolates removed`
              : `Blood cultures ${(summary.testing_intensity?.blood_culture_rate_pct ?? 0).toFixed(1)}%`}
          </p>
        </div>

        <div className="px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">Reporting counties</p>
          <p className="mt-1 font-display text-xl font-semibold tabular-nums text-[var(--text-primary)]">
            {reportingCountiesCount}
          </p>
          <p
            className={`mt-0.5 text-[11px] tabular-nums ${
              blindSpotsCount > 0 ? 'text-[var(--status-warning-text)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            {blindSpotsCount > 0
              ? `${blindSpotsCount} diagnostic stock alert${blindSpotsCount === 1 ? '' : 's'}`
              : `Completeness ${summary.completeness_rate.toFixed(1)}%`}
          </p>
        </div>
      </div>

      {/* Focused 4-Tab Workbench Switcher */}
      <Tabs
        ariaLabel="Surveillance analytics views"
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as AnalyticsTabId)}
        items={[
          { id: 'overview', label: 'Forecast & Strata' },
          { id: 'matrix', label: 'County & Pathogen Matrix', count: filteredCounties.length },
          { id: 'drivers', label: 'Drivers & AWaRe' },
          { id: 'compare', label: 'Compare Cohorts' },
        ]}
      />

      {/* TAB 1: Forecast & Strata */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Dominant Full-Width MDR Trajectory + 3-Month EWS Forecast */}
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  MDR Trajectory &amp; 3-Month Forecast
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Observed monthly prevalence extended with seasonal and AWaRe-pressure projections.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {ewsQuery.data && (
                  <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                    Slope {ewsQuery.data.projected_slope_pp_per_month >= 0 ? '+' : ''}
                    {ewsQuery.data.projected_slope_pp_per_month.toFixed(2)} pp/mo ·{' '}
                    {ewsQuery.data.exceedance_counties.length} exceedance counties
                  </span>
                )}
                <Link
                  to="/map"
                  className="inline-flex items-center gap-1 font-medium text-[var(--accent-teal-text)] hover:underline whitespace-nowrap"
                >
                  <span>Explore map</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trendOverlaySeries}>
                  <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                  <YAxis domain={[15, 75]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine
                    y={summary.national_baseline_rate}
                    stroke={palette.mutedSlate}
                    strokeDasharray="3 3"
                    label={{
                      value: `Baseline ${summary.national_baseline_rate.toFixed(1)}%`,
                      fill: palette.tickText,
                      fontSize: 10,
                      position: 'insideTopRight',
                    }}
                  />
                  <ReferenceLine
                    y={44.0}
                    stroke={palette.criticalRed}
                    strokeDasharray="4 4"
                    label={{
                      value: 'EWS trigger 44.0%',
                      fill: palette.criticalRed,
                      fontSize: 10,
                      position: 'insideBottomRight',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="observed"
                    name="Observed MDR %"
                    stroke={palette.primaryTeal}
                    fill={palette.primaryTeal}
                    fillOpacity={0.14}
                    strokeWidth={2.5}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="forecast"
                    name="EWS Forecast %"
                    stroke={palette.warningAmber}
                    strokeWidth={2.5}
                    strokeDasharray="5 4"
                    dot={{ r: 3 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="band_high"
                    name="Upper bound"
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
              <div className="border-t border-[var(--border-primary)] pt-3">
                <button
                  type="button"
                  onClick={() => setShowModelDetails((prev) => !prev)}
                  aria-expanded={showModelDetails}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <span>Model details &amp; Ridge coefficients</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showModelDetails ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {showModelDetails && (
                  <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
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
              </div>
            )}
          </Card>

          {/* Clean 2-Column Hairline Strata Breakdown (No Nested Boxes) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card padding="lg" className="space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Resistance by Antibiotic Class
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  95% Wilson confidence intervals across tested denominators
                </p>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={classBars}>
                    <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="antibiotic_class" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 10 }} />
                    <YAxis domain={[0, 'auto']} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="rate" name="Resistance %" fill={palette.primaryTeal} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="divide-y divide-[var(--border-primary)] border-t border-[var(--border-primary)]">
                {classBars.map((row) => (
                  <div key={row.antibiotic_class} className="py-2.5 flex items-center justify-between text-xs">
                    <span className="text-[var(--text-primary)]">{row.antibiotic_class}</span>
                    <ConfidenceInterval rate={row.rate} low={row.low} high={row.high} n={row.n} />
                  </div>
                ))}
              </div>
            </Card>

            <Card padding="lg" className="space-y-5">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Specimen &amp; One Health Strata
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Click any row to filter the workbench cohort
                </p>
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)] mb-1">
                  By specimen type
                </p>
                <div className="divide-y divide-[var(--border-primary)] border-t border-[var(--border-primary)]">
                  {specimenBreakdown.map((sp) => {
                    const active = specimenType === sp.specimen;
                    return (
                      <div key={sp.specimen} className="py-2.5 flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => setSpecimenType(active ? 'all' : sp.specimen)}
                          className={`text-left cursor-pointer hover:underline ${
                            active ? 'font-semibold text-[var(--accent-teal-text)]' : 'font-medium text-[var(--text-primary)]'
                          }`}
                        >
                          {sp.specimen}
                        </button>
                        <ConfidenceInterval rate={sp.mdr_rate} low={sp.ci_low} high={sp.ci_high} n={sp.n} />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)] mb-1">
                  By One Health pillar
                </p>
                <div className="divide-y divide-[var(--border-primary)] border-t border-[var(--border-primary)]">
                  {summary.by_sector.map((sec) => {
                    const active = sector === sec.sector;
                    return (
                      <div key={sec.sector} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <button
                            type="button"
                            onClick={() => setSector(active ? '' : sec.sector)}
                            className={`text-left cursor-pointer hover:underline ${
                              active ? 'font-semibold text-[var(--accent-teal-text)]' : 'font-medium text-[var(--text-primary)]'
                            }`}
                          >
                            {sec.sector}
                          </button>
                          {sec.breakpoint_basis && (
                            <p className="text-[11px] text-[var(--text-muted)]">{sec.breakpoint_basis}</p>
                          )}
                        </div>
                        <ConfidenceInterval rate={sec.mdr_rate} low={sec.ci_low} high={sec.ci_high} n={sec.n} />
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          </div>

          <Card padding="lg" className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  OTC / Non-Prescription Antibiotic Exposure
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Self-reported exposure prior to culture to inform Pharmacy and Poisons Board (PPB) and county AMS briefs.
                </p>
              </div>
              <div className="text-right">
                <p className="font-display text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {summary.otc_exposure_summary?.otc_pct !== null && summary.otc_exposure_summary?.otc_pct !== undefined
                    ? `${summary.otc_exposure_summary.otc_pct.toFixed(1)}%`
                    : 'Not yet recorded'}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  {summary.otc_exposure_summary?.known_n
                    ? `${summary.otc_exposure_summary.otc_yes_n}/${summary.otc_exposure_summary.known_n} known (${summary.otc_exposure_summary.unknown_n} unknown)`
                    : `${summary.otc_exposure_summary?.unknown_n ?? 0} records marked unknown`}
                </p>
              </div>
            </div>

            {summary.otc_exposure_summary && summary.otc_exposure_summary.top_counties.length > 0 ? (
              <div className="divide-y divide-[var(--border-primary)] border-t border-[var(--border-primary)]">
                {summary.otc_exposure_summary.top_counties.map((row) => (
                  <div key={row.county} className="py-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">{row.county}</span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {row.otc_pct.toFixed(1)}% ({row.otc_n}/{row.known_n})
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="border-t border-[var(--border-primary)] pt-3 text-xs text-[var(--text-muted)]">
                No cases have recorded OTC exposure yet. Capture it optionally during case entry under Prior Antibiotic Exposure (90d).
              </p>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: County & Pathogen Matrix */}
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

      {/* TAB 3: Drivers & AWaRe */}
      {activeTab === 'drivers' && (
        <AnalyticsDriversSection
          summary={summary}
          county={county}
          sector={sector}
          pathogen={pathogen}
          windowParam={windowParam}
        />
      )}

      {/* TAB 4: Compare Cohorts */}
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
