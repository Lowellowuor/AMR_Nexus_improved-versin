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
  forecast_label?: string;
  threshold_justification?: string;
  backtest_metrics?: {
    mae_pp: number;
    lead_time_months: number;
    false_alert_rate_pct: number;
  };
  exceedance_actions?: Array<{
    county: string;
    owner: string;
    recommended_action: string;
  }>;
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

  const {
    series,
    projected_slope_pp_per_month: slope,
    exceedance_counties: exceedance,
    forecast_label: forecastLabel,
    threshold_justification: thresholdJustification,
    backtest_metrics: backtest,
    exceedance_actions: exceedanceActions,
  } = ewsQuery.data;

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
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">
            {forecastLabel || 'Early Warning System · Trend Extrapolation'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            90-Day MDR Burden Forecast
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Short-horizon national resistance projection with 95% prediction intervals and rolling backtest metrics.
          </p>
        </div>
        <Badge
          tone={slope > 0 ? 'warning' : 'success'}
          label={`Slope: ${slope >= 0 ? '+' : ''}${slope} pp / month`}
        />
      </div>

      {backtest && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <Card padding="sm">
            <p className="text-[var(--text-muted)]">Backtest MAE (3m rolling)</p>
            <p className="mt-1 font-mono tabular-nums text-base font-semibold">{backtest.mae_pp.toFixed(1)} pp</p>
          </Card>
          <Card padding="sm">
            <p className="text-[var(--text-muted)]">Median warning lead time</p>
            <p className="mt-1 font-mono tabular-nums text-base font-semibold">{backtest.lead_time_months} mo</p>
          </Card>
          <Card padding="sm">
            <p className="text-[var(--text-muted)]">Historical false-alert rate</p>
            <p className="mt-1 font-mono tabular-nums text-base font-semibold">{backtest.false_alert_rate_pct.toFixed(1)}%</p>
          </Card>
        </div>
      )}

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

        <div className="p-3.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)] leading-relaxed space-y-1.5">
          <p>
            <strong>What this forecast means:</strong> The dashed line projects expected national MDR share
            assuming current antimicrobial stewardship and specimen submission patterns continue.{' '}
            <strong>What it does not mean:</strong> It is not a deterministic guarantee of outbreak
            incidence and cannot detect sudden novel resistance genes prior to laboratory isolation.
          </p>
          {thresholdJustification && (
            <p className="text-[var(--text-muted)]">
              <strong>Watch threshold justification:</strong> {thresholdJustification}
            </p>
          )}
        </div>

        {exceedance.length > 0 && (
          <div className="pt-2 border-t border-[var(--border-primary)] text-xs space-y-2.5">
            <h2 className="font-semibold text-[var(--text-primary)]">
              Counties exceeding EWS watch threshold (&ge; 44% MDR or Persistent/Emerging)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {exceedance.map((c) => {
                const act = exceedanceActions?.find((a) => a.county === c.county);
                return (
                  <div
                    key={c.county}
                    className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{c.county}</span>
                      <Badge
                        preset="hotspot"
                        label={`${c.mdr_rate.toFixed(1)}% (n=${c.isolates_n})`}
                      />
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Owner: {act?.owner || `${c.county} County IPC / AMS Focal`} ·{' '}
                      {act?.recommended_action || 'Audit blood culture denominators and review empiric Watch-agent prescribing.'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
