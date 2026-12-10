import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CloudOff } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { RegionDetailDrawer } from '@/src/components/geo/RegionDetailDrawer';
import { KenyaSurveillanceMap } from '@/src/components/map/KenyaSurveillanceMap';
import {
  Badge,
  Card,
  DataTable,
  type DataTableColumn,
  ErrorState,
  FilterBar,
  Skeleton,
} from '@/src/design-system/primitives';
import { getQueuedIsolates } from '@/src/lib/offlineQueue';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { CountyMetric, SamplingSite } from '@/src/types/amr';

export function SamplingSitesPage() {
  const [search, setSearch] = useState('');
  const [sector, setSector] = useState('');
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);
  const [offlineCount, setOfflineCount] = useState(0);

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
    queryFn: () => apiClient.get<{ items: SamplingSite[] }>(API_ENDPOINTS.analytics.samplingSites),
    staleTime: STALE_TIMES.analytics,
  });

  const countiesQuery = useQuery({
    queryKey: ['analytics', 'county_mdr'] as const,
    queryFn: () => apiClient.get<{ items: CountyMetric[] }>(API_ENDPOINTS.analytics.countyMdr),
    staleTime: STALE_TIMES.analytics,
  });

  const sites = useMemo(() => sitesQuery.data?.items ?? [], [sitesQuery.data?.items]);
  const counties = useMemo(() => countiesQuery.data?.items ?? [], [countiesQuery.data?.items]);

  const filteredSites = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sites.filter((site) => {
      if (sector && site.sector !== sector) return false;
      if (!q) return true;
      return (
        site.name.toLowerCase().includes(q) ||
        site.county.toLowerCase().includes(q) ||
        site.site_type.toLowerCase().includes(q)
      );
    });
  }, [sites, search, sector]);

  const columns: DataTableColumn<SamplingSite>[] = [
    {
      key: 'name',
      header: 'Sampling Site',
      sortable: true,
      sortValue: (s) => s.name,
      render: (s) => (
        <div className="text-xs">
          <p className="font-medium">{s.name}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{s.site_type}</p>
        </div>
      ),
    },
    {
      key: 'county',
      header: 'County / Sector',
      sortable: true,
      sortValue: (s) => s.county,
      render: (s) => (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span>
            {s.county} · {s.sector}
          </span>
          {s.coords_masked && (
            <Badge tone="neutral" label="~5.5 km grid" title="Coordinates geomasked (0.05°) for farm/viewer privacy" />
          )}
        </div>
      ),
    },
    {
      key: 'isolates_90d',
      header: 'Isolates (90d)',
      align: 'right',
      sortable: true,
      sortValue: (s) => s.isolates_90d,
      render: (s) => (
        <div className="text-right font-mono tabular-nums text-xs">
          <span>n={s.isolates_90d}</span>
          {s.stale_days != null && s.stale_days >= 30 && (
            <span className="block text-[10px] text-[var(--status-warning-text)]">
              Stale ({s.stale_days}d)
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'readiness_status',
      header: 'Reagent Readiness',
      render: (s) => (
        <div className="space-y-0.5 text-xs">
          <Badge
            tone={
              s.readiness_status === 'stockout'
                ? 'critical'
                : s.readiness_status === 'low_stock'
                  ? 'warning'
                  : 'success'
            }
            label={
              s.readiness_status === 'stockout'
                ? 'Stockout'
                : s.readiness_status === 'low_stock'
                  ? 'Low Stock'
                  : 'Operational'
            }
          />
          {s.missing_agents && s.missing_agents.length > 0 && (
            <p className="text-[10px] text-[var(--text-muted)] truncate max-w-[160px]" title={s.missing_agents.join(', ')}>
              Out: {s.missing_agents.join(', ')}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'eqa_status',
      header: 'EQA / Activity',
      render: (s) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={s.active ? 'success' : 'neutral'} label={s.active ? 'Active' : 'Inactive'} />
          {s.eqa_status && (
            <Badge
              tone={s.eqa_status.toLowerCase().includes('pass') ? 'info' : 'warning'}
              label={`EQA: ${s.eqa_status}`}
            />
          )}
        </div>
      ),
    },
  ];

  if (sitesQuery.isLoading || countiesQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-64 w-full" />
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Sentinel Network</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Sampling Sites</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Human hospitals, veterinary laboratories, livestock abattoirs, and environmental sentinel points with live reagent &amp; stale-site monitoring.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-2 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-xs">
          <CloudOff className="h-3.5 w-3.5 text-[var(--accent-teal-text)]" aria-hidden="true" />
          <span className="text-[var(--text-secondary)]">Offline Queue:</span>
          <span className="font-mono font-semibold tabular-nums">{offlineCount} isolate(s)</span>
        </div>
      </div>

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search sampling site, county, or type..."
        hasActiveFilters={Boolean(search || sector)}
        onReset={() => {
          setSearch('');
          setSector('');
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
      </FilterBar>

      <Card padding="md">
        <KenyaSurveillanceMap
          counties={counties}
          samplingSites={filteredSites}
          showTimeSlider={false}
          selectedCounty={drawerCounty?.county}
          onSelectCounty={setDrawerCounty}
        />
      </Card>

      <DataTable columns={columns} rows={filteredSites} rowKey={(s) => s.id} caption="Sampling sites" />

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
