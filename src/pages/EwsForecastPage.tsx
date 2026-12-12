import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PlayCircle } from 'lucide-react';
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
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingSkeleton,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { ActionItem, CountyMetric, PathogenProfile } from '@/src/types/amr';

interface EwsPoint {
  month: string;
  observed: number | null;
  forecast: number | null;
  band_low: number | null;
  band_high: number | null;
  n: number;
}

interface EwsForecastResponse {
  county_scope?: string;
  pathogen_scope?: string;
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
  forecast_model?: string;
  ml_drivers?: Array<{ factor: string; coefficient: number }>;
  exceedance_actions?: Array<{
    county: string;
    owner: string;
    recommended_action: string;
  }>;
}

export function EwsForecastPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const { pushToast } = useToast();
  const rqClient = useQueryClient();
  const isReadOnly = user?.role === 'viewer';

  const [county, setCounty] = useState(user?.county || '');
  const [pathogen, setPathogen] = useState('all');

  const pathogensQuery = useQuery({
    queryKey: ['analytics', 'pathogens'] as const,
    queryFn: () => apiClient.get<{ items: PathogenProfile[] }>(API_ENDPOINTS.analytics.pathogens),
    staleTime: STALE_TIMES.analytics,
  });

  const ewsQuery = useQuery({
    queryKey: ['analytics', 'ews_forecast', county, pathogen] as const,
    queryFn: () =>
      apiClient.get<EwsForecastResponse>(API_ENDPOINTS.analytics.ewsForecast, {
        params: {
          ...(county ? { county } : {}),
          pathogen,
        },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const triggerActionMutation = useMutation({
    mutationFn: (payload: { county: string; owner: string; recommendedAction: string }) =>
      apiClient.post<ActionItem>(API_ENDPOINTS.actions.create, {
        title: `EWS Threshold Exceedance Response — ${payload.county}`,
        alert_class: 'EWS Forecast Exceedance',
        county: payload.county,
        assignee: payload.owner,
        playbook_steps: [
          payload.recommendedAction,
          `Verify 30-day blood culture volume and AST panel completion in ${payload.county}`,
          'Convene County AMS/IPC committee within 48 hours',
        ],
      }),
    onSuccess: (act) => {
      void rqClient.invalidateQueries({ queryKey: queryKeys.actions.all });
      pushToast({ title: `Action playbook triggered for ${act.county} (${act.id})`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to trigger action playbook.',
        tone: 'error',
      });
    },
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
    county_scope: countyScope,
    pathogen_scope: pathogenScope,
    forecast_model: forecastModel,
    ml_drivers: mlDrivers,
  } = ewsQuery.data;

  const pathogenList = pathogensQuery.data?.items ?? [];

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
            Short-horizon projection ({countyScope || 'National'} · {pathogenScope === 'all' || !pathogenScope ? 'All Pathogens' : pathogenScope}) with 95% prediction intervals and rolling backtest metrics.
          </p>
        </div>
        <Badge
          tone={slope > 0 ? 'warning' : 'success'}
          label={`Slope: ${slope >= 0 ? '+' : ''}${slope} pp / month`}
        />
      </div>

      <Card padding="md" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="ews-county" className="block text-[11px] font-medium text-[var(--text-muted)]">
            Geographic Scope
          </label>
          <select
            id="ews-county"
            disabled={Boolean(user?.county)}
            value={county}
            onChange={(e) => setCounty(e.target.value)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="">National Kenya Cohort</option>
            {KENYA_COUNTIES_LIST.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ews-pathogen" className="block text-[11px] font-medium text-[var(--text-muted)]">
            Target Pathogen
          </label>
          <select
            id="ews-pathogen"
            value={pathogen}
            onChange={(e) => setPathogen(e.target.value)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Pathogens</option>
            {pathogenList.map((p) => (
              <option key={p.code} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </Card>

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

      {mlDrivers && mlDrivers.length > 0 && (
        <Card padding="sm" className="text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-primary)]">
              {forecastModel || 'Multivariate Ridge Regression Drivers'}
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {mlDrivers.map((drv) => (
              <div
                key={drv.factor}
                className="p-2 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] flex items-center justify-between gap-2"
              >
                <span className="text-[var(--text-muted)] truncate">{drv.factor}</span>
                <span className="font-mono tabular-nums font-semibold shrink-0">
                  {drv.coefficient >= 0 ? '+' : ''}
                  {drv.coefficient.toFixed(3)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card padding="lg" className="space-y-4">
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData}>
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
              <Area type="monotone" dataKey="band_high" name="Upper 95% PI" stroke="none" fill={palette.warningAmber} fillOpacity={0.18} />
              <Area type="monotone" dataKey="band_low" name="Lower 95% PI" stroke="none" fill={palette.tooltipBg} fillOpacity={1} />
              <Line type="monotone" dataKey="observed" name="Observed MDR %" stroke={palette.primaryTeal} strokeWidth={2.5} />
              <Line type="monotone" dataKey="forecast" name="Forecast MDR %" stroke={palette.warningAmber} strokeWidth={2.5} strokeDasharray="5 5" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="p-3.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)] leading-relaxed space-y-1.5">
          <p>
            <strong>What this forecast means:</strong> The dashed line projects expected MDR share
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
                const owner = act?.owner || `${c.county} County IPC / AMS Focal`;
                const recommendedAction =
                  act?.recommended_action || 'Audit blood culture denominators and review empiric Watch-agent prescribing.';
                return (
                  <div
                    key={c.county}
                    className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{c.county}</span>
                      <Badge
                        preset="hotspot"
                        label={`${c.mdr_rate.toFixed(1)}% (n=${c.isolates_n})`}
                      />
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Owner: {owner} · {recommendedAction}
                    </p>
                    {!isReadOnly && (
                      <div className="flex justify-end">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={triggerActionMutation.isPending}
                          leftIcon={<PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() =>
                            triggerActionMutation.mutate({
                              county: c.county,
                              owner,
                              recommendedAction,
                            })
                          }
                        >
                          Trigger Action
                        </Button>
                      </div>
                    )}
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
