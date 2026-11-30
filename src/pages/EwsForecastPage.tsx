import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { Badge, Card, ErrorState, LoadingSkeleton } from '@/src/design-system/primitives';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { CountyMetric } from '@/src/types/amr';

interface EwsPoint {
  month: string;
  observed: number | null;
  forecast: number | null;
  band_low: number | null;
  band_high: number | null;
  n: number;
}

interface EwsForecastResponse {
  series: EwsPoint[];
  projected_slope_pp_per_month: number;
  exceedance_counties: CountyMetric[];
}

export function EwsForecastPage() {
  const { theme } = useTheme();
  const palette = getChartTheme(theme);

  const ewsQuery = useQuery({
    queryKey: ['analytics', 'ews_forecast'] as const,
    queryFn: () => apiClient.get<EwsForecastResponse>(API_ENDPOINTS.analytics.ewsForecast),
    staleTime: STALE_TIMES.analytics,
  });

  if (ewsQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={2} />;
  }

  if (ewsQuery.isError || !ewsQuery.data) {
    return (
      <ErrorState
        message={isApiError(ewsQuery.error) ? ewsQuery.error.message : 'Failed to load EWS forecast.'}
        onRetry={() => void ewsQuery.refetch()}
      />
    );
  }

  const { series, projected_slope_pp_per_month: slope, exceedance_counties: exceedance } = ewsQuery.data;

  // Bridge last observed point onto forecast line cleanly for visual continuity
  const chartData = series.map((pt, idx) => {
    const next = series[idx + 1];
    if (pt.observed !== null && next && next.observed === null && pt.forecast === null) {
      return {
        ...pt,
        forecast: pt.observed,
        band_low: pt.observed,
        band_high: pt.observed,
      };
    }
    return pt;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Early Warning System</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            90-Day MDR Burden Forecast
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Short-horizon national resistance projection with 95% prediction intervals.
          </p>
        </div>
        <Badge
          tone={slope > 0 ? 'warning' : 'success'}
          label={`Slope: ${slope >= 0 ? '+' : ''}${slope} pp / month`}
        />
      </div>

      <Card padding="lg" className="space-y-4">
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData}>
              <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
              <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
              <YAxis domain={[30, 58]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
              <Tooltip
                contentStyle={{
                  backgroundColor: palette.tooltipBg,
                  borderColor: palette.tooltipBorder,
                  color: palette.tooltipText,
                  fontSize: 12,
                }}
              />
              <Area type="monotone" dataKey="band_high" name="Upper 95% PI" stroke="none" fill={palette.warningAmber} fillOpacity={0.18} />
              <Area type="monotone" dataKey="band_low" name="Lower 95% PI" stroke="none" fill={palette.tooltipBg} fillOpacity={1} />
              <Line type="monotone" dataKey="observed" name="Observed MDR %" stroke={palette.primaryTeal} strokeWidth={2.5} />
              <Line type="monotone" dataKey="forecast" name="Forecast MDR %" stroke={palette.warningAmber} strokeWidth={2.5} strokeDasharray="5 5" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="p-3.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)] leading-relaxed">
          <strong>What this forecast means:</strong> The dashed line projects expected national MDR share
          assuming current antimicrobial stewardship and specimen submission patterns continue.{' '}
          <strong>What it does not mean:</strong> It is not a deterministic guarantee of outbreak
          incidence and cannot detect sudden novel resistance genes prior to laboratory isolation.
        </div>

        {exceedance.length > 0 && (
          <div className="pt-2 border-t border-[var(--border-primary)] text-xs space-y-2">
            <h2 className="font-semibold text-[var(--text-primary)]">
              Counties exceeding EWS watch threshold (&ge; 44% MDR or Persistent/Emerging)
            </h2>
            <div className="flex flex-wrap gap-2">
              {exceedance.map((c) => (
                <Badge
                  key={c.county}
                  preset="hotspot"
                  label={`${c.county}: ${c.mdr_rate.toFixed(1)}% (n=${c.isolates_n})`}
                />
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
