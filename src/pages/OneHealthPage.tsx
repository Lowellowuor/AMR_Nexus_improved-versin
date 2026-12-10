import React, { useState } from 'react';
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
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Card,
  ConfidenceInterval,
  ErrorState,
  Skeleton,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type { SectorType } from '@/src/types/amr';

interface OneHealthResponse {
  county_scope?: string;
  by_sector: Array<{
    sector: SectorType;
    n: number;
    mdr_count: number;
    mdr_rate: number;
    ci_low: number;
    ci_high: number;
  }>;
  trend: Array<{
    month: string;
    Human: number;
    Animal: number;
    Environment: number;
  }>;
  ecoli_sentinel: Array<{
    sector: SectorType;
    mdr_count: number;
    n: number;
    breakpoint_basis?: string;
  }>;
  cross_signals: Array<{
    pathogen: string;
    sectors: SectorType[];
    county_scope?: string;
    note: string;
  }>;
  drug_class_overlap?: Array<{
    antibiotic_class: string;
    human_pct_r: number;
    animal_pct_r: number;
    environment_pct_r: number;
  }>;
  tricycle_protocol?: string;
  method_warning?: string;
  breakpoint_note?: string;
}

export function OneHealthPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const [county, setCounty] = useState(user?.county || '');

  const query = useQuery({
    queryKey: ['analytics', 'one_health', county] as const,
    queryFn: () =>
      apiClient.get<OneHealthResponse>(API_ENDPOINTS.analytics.oneHealth, {
        params: county ? { county } : undefined,
      }),
    staleTime: STALE_TIMES.analytics,
  });

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        message={isApiError(query.error) ? query.error.message : 'Failed to load One Health analytics.'}
        requestId={isApiError(query.error) ? query.error.requestId : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const data = query.data;
  const overlap = data.drug_class_overlap ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">
            {data.tricycle_protocol || 'WHO ESBL E. coli Tricycle Protocol · Integrated Tripartite Surveillance'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            One Health Surveillance ({data.county_scope || 'National'})
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Cross-pillar surveillance linking Human Health, Animal Health (DVS), and Environmental (NEMA) isolates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter One Health county"
            disabled={Boolean(user?.county)}
            value={county}
            onChange={(e) => setCounty(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="">All Kenya Counties</option>
            {KENYA_COUNTIES_LIST.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <Badge tone="info" label="Human: CLSI/EUCAST · Animal/Env: VET01/ECOFF" />
        </div>
      </div>

      <div
        role="note"
        className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)]"
      >
        {data.method_warning ||
          data.breakpoint_note ||
          'Clinical human breakpoints (CLSI M100 / EUCAST) and veterinary/environmental cut-offs (CLSI VET01 / EUCAST ECOFF) are tracked separately. Cross-sector signals reflect phenotypic co-occurrence and require genomic sequencing (WGS/cgMLST) to establish transmission direction.'}
      </div>

      {/* Three Pillar Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {data.by_sector.map((sec) => (
          <Card key={sec.sector} padding="md" className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">{sec.sector} Pillar</h2>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                {sec.sector === 'Human' ? 'CLSI M100 / EUCAST' : 'VET01 / ECOFF'}
              </span>
            </div>
            <ConfidenceInterval rate={sec.mdr_rate} low={sec.ci_low} high={sec.ci_high} n={sec.n} />
            <p className="text-xs text-[var(--text-muted)]">
              {sec.mdr_count.toLocaleString()} MDR / non-wild-type isolates recorded
            </p>
          </Card>
        ))}
      </div>

      {/* Trend by Sector */}
      <Card padding="md">
        <h2 className="font-display text-base font-semibold mb-3">MDR Trend by Sector</h2>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.trend}>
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
              <Legend />
              <Line type="monotone" dataKey="Human" stroke={palette.criticalRed} strokeWidth={2} />
              <Line type="monotone" dataKey="Animal" stroke={palette.warningAmber} strokeWidth={2} />
              <Line type="monotone" dataKey="Environment" stroke={palette.primaryTeal} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {overlap.length > 0 && (
        <Card padding="md" className="space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold">
              Cross-Pillar Drug Class Resistance Overlap (%R / Non-Wild-Type)
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Direct comparison of key antimicrobial classes across Human clinical, Livestock/Veterinary, and Environmental matrices.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-medium">Antibiotic Class (AWaRe)</th>
                  <th className="py-2 px-3 font-medium text-right">Human %R</th>
                  <th className="py-2 px-3 font-medium text-right">Animal %NWT/R</th>
                  <th className="py-2 pl-3 font-medium text-right">Environment %NWT/R</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {overlap.map((row) => (
                  <tr key={row.antibiotic_class}>
                    <td className="py-2.5 pr-3 font-medium">{row.antibiotic_class}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                      {row.human_pct_r.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {row.animal_pct_r.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                      {row.environment_pct_r.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* E. coli Sentinel Panel */}
        <Card padding="md" className="space-y-3">
          <h2 className="font-display text-base font-semibold">
            <span className="italic">Escherichia coli</span> Tricycle Sentinel Panel
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Harmonised ESBL-producing <span className="italic">E. coli</span> indicator across Human blood/urine, food-producing animals, and surface/wastewater matrices.
          </p>
          <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
            {data.ecoli_sentinel.map((row) => {
              const ci = wilsonInterval(row.mdr_count, row.n);
              return (
                <div key={row.sector} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-medium">{row.sector}</span>
                    {row.breakpoint_basis && (
                      <span className="block text-[10px] text-[var(--text-muted)]">{row.breakpoint_basis}</span>
                    )}
                  </div>
                  <ConfidenceInterval rate={ci.rate} low={ci.low} high={ci.high} n={ci.n} />
                </div>
              );
            })}
          </div>
        </Card>

        {/* Cross-Pillar Signals */}
        <Card padding="md" className="space-y-3">
          <h2 className="font-display text-base font-semibold">Cross-pillar co-occurrence signals (non-causal)</h2>
          <div className="space-y-2.5">
            {data.cross_signals.map((sig) => (
              <div key={sig.pathogen} className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold italic">{sig.pathogen}</span>
                  <div className="flex items-center gap-1">
                    {sig.sectors.map((s) => (
                      <Badge key={s} tone="info" label={s} />
                    ))}
                  </div>
                </div>
                <p className="text-[var(--text-secondary)]">{sig.note}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
