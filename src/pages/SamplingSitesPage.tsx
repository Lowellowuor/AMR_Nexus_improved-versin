import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CloudOff, Download, Plus, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { RegionDetailDrawer } from '@/src/components/geo/RegionDetailDrawer';
import { KenyaSurveillanceMap } from '@/src/components/map/KenyaSurveillanceMap';
import { SamplingSiteDrawer } from '@/src/components/sites/SamplingSiteDrawer';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Button,
  Card,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorState,
  FilterBar,
  Modal,
  Skeleton,
  StatCard,
  Tabs,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { getQueuedIsolates, removeQueuedIsolate } from '@/src/lib/offlineQueue';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { CountyMetric, SamplingSite, SamplingSitesResponse, SectorType } from '@/src/types/amr';

type HealthFilter = 'all' | 'operational' | 'stock_issue' | 'silent' | 'inactive';
type SitesTabId = 'map_registry' | 'coverage_gaps' | 'readiness_triage';

const SITE_TYPES: SamplingSite['site_type'][] = [
  'Referral Hospital',
  'County Lab',
  'Livestock Abattoir',
  'Dairy Cooperative',
  'Wastewater Sentinel',
];

export function SamplingSitesPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const canManageSites = Boolean(user && (user.role === 'admin' || user.role === 'analyst'));

  const [activeTab, setActiveTab] = useState<SitesTabId>('map_registry');
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [siteType, setSiteType] = useState('');
  const [countyFilter, setCountyFilter] = useState(user?.county || '');
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('all');

  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);
  const [selectedSite, setSelectedSite] = useState<SamplingSite | null>(null);
  const [offlineCount, setOfflineCount] = useState(0);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);

  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCounty, setNewCounty] = useState(user?.county || 'Nairobi');
  const [newSector, setNewSector] = useState<SectorType>('Human');
  const [newSiteType, setNewSiteType] = useState<SamplingSite['site_type']>('County Lab');
  const [newLat, setNewLat] = useState('');
  const [newLon, setNewLon] = useState('');

  useEffect(() => {
    let active = true;
    const refreshQueueCount = () => {
      void getQueuedIsolates()
        .then((items) => {
          if (active) setOfflineCount(items.length);
        })
        .catch(() => {
          if (active) setOfflineCount(0);
        });
    };
    refreshQueueCount();
    window.addEventListener('amr-offline-queue-updated', refreshQueueCount);
    return () => {
      active = false;
      window.removeEventListener('amr-offline-queue-updated', refreshQueueCount);
    };
  }, []);

  const sitesQuery = useQuery({
    queryKey: ['analytics', 'sampling_sites'] as const,
    queryFn: () => apiClient.get<SamplingSitesResponse>(API_ENDPOINTS.analytics.samplingSites),
    staleTime: STALE_TIMES.analytics,
  });

  const countiesQuery = useQuery({
    queryKey: ['analytics', 'county_mdr'] as const,
    queryFn: () => apiClient.get<{ items: CountyMetric[] }>(API_ENDPOINTS.analytics.countyMdr),
    staleTime: STALE_TIMES.analytics,
  });

  const registerSiteMutation = useMutation({
    mutationFn: () =>
      apiClient.post<SamplingSite>(API_ENDPOINTS.analytics.samplingSites, {
        name: newName.trim(),
        county: newCounty,
        sector: newSector,
        site_type: newSiteType,
        ...(newLat.trim() ? { latitude: Number(newLat) } : {}),
        ...(newLon.trim() ? { longitude: Number(newLon) } : {}),
        active: true,
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'sampling_sites'] });
      setRegisterModalOpen(false);
      setNewName('');
      setNewLat('');
      setNewLon('');
      pushToast({ title: `Registered sentinel site "${created.name}"`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Failed to register sentinel site',
        tone: 'error',
      });
    },
  });

  const sites = useMemo(() => sitesQuery.data?.items ?? [], [sitesQuery.data?.items]);
  const summary = sitesQuery.data?.summary;
  const counties = useMemo(() => countiesQuery.data?.items ?? [], [countiesQuery.data?.items]);

  const filteredSites = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sites.filter((site) => {
      if (sector && site.sector !== sector) return false;
      if (siteType && site.site_type !== siteType) return false;
      if (countyFilter && site.county !== countyFilter) return false;
      if (healthFilter === 'operational' && (!site.active || site.readiness_status !== 'operational' || (site.stale_days ?? 0) >= 30)) {
        return false;
      }
      if (healthFilter === 'stock_issue' && site.readiness_status !== 'stockout' && site.readiness_status !== 'low_stock' && site.culture_media_ok !== false) {
        return false;
      }
      if (healthFilter === 'silent' && (site.stale_days ?? 0) < 30) {
        return false;
      }
      if (healthFilter === 'inactive' && site.active) {
        return false;
      }
      if (!q) return true;
      return (
        site.name.toLowerCase().includes(q) ||
        site.county.toLowerCase().includes(q) ||
        site.site_type.toLowerCase().includes(q) ||
        (site.missing_agents ?? []).some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [countyFilter, healthFilter, search, sector, siteType, sites]);

  const triageSites = useMemo(
    () =>
      filteredSites.filter(
        (s) =>
          !s.active ||
          (s.stale_days ?? 0) >= 30 ||
          s.readiness_status === 'stockout' ||
          s.readiness_status === 'low_stock' ||
          s.culture_media_ok === false
      ),
    [filteredSites]
  );

  const sectorChartData = useMemo(() => {
    return (['Human', 'Animal', 'Environment'] as const).map((sec) => {
      const sub = sites.filter((s) => s.sector === sec);
      return {
        sector: sec,
        sites: sub.length,
        isolates_90d: sub.reduce((acc, s) => acc + (s.isolates_90d ?? 0), 0),
        stock_issues: sub.filter((s) => s.readiness_status === 'stockout' || s.readiness_status === 'low_stock').length,
      };
    });
  }, [sites]);

  const handleSyncOfflineQueue = async () => {
    if (isSyncingOffline) return;
    setIsSyncingOffline(true);
    try {
      const queued = await getQueuedIsolates();
      let synced = 0;
      for (const item of queued) {
        try {
          await apiClient.post(API_ENDPOINTS.predictions.create, item.payload);
          await removeQueuedIsolate(item.local_id);
          synced += 1;
        } catch {
          // Leave failed items in IndexedDB for retry
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'sampling_sites'] });
      void queryClient.invalidateQueries({ queryKey: ['predictions'] });
      pushToast({
        title: synced > 0 ? `Synchronized ${synced} offline isolate(s)` : 'Offline sync finished with pending items remaining',
        tone: synced > 0 ? 'success' : 'warning',
      });
    } finally {
      setIsSyncingOffline(false);
    }
  };

  const handleExportRegistryCsv = () => {
    const headers = [
      'id',
      'name',
      'site_type',
      'county',
      'sector',
      'latitude',
      'longitude',
      'active',
      'reporting_tier',
      'isolates_90d',
      'live_isolates_count',
      'mdr_rate_pct',
      'stale_days',
      'readiness_status',
      'culture_media_ok',
      'missing_agents',
      'eqa_status',
    ];
    const lines = [
      headers.join(','),
      ...filteredSites.map((s) =>
        [
          s.id,
          `"${s.name}"`,
          `"${s.site_type}"`,
          `"${s.county}"`,
          s.sector,
          s.latitude,
          s.longitude,
          s.active,
          s.reporting_tier ?? (s.active ? 'Reporting' : 'Inactive'),
          s.isolates_90d,
          s.live_isolates_count ?? 0,
          s.mdr_rate_pct ?? 0,
          s.stale_days ?? 0,
          s.readiness_status ?? 'operational',
          s.culture_media_ok ?? true,
          `"${(s.missing_agents ?? []).join('; ')}"`,
          `"${s.eqa_status ?? ''}"`,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `amr-nexus-sampling-sites-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast({ title: `Exported ${filteredSites.length} sentinel sites to CSV`, tone: 'success' });
  };

  const openCountyDrawerByName = (countyName: string) => {
    const match = counties.find((c) => c.county === countyName);
    if (match) setDrawerCounty(match);
  };

  const columns: DataTableColumn<SamplingSite>[] = [
    {
      key: 'name',
      header: 'Sentinel Site',
      sortable: true,
      sortValue: (s) => s.name,
      render: (s) => (
        <div className="text-xs">
          <button
            type="button"
            onClick={() => setSelectedSite(s)}
            className="font-medium text-left text-[var(--text-primary)] hover:text-[var(--accent-teal-text)] hover:underline cursor-pointer"
          >
            {s.name}
          </button>
          <p className="text-[11px] text-[var(--text-muted)]">
            {s.site_type} · {s.county} · {s.sector}
            {s.coords_masked ? ' · ~5.5 km grid' : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'isolates_90d',
      header: 'Volume (90d)',
      align: 'right',
      sortable: true,
      sortValue: (s) => s.isolates_90d,
      render: (s) => (
        <div className="text-right font-mono tabular-nums text-xs">
          <span>n={s.isolates_90d.toLocaleString()}</span>
          {(s.live_isolates_count ?? 0) > 0 && (
            <span className="block text-[10px] text-[var(--text-muted)]">
              {(s.mdr_rate_pct ?? 0).toFixed(1)}% MDR
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'stale_days',
      header: 'Cadence',
      align: 'right',
      sortable: true,
      sortValue: (s) => s.stale_days ?? 0,
      render: (s) => (
        <div className="text-right font-mono tabular-nums text-xs">
          <span className={(s.stale_days ?? 0) >= 30 ? 'font-medium text-[var(--status-warning-text)]' : ''}>
            {s.stale_days ?? 0}d ago
          </span>
          <span className="block text-[10px] text-[var(--text-muted)]">
            {s.reporting_tier ?? (s.active ? 'Reporting' : 'Inactive')}
          </span>
        </div>
      ),
    },
    {
      key: 'readiness_status',
      header: 'Reagent & Media',
      render: (s) => (
        <div className="space-y-0.5 text-xs">
          <span
            className={
              s.readiness_status === 'stockout'
                ? 'font-medium text-[var(--status-critical-text)]'
                : s.readiness_status === 'low_stock'
                  ? 'font-medium text-[var(--status-warning-text)]'
                  : 'font-medium text-[var(--status-success-text)]'
            }
          >
            {s.readiness_status === 'stockout'
              ? 'Stockout'
              : s.readiness_status === 'low_stock'
                ? 'Low Stock'
                : 'Operational'}
          </span>
          {s.culture_media_ok === false && (
            <span className="text-[11px] text-[var(--status-critical-text)]"> · Media out</span>
          )}
          {s.missing_agents && s.missing_agents.length > 0 && (
            <p className="text-[11px] text-[var(--text-muted)] truncate max-w-[180px]" title={s.missing_agents.join(', ')}>
              Out: {s.missing_agents.join(', ')}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'eqa_status',
      header: 'EQA & Clusters',
      render: (s) => (
        <div className="text-xs text-[var(--text-secondary)]">
          <span className={s.active ? 'text-[var(--text-primary)]' : 'text-[var(--status-warning-text)]'}>
            {s.active ? 'Active' : 'Inactive'}
          </span>
          {s.eqa_status && <span> · {s.eqa_status}</span>}
          {(s.active_ipc_clusters ?? 0) > 0 && (
            <span className="block text-[11px] font-medium text-[var(--status-critical-text)]">
              {s.active_ipc_clusters} active IPC cluster(s)
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      align: 'right',
      render: (s) => (
        <button
          type="button"
          onClick={() => setSelectedSite(s)}
          className="text-xs font-medium text-[var(--accent-teal-text)] hover:underline cursor-pointer whitespace-nowrap"
        >
          Inspect / Edit
        </button>
      ),
    },
  ];

  if (sitesQuery.isLoading || countiesQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (sitesQuery.isError || countiesQuery.isError) {
    const err = sitesQuery.error ?? countiesQuery.error;
    return (
      <ErrorState
        message={isApiError(err) ? err.message : 'Failed to load sampling sites.'}
        requestId={isApiError(err) ? err.requestId : undefined}
        onRetry={() => {
          void sitesQuery.refetch();
          void countiesQuery.refetch();
        }}
      />
    );
  }

  const activeCount = summary?.active_sites ?? sites.filter((s) => s.active).length;
  const totalCount = summary?.total_sites ?? sites.length;
  const silentCount = summary?.silent_sites ?? sites.filter((s) => s.active && (s.stale_days ?? 0) >= 30).length;
  const stockIssuesCount =
    (summary?.stockout_sites ?? sites.filter((s) => s.readiness_status === 'stockout').length) +
    (summary?.low_stock_sites ?? sites.filter((s) => s.readiness_status === 'low_stock').length);
  const countiesCovered = summary?.counties_covered ?? new Set(sites.map((s) => s.county)).size;
  const coverageGaps = summary?.coverage_gaps ?? [];

  return (
    <div className="space-y-6">
      {/* Header & Operations Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">One Health Sentinel Network</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Sampling Sites &amp; Readiness</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Human hospitals, veterinary laboratories, livestock abattoirs, and environmental sentinel stations with reagent triage and county gap auditing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-xs">
            <CloudOff className="h-3.5 w-3.5 text-[var(--accent-teal-text)]" aria-hidden="true" />
            <span className="text-[var(--text-secondary)]">Offline Queue:</span>
            <span className="font-mono font-semibold tabular-nums">{offlineCount}</span>
            {offlineCount > 0 && (
              <button
                type="button"
                onClick={() => void handleSyncOfflineQueue()}
                disabled={isSyncingOffline}
                className="ml-1 inline-flex items-center gap-1 font-medium text-[var(--accent-teal-text)] hover:underline cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${isSyncingOffline ? 'animate-spin' : ''}`} aria-hidden="true" />
                Sync
              </button>
            )}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportRegistryCsv}
            leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Export Registry CSV
          </Button>

          {canManageSites && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setRegisterModalOpen(true)}
              leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Register Sentinel Site
            </Button>
          )}
        </div>
      </div>

      {/* 5-KPI Sentinel Network Health Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          label="Active sentinel sites"
          value={`${activeCount} / ${totalCount}`}
          subtitle={`${totalCount ? Math.round(((summary?.eqa_passed_sites ?? activeCount) / totalCount) * 100) : 0}% EQA passed`}
        />
        <StatCard
          label="Silent sites (>=30d)"
          value={silentCount}
          subtitle={silentCount > 0 ? 'Requires focal-person ping' : 'All active sites reporting'}
        />
        <StatCard
          label="Reagent &amp; media alerts"
          value={stockIssuesCount}
          subtitle={`${summary?.stockout_sites ?? 0} stockout · ${summary?.low_stock_sites ?? 0} low stock`}
        />
        <StatCard
          label="County spatial reach"
          value={`${countiesCovered} / 47`}
          subtitle={`H: ${summary?.sector_counts?.Human ?? 0} · A: ${summary?.sector_counts?.Animal ?? 0} · E: ${summary?.sector_counts?.Environment ?? 0}`}
        />
        <StatCard
          label="90-day sentinel volume"
          value={(summary?.total_isolates_90d ?? sites.reduce((acc, s) => acc + s.isolates_90d, 0)).toLocaleString()}
          subtitle={`Filtered showing ${filteredSites.length} site(s)`}
        />
      </div>

      {/* Multi-Dimensional Filter Bar */}
      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search site, county, type, or missing reagent..."
        hasActiveFilters={Boolean(search || sector || siteType || (!user?.county && countyFilter) || healthFilter !== 'all')}
        onReset={() => {
          setSearch('');
          setSector('');
          setSiteType('');
          setCountyFilter(user?.county || '');
          setHealthFilter('all');
        }}
      >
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

        <select
          aria-label="Filter by site type"
          value={siteType}
          onChange={(e) => setSiteType(e.target.value)}
          className="min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        >
          <option value="">All Site Types</option>
          {SITE_TYPES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        {!user?.county && (
          <select
            aria-label="Filter by county"
            value={countyFilter}
            onChange={(e) => setCountyFilter(e.target.value)}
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

        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-[var(--bg-tertiary)] rounded-[var(--radius-btn)]"
          role="group"
          aria-label="Filter by site health status"
        >
          {([
            { id: 'all', label: 'All' },
            { id: 'operational', label: 'Operational' },
            { id: 'stock_issue', label: 'Stock Issues' },
            { id: 'silent', label: 'Silent (>=30d)' },
            { id: 'inactive', label: 'Inactive' },
          ] as const).map((hf) => (
            <button
              key={hf.id}
              type="button"
              onClick={() => setHealthFilter(hf.id)}
              aria-pressed={healthFilter === hf.id}
              className={`px-2.5 py-1 text-xs rounded-[var(--radius-btn)] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                healthFilter === hf.id
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {hf.label}
            </button>
          ))}
        </div>
      </FilterBar>

      {/* Workspace Tabs */}
      <Tabs
        ariaLabel="Sampling site sections"
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as SitesTabId)}
        items={[
          { id: 'map_registry', label: 'Map & Site Registry', count: filteredSites.length },
          { id: 'coverage_gaps', label: 'One Health Coverage Gaps', count: coverageGaps.length },
          { id: 'readiness_triage', label: 'Reagent & Silent-Site Triage', count: triageSites.length },
        ]}
      />

      {/* TAB 1: Map & Site Registry */}
      {activeTab === 'map_registry' && (
        <div className="space-y-6">
          <Card padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-sm font-semibold">Spatial Sentinel &amp; County Burden Map</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Overlay shows Human (blue), Animal (amber), and Environment (green) sentinel stations over county MDR burden.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                {filteredSites.length} sentinel point(s) visible
              </span>
            </div>
            <KenyaSurveillanceMap
              counties={counties}
              samplingSites={filteredSites}
              showTimeSlider={false}
              selectedCounty={drawerCounty?.county}
              onSelectCounty={setDrawerCounty}
            />
          </Card>

          <DataTable
            columns={columns}
            rows={filteredSites}
            rowKey={(s) => s.id}
            caption="Sampling sites"
            emptySlot={
              <EmptyState
                title="No sampling sites match filters"
                description="Clear or adjust the sector, site type, county, or health status filter."
              />
            }
          />
        </div>
      )}

      {/* TAB 2: One Health Coverage Gaps */}
      {activeTab === 'coverage_gaps' && (
        <div className="space-y-6">
          <Card padding="md" className="space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold">One Health Pillar Capacity &amp; Isolate Volume</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Comparison of Human, Animal, and Environment sentinel network size and 90-day reporting throughput.
              </p>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sectorChartData}>
                  <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="sector" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                  <YAxis yAxisId="left" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: palette.tooltipBg,
                      borderColor: palette.tooltipBorder,
                      color: palette.tooltipText,
                      fontSize: 12,
                    }}
                  />
                  <Legend />
                  <Bar yAxisId="left" dataKey="sites" name="Sentinel Sites" fill={palette.infoBlue} radius={[4, 4, 0, 0]} />
                  <Bar yAxisId="right" dataKey="isolates_90d" name="90d Isolates" fill={palette.primaryTeal} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <div>
              <h2 className="font-display text-base font-semibold">County Tripartite One Health Coverage Audit</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Identifies high-burden or hotspot counties lacking Tricycle Environment ESBL or Animal veterinary surveillance sentinels.
              </p>
            </div>
            {coverageGaps.length === 0 ? (
              <EmptyState
                title="No coverage gap data"
                description="County surveillance coverage gaps will populate once sentinel sites load."
              />
            ) : (
              <div className="overflow-x-auto border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-b border-[var(--border-primary)]">
                      <th className="text-left font-medium px-3 py-2.5">County</th>
                      <th className="text-left font-medium px-3 py-2.5">Hotspot Tier</th>
                      <th className="text-right font-medium px-3 py-2.5">Isolates</th>
                      <th className="text-right font-medium px-3 py-2.5">Active Sites</th>
                      <th className="text-left font-medium px-3 py-2.5">Covered Pillars</th>
                      <th className="text-left font-medium px-3 py-2.5">Missing Pillars (Gap)</th>
                      <th className="text-right font-medium px-3 py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)]">
                    {coverageGaps.map((gap) => (
                      <tr key={gap.county} className="hover:bg-[var(--bg-tertiary)]">
                        <td className="px-3 py-2.5 font-medium">
                          <button
                            type="button"
                            onClick={() => openCountyDrawerByName(gap.county)}
                            className="hover:underline cursor-pointer"
                          >
                            {gap.county}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">{gap.hotspot_class}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{gap.isolates_n.toLocaleString()}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{gap.site_count}</td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                          {gap.pillars_covered.length > 0 ? gap.pillars_covered.join(' · ') : 'None'}
                        </td>
                        <td className="px-3 py-2.5">
                          {gap.missing_pillars.length === 0 ? (
                            <span className="text-[var(--status-success-text)] font-medium">Full Tripartite Coverage</span>
                          ) : (
                            <span className="text-[var(--status-warning-text)]">
                              Missing {gap.missing_pillars.join(', ')}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {canManageSites && gap.missing_pillars.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setNewCounty(gap.county);
                                setNewSector(gap.missing_pillars[0]);
                                setNewSiteType(
                                  gap.missing_pillars[0] === 'Environment'
                                    ? 'Wastewater Sentinel'
                                    : gap.missing_pillars[0] === 'Animal'
                                      ? 'Livestock Abattoir'
                                      : 'County Lab'
                                );
                                setRegisterModalOpen(true);
                              }}
                              className="text-xs font-medium text-[var(--accent-teal-text)] hover:underline cursor-pointer"
                            >
                              + Add {gap.missing_pillars[0]} Site
                            </button>
                          ) : (
                            <span className="text-[var(--text-muted)]">N/A</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: Reagent & Silent-Site Triage */}
      {activeTab === 'readiness_triage' && (
        <Card padding="md" className="space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold">Diagnostic Blind-Spot &amp; Silent-Site Triage Queue</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Sites reporting AST disk stockouts, culture media depletion, &ge;30 days of silence, or pending EQA accreditation.
            </p>
          </div>

          {triageSites.length === 0 ? (
            <EmptyState
              title="All sentinel sites nominal"
              description="No reagent stockouts, silent reporting gaps, or inactive EQA flags detected in the current filter."
            />
          ) : (
            <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
              {triageSites.map((s) => (
                <div key={s.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-[var(--text-primary)]">
                      {s.name} · <span className="font-normal text-[var(--text-secondary)]">{s.county} ({s.sector})</span>
                    </p>
                    <p className="text-[var(--text-secondary)] tabular-nums">
                      Status: <strong className="font-medium">{s.readiness_status ?? 'operational'}</strong>
                      {s.culture_media_ok === false && ' · Culture media depleted'}
                      {s.missing_agents && s.missing_agents.length > 0 && ` · Missing disks: ${s.missing_agents.join(', ')}`}
                      {(s.stale_days ?? 0) >= 30 && ` · Silent for ${s.stale_days} days`}
                      {!s.active && ' · Site inactive / EQA pending'}
                    </p>
                    {s.readiness_notes && (
                      <p className="text-[11px] text-[var(--text-muted)]">{s.readiness_notes}</p>
                    )}
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => setSelectedSite(s)}>
                    Update Readiness
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Register Sentinel Site Modal */}
      <Modal
        isOpen={registerModalOpen}
        onClose={() => setRegisterModalOpen(false)}
        title="Register New Sentinel Site"
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setRegisterModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={registerSiteMutation.isPending}
              disabled={newName.trim().length < 3}
              onClick={() => registerSiteMutation.mutate()}
            >
              Register Site
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="reg-site-name" className="block font-medium mb-1">
              Facility / Sentinel Station Name
            </label>
            <input
              id="reg-site-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., Eldoret Moi TRH Microbiology Lab"
              className="w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-site-county" className="block font-medium mb-1">
                County
              </label>
              <select
                id="reg-site-county"
                disabled={Boolean(user?.county)}
                value={newCounty}
                onChange={(e) => setNewCounty(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                {KENYA_COUNTIES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="reg-site-sector" className="block font-medium mb-1">
                One Health Sector
              </label>
              <select
                id="reg-site-sector"
                value={newSector}
                onChange={(e) => setNewSector(e.target.value as SectorType)}
                className="w-full min-h-[38px] px-2.5 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                <option value="Human">Human</option>
                <option value="Animal">Animal</option>
                <option value="Environment">Environment</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="reg-site-type" className="block font-medium mb-1">
              Site Classification
            </label>
            <select
              id="reg-site-type"
              value={newSiteType}
              onChange={(e) => setNewSiteType(e.target.value as SamplingSite['site_type'])}
              className="w-full min-h-[38px] px-2.5 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              {SITE_TYPES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-site-lat" className="block font-medium mb-1">
                Latitude (optional, Kenya -4.9 to 5.2)
              </label>
              <input
                id="reg-site-lat"
                type="number"
                step="0.0001"
                value={newLat}
                onChange={(e) => setNewLat(e.target.value)}
                placeholder="Auto from county centroid"
                className="w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)] font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="reg-site-lon" className="block font-medium mb-1">
                Longitude (optional, Kenya 33.5 to 42.1)
              </label>
              <input
                id="reg-site-lon"
                type="number"
                step="0.0001"
                value={newLon}
                onChange={(e) => setNewLon(e.target.value)}
                placeholder="Auto from county centroid"
                className="w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)] font-mono tabular-nums"
              />
            </div>
          </div>
        </div>
      </Modal>

      <SamplingSiteDrawer
        site={selectedSite}
        isOpen={Boolean(selectedSite)}
        onClose={() => setSelectedSite(null)}
        onInspectCounty={openCountyDrawerByName}
      />

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
