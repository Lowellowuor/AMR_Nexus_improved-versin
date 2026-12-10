import React from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, CheckCircle2, RefreshCw } from 'lucide-react';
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
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatCard,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { ChallengerComparison, MlDiscrepanciesResponse } from '@/src/types/amr';

interface ModelCardResponse {
  model_id: string;
  architecture: string;
  trained_at: string;
  threshold: number;
  borderline_zone: number[];
  training_samples: number;
  validation_samples: number;
  reporting_standard?: string;
  model_scope?: string;
  verification_bias_note?: string;
  xgboost_params?: {
    objective: string;
    booster: string;
    n_estimators: number;
    max_depth: number;
    learning_rate: number;
    reg_lambda: number;
    gamma: number;
    min_child_weight: number;
    subsample: number;
    colsample_bytree: number;
    missing_value_strategy?: string;
    explainer?: string;
  };
  feature_importance?: Record<string, number>;
  feature_labels?: Record<string, string>;
  validation_metrics: {
    n: number;
    auroc: number;
    auroc_ci_low?: number;
    auroc_ci_high?: number;
    auprc?: number;
    ece?: number;
    spatial_cv_auroc?: number;
    calibration_slope?: number;
    calibration_intercept?: number;
    net_benefit?: number;
    accuracy: number;
    sensitivity: number;
    specificity: number;
    ppv: number;
    npv: number;
    brier_score: number;
  };
  subgroup_metrics?: Array<{
    group?: string;
    subgroup?: string;
    n: number;
    auroc: number;
    auprc?: number;
    sensitivity: number;
    specificity: number;
    brier_score?: number;
  }>;
  intended_use: string;
}

interface RegistryItem {
  model_id: string;
  status: string;
  trained_at?: string;
  auroc?: number;
}

interface PerformanceResponse {
  n: number;
  metrics: {
    n: number;
    accuracy: number;
    sensitivity: number;
    specificity: number;
    ppv: number;
    npv: number;
  } | null;
}

interface CalibrationBin {
  bin: string;
  predicted: number;
  observed: number;
  n: number;
}

interface DriftDimension {
  dimension: string;
  score: number;
  warning: number;
  critical: number;
}

export function ModelCardPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const cardQuery = useQuery({
    queryKey: ['ml', 'model-card'] as const,
    queryFn: () => apiClient.get<ModelCardResponse>(API_ENDPOINTS.ml.modelCard),
    staleTime: STALE_TIMES.analytics,
  });

  const registryQuery = useQuery({
    queryKey: ['ml', 'registry'] as const,
    queryFn: () => apiClient.get<{ items: RegistryItem[] }>(API_ENDPOINTS.ml.registry),
    staleTime: STALE_TIMES.analytics,
  });

  const perfQuery = useQuery({
    queryKey: ['ml', 'performance'] as const,
    queryFn: () => apiClient.get<PerformanceResponse>(API_ENDPOINTS.ml.performance),
    staleTime: STALE_TIMES.analytics,
  });

  const calQuery = useQuery({
    queryKey: ['ml', 'calibration'] as const,
    queryFn: () => apiClient.get<{ bins: CalibrationBin[] }>(API_ENDPOINTS.ml.calibration),
    staleTime: STALE_TIMES.analytics,
  });

  const driftQuery = useQuery({
    queryKey: ['ml', 'drift'] as const,
    queryFn: () => apiClient.get<{ dimensions: DriftDimension[]; n: number }>(API_ENDPOINTS.ml.drift),
    staleTime: STALE_TIMES.analytics,
  });

  const challengerQuery = useQuery({
    queryKey: ['ml', 'challenger'] as const,
    queryFn: () => apiClient.get<ChallengerComparison>(API_ENDPOINTS.ml.challenger),
    staleTime: STALE_TIMES.analytics,
  });

  const discrepanciesQuery = useQuery({
    queryKey: ['ml', 'discrepancies'] as const,
    queryFn: () => apiClient.get<MlDiscrepanciesResponse>(API_ENDPOINTS.ml.discrepancies),
    staleTime: STALE_TIMES.analytics,
  });

  const retrainMutation = useMutation({
    mutationFn: () => apiClient.post<{ status: string; model_id: string }>(API_ENDPOINTS.ml.retrain),
    onSuccess: (res) => {
      void rqClient.invalidateQueries({ queryKey: ['ml'] });
      pushToast({ title: `Candidate Challenger model ${res.model_id} trained`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to train challenger model.', tone: 'error' });
    },
  });

  const promoteMutation = useMutation({
    mutationFn: (modelId?: string) =>
      apiClient.post<{ status: string; active_model_id: string }>(API_ENDPOINTS.ml.promote, {
        model_id: modelId,
      }),
    onSuccess: (res) => {
      void rqClient.invalidateQueries({ queryKey: ['ml'] });
      pushToast({ title: `Promoted ${res.active_model_id} to active Champion`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to promote challenger model.', tone: 'error' });
    },
  });

  if (cardQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={3} />;
  }

  if (cardQuery.isError || !cardQuery.data) {
    return (
      <ErrorState
        message={isApiError(cardQuery.error) ? cardQuery.error.message : 'Failed to load model card.'}
        onRetry={() => void cardQuery.refetch()}
      />
    );
  }

  const card = cardQuery.data;
  const metrics = perfQuery.data?.metrics ?? null;
  const registry = registryQuery.data?.items ?? [];
  const calibrationBins = calQuery.data?.bins ?? [];
  const driftDimensions = driftQuery.data?.dimensions ?? [];
  const challenger = challengerQuery.data;
  const disc = discrepanciesQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">
            ML Governance · {card.reporting_standard || 'TRIPOD+AI (BMJ 2024) & PROBAST+AI'}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Model Card &amp; Live Model Health
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Active {card.architecture} ({card.model_scope === 'empiric_pre_ast' ? 'Pre-AST Empiric Risk' : 'Decision Support'}), calibration, Decision-Curve Net Benefit, subgroup fairness, and PSI drift monitoring.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info" label={`Active Model: ${card.model_id}`} />
          {card.model_scope && <Badge tone="neutral" label={`Scope: ${card.model_scope}`} />}
          {user?.role === 'admin' && (
            <Button
              variant="secondary"
              size="sm"
              loading={retrainMutation.isPending}
              onClick={() => retrainMutation.mutate()}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Train Challenger
            </Button>
          )}
        </div>
      </div>

      {/* Model Card Metadata */}
      <Card padding="md" className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div>
          <p className="text-[var(--text-muted)]">Intended Use (Pre-AST Empiric Only)</p>
          <p className="mt-1 text-[var(--text-primary)]">{card.intended_use}</p>
          <p className="mt-1 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
            Train n={card.training_samples} · Holdout n={card.validation_samples} · AUROC {card.validation_metrics.auroc}
            {card.validation_metrics.auroc_ci_low != null && card.validation_metrics.auroc_ci_high != null
              ? ` [${card.validation_metrics.auroc_ci_low}–${card.validation_metrics.auroc_ci_high}]`
              : ''}
            {card.validation_metrics.auprc != null ? ` · AUPRC ${card.validation_metrics.auprc}` : ''}
            {card.validation_metrics.spatial_cv_auroc != null ? ` · Spatial CV ${card.validation_metrics.spatial_cv_auroc}` : ''}
          </p>
        </div>
        <div>
          <p className="text-[var(--text-muted)]">Calibration &amp; Decision-Curve Utility</p>
          <p className="mt-1 text-[var(--text-primary)]">
            Threshold = {card.threshold.toFixed(2)} (Borderline {card.borderline_zone[0]}–{card.borderline_zone[1]}).
            {card.validation_metrics.calibration_slope != null && (
              <>
                {' '}Slope = <span className="font-mono tabular-nums">{card.validation_metrics.calibration_slope.toFixed(2)}</span>,
                Intercept = <span className="font-mono tabular-nums">{(card.validation_metrics.calibration_intercept ?? 0).toFixed(2)}</span>.
              </>
            )}
            {card.validation_metrics.ece != null && (
              <>
                {' '}ECE = <span className="font-mono tabular-nums">{card.validation_metrics.ece.toFixed(4)}</span>.
              </>
            )}
            {card.validation_metrics.net_benefit != null && (
              <>
                {' '}Net benefit = <span className="font-mono tabular-nums">{card.validation_metrics.net_benefit.toFixed(3)}</span>.
              </>
            )}
          </p>
        </div>
        <div>
          <p className="text-[var(--text-muted)]">Registry Status</p>
          <p className="mt-1 font-mono text-[var(--text-primary)]">
            {registry.length > 0
              ? registry.map((r) => `${r.model_id} (${r.status})`).join(' · ')
              : `${card.model_id} (Active)`}
          </p>
        </div>
      </Card>

      {card.verification_bias_note && (
        <div
          role="note"
          className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)]"
        >
          <strong>Verification &amp; Spectrum Bias Note:</strong> {card.verification_bias_note}
        </div>
      )}

      {/* Live Confirmed Outcome Metrics */}
      {!metrics ? (
        <EmptyState
          title="No confirmed outcomes yet"
          description="Model performance appears after clinicians confirm laboratory results."
        />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <StatCard label="Live Accuracy" value={`${metrics.accuracy.toFixed(1)}%`} n={metrics.n} />
          <StatCard label="Sensitivity" value={`${metrics.sensitivity.toFixed(1)}%`} n={metrics.n} />
          <StatCard label="Specificity" value={`${metrics.specificity.toFixed(1)}%`} n={metrics.n} />
          <StatCard label="PPV" value={`${metrics.ppv.toFixed(1)}%`} n={metrics.n} />
          <StatCard label="NPV" value={`${metrics.npv.toFixed(1)}%`} n={metrics.n} />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card padding="md">
          <h2 className="font-display text-base font-semibold mb-1">Holdout Calibration Curve</h2>
          <p className="text-xs text-[var(--text-muted)] mb-3">
            Predicted vs observed MDR probability bins (n={card.validation_metrics.n}, Brier {card.validation_metrics.brier_score})
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={calibrationBins}>
                <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="predicted" unit="%" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                <YAxis domain={[0, 100]} unit="%" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: palette.tooltipBg,
                    borderColor: palette.tooltipBorder,
                    color: palette.tooltipText,
                    fontSize: 12,
                  }}
                />
                <Line type="monotone" dataKey="observed" name="Observed MDR %" stroke={palette.primaryTeal} strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">5-Dimension Feature Drift (PSI)</h2>
            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
              n={driftQuery.data?.n ?? 0} recent isolates
            </span>
          </div>
          <div className="divide-y divide-[var(--border-primary)]">
            {driftDimensions.map((d) => {
              const status =
                d.score >= d.critical ? 'critical' : d.score >= d.warning ? 'warning' : 'success';
              return (
                <div key={d.dimension} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <span>{d.dimension}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums">PSI {d.score.toFixed(2)}</span>
                    <Badge
                      tone={status}
                      label={status === 'critical' ? 'Critical' : status === 'warning' ? 'Warning' : 'Nominal'}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Decision-Curve Analysis & Live Subgroup Equity */}
      {disc && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card padding="md">
            <h2 className="font-display text-base font-semibold mb-1">
              Decision-Curve Analysis (Clinical Net Benefit)
            </h2>
            <p className="text-xs text-[var(--text-muted)] mb-3">
              Net clinical utility across decision thresholds compared with treat-all and treat-none strategies (n={disc.confirmed_total} confirmed).
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={disc.dca_curve}>
                  <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="threshold" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                  <YAxis domain={['auto', 'auto']} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: palette.tooltipBg,
                      borderColor: palette.tooltipBorder,
                      color: palette.tooltipText,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="model_net_benefit" name="AMR Nexus Model" stroke={palette.primaryTeal} strokeWidth={2.5} />
                  <Line type="monotone" dataKey="treat_all_net_benefit" name="Treat All" stroke={palette.warningAmber} strokeDasharray="4 4" strokeWidth={1.8} />
                  <Line type="monotone" dataKey="treat_none_net_benefit" name="Treat None" stroke={palette.mutedSlate} strokeDasharray="2 2" strokeWidth={1.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <div>
              <h2 className="font-display text-base font-semibold">Live Sector Fairness Performance</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Real-time accuracy, sensitivity, and specificity stratified across confirmed Human, Animal, and Environment outcomes.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-medium">Sector</th>
                    <th className="py-2 px-3 font-medium text-right">Confirmed n</th>
                    <th className="py-2 px-3 font-medium text-right">Accuracy</th>
                    <th className="py-2 px-3 font-medium text-right">Sensitivity</th>
                    <th className="py-2 pl-3 font-medium text-right">Specificity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {disc.subgroup_live.map((sg) => (
                    <tr key={sg.subgroup}>
                      <td className="py-2 pr-3 font-medium">{sg.subgroup}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{sg.n}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {sg.accuracy != null ? `${sg.accuracy.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {sg.sensitivity != null ? `${sg.sensitivity.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums">
                        {sg.specificity != null ? `${sg.specificity.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* XGBoost Architecture & Top Split-Gain Drivers */}
      {card.xgboost_params && card.feature_importance && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card padding="md" className="space-y-3">
            <div>
              <h2 className="font-display text-base font-semibold">XGBoost Ensemble Hyperparameters</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Second-order Newton-Raphson GBDT objective with 5-fold out-of-fold Platt recalibration and exact TreeSHAP attribution.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-1">
              <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                <p className="text-[var(--text-muted)]">Objective / Booster</p>
                <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)]">
                  {card.xgboost_params.objective} · {card.xgboost_params.booster}
                </p>
              </div>
              <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                <p className="text-[var(--text-muted)]">Trees / Max Depth</p>
                <p className="mt-0.5 font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                  {card.xgboost_params.n_estimators} trees · depth {card.xgboost_params.max_depth}
                </p>
              </div>
              <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                <p className="text-[var(--text-muted)]">Shrinkage / L2 (λ)</p>
                <p className="mt-0.5 font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                  η={card.xgboost_params.learning_rate} · λ={card.xgboost_params.reg_lambda}
                </p>
              </div>
              <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                <p className="text-[var(--text-muted)]">Split Gamma / Min H</p>
                <p className="mt-0.5 font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                  γ={card.xgboost_params.gamma} · mcw={card.xgboost_params.min_child_weight}
                </p>
              </div>
              <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                <p className="text-[var(--text-muted)]">Row / Col Subsample</p>
                <p className="mt-0.5 font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                  {card.xgboost_params.subsample} / {card.xgboost_params.colsample_bytree}
                </p>
              </div>
              <div className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
                <p className="text-[var(--text-muted)]">Missing Values</p>
                <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)]">
                  Learned default branch
                </p>
              </div>
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <div>
              <h2 className="font-display text-base font-semibold">Global XGBoost Split-Gain Importance</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Normalized second-order loss reduction across pre-AST predictors (excludes S/I/R, MIC, and zone outcomes).
              </p>
            </div>
            <div className="space-y-2 text-xs">
              {Object.entries(card.feature_importance)
                .slice(0, 7)
                .map(([feat, share]) => (
                  <div key={feat} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[var(--text-secondary)]">
                        {card.feature_labels?.[feat] ?? feat}
                      </span>
                      <span className="font-mono tabular-nums font-medium shrink-0">
                        {(share * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent-teal)]"
                        style={{ width: `${Math.min(100, Math.round(share * 100 * 2.5))}%` }}
                      />
                    </div>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}

      {/* Subgroup Equity & Performance Table (TRIPOD+AI) */}
      {card.subgroup_metrics && card.subgroup_metrics.length > 0 && (
        <Card padding="md" className="space-y-3">
          <div>
            <h2 className="font-display text-base font-semibold">
              TRIPOD+AI Holdout Subgroup Fairness &amp; Performance Audit
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Stratified holdout discrimination across age (&lt;5 vs &ge;5), One Health sectors, non-referral counties, and priority pathogens.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-medium">Subgroup</th>
                  <th className="py-2 px-3 font-medium text-right">Holdout n</th>
                  <th className="py-2 px-3 font-medium text-right">AUROC</th>
                  <th className="py-2 px-3 font-medium text-right">AUPRC</th>
                  <th className="py-2 px-3 font-medium text-right">Sensitivity %</th>
                  <th className="py-2 px-3 font-medium text-right">Specificity %</th>
                  <th className="py-2 pl-3 font-medium text-right">Brier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {card.subgroup_metrics.map((sg) => {
                  const label = sg.group || sg.subgroup || 'Subgroup';
                  return (
                    <tr key={label}>
                      <td className="py-2 pr-3 font-medium">{label}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{sg.n}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{sg.auroc.toFixed(3)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {sg.auprc != null ? sg.auprc.toFixed(3) : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{sg.sensitivity.toFixed(1)}%</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{sg.specificity.toFixed(1)}%</td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums">
                        {sg.brier_score != null ? sg.brier_score.toFixed(4) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Confirmed ML-vs-Lab Discrepancy Audit */}
      {disc && (
        <Card padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">
                Confirmed ML-vs-Lab Discrepancy Audit ({disc.mismatch_count})
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Isolates where the empiric MDR prediction disagreed with confirmed reference laboratory AST outcomes.
              </p>
            </div>
            <Badge
              tone={disc.mismatch_count > 0 ? 'warning' : 'success'}
              label={`${disc.mismatch_count} of ${disc.confirmed_total} confirmed`}
            />
          </div>
          {disc.mismatches.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No ML-vs-Lab outcome discrepancies among confirmed isolates.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-primary)] text-xs">
              {disc.mismatches.map((m) => (
                <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">{m.id}</span>
                      <span className="italic">{m.pathogen}</span>
                      <span className="text-[var(--text-muted)]">({m.county} · {m.antibiotic_tested})</span>
                    </div>
                    <p className="text-[11px] font-mono text-[var(--text-secondary)]">
                      Empiric p={(m.mdr_probability * 100).toFixed(0)}% ({m.mdr_flag ? 'Predicted MDR' : 'Predicted Non-MDR'}) vs Confirmed: <strong>{m.confirmed_mdr ? 'MDR' : 'Non-MDR'}</strong>
                    </p>
                  </div>
                  <Link
                    to={`/history?record=${encodeURIComponent(m.id)}`}
                    className="text-xs font-medium text-[var(--accent-teal-text)] hover:underline"
                  >
                    Inspect Record &rarr;
                  </Link>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Champion vs Challenger Closed-Loop Retraining */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold">
              Champion vs. Challenger Closed-Loop Retraining
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Trains a candidate model incorporating lab-confirmed Kenyan isolates (weighted 3x) alongside the baseline cohort for holdout comparison prior to promotion.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone="neutral"
              label={`Confirmed Kenyan isolates used: ${challenger?.local_confirmed_used ?? 0}`}
            />
            {user?.role === 'admin' && challenger?.has_challenger && challenger.challenger && (
              <Button
                variant="primary"
                size="sm"
                loading={promoteMutation.isPending}
                onClick={() => promoteMutation.mutate(challenger.challenger?.model_id)}
                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Promote Challenger to Active
              </Button>
            )}
          </div>
        </div>

        {disc && (
          <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">Retraining Cohort Readiness</span>
              <span className="font-mono tabular-nums">
                {disc.retrain_readiness.confirmed_count} / {disc.retrain_readiness.target_count} confirmed ({disc.retrain_readiness.pct}%)
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-teal)]"
                style={{ width: `${disc.retrain_readiness.pct}%` }}
              />
            </div>
          </div>
        )}

        {!challenger?.has_challenger || !challenger.challenger ? (
          <EmptyState
            title="No candidate Challenger trained yet"
            description="Admins can click Train Challenger above to evaluate a newly calibrated candidate incorporating verified Kenyan laboratory outcomes."
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge
                tone={(challenger.delta_auroc ?? 0) >= 0 ? 'success' : 'warning'}
                label={`AUROC delta: ${(challenger.delta_auroc ?? 0) >= 0 ? '+' : ''}${((challenger.delta_auroc ?? 0) * 100).toFixed(2)} pp`}
              />
              <Badge
                tone={(challenger.delta_brier ?? 0) <= 0 ? 'success' : 'warning'}
                label={`Brier delta: ${(challenger.delta_brier ?? 0) >= 0 ? '+' : ''}${(challenger.delta_brier ?? 0).toFixed(4)}`}
                icon={<ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              />
              {challenger.promotion_gate && (
                <>
                  <Badge
                    tone={challenger.promotion_gate.passed ? 'success' : 'critical'}
                    label={`Promotion Gate: ${challenger.promotion_gate.passed ? 'PASSED' : 'BLOCKED'}`}
                  />
                  <Badge
                    tone={challenger.promotion_gate.checks.calibration_slope_ok ? 'success' : 'warning'}
                    label={`Slope 0.8–1.2: ${challenger.promotion_gate.checks.calibration_slope_ok ? 'OK' : 'Fail'}`}
                  />
                  <Badge
                    tone={challenger.promotion_gate.checks.auroc_non_inferior ? 'success' : 'warning'}
                    label={`AUROC >= -0.01: ${challenger.promotion_gate.checks.auroc_non_inferior ? 'OK' : 'Fail'}`}
                  />
                  <Badge
                    tone={challenger.promotion_gate.checks.brier_acceptable ? 'success' : 'warning'}
                    label={`Brier <= +0.01: ${challenger.promotion_gate.checks.brier_acceptable ? 'OK' : 'Fail'}`}
                  />
                </>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-medium">Holdout Metric</th>
                    <th className="py-2 px-3 font-medium text-right">
                      Champion ({challenger.champion.model_id})
                    </th>
                    <th className="py-2 pl-3 font-medium text-right">
                      Challenger ({challenger.challenger.model_id})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {[
                    { key: 'auroc', label: 'AUROC', fmt: (v: number) => v.toFixed(4) },
                    { key: 'auprc', label: 'PR-AUC (AUPRC)', fmt: (v: number) => v.toFixed(4) },
                    { key: 'brier_score', label: 'Brier Score (lower is better)', fmt: (v: number) => v.toFixed(4) },
                    { key: 'ece', label: 'Expected Calibration Error (ECE)', fmt: (v: number) => v.toFixed(4) },
                    { key: 'accuracy', label: 'Accuracy %', fmt: (v: number) => `${v.toFixed(1)}%` },
                    { key: 'sensitivity', label: 'Sensitivity %', fmt: (v: number) => `${v.toFixed(1)}%` },
                    { key: 'specificity', label: 'Specificity %', fmt: (v: number) => `${v.toFixed(1)}%` },
                  ].map((row) => {
                    const champVal = challenger.champion.metrics?.[row.key];
                    const chalVal = challenger.challenger?.metrics?.[row.key];
                    return (
                      <tr key={row.key}>
                        <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{row.label}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                          {typeof champVal === 'number' ? row.fmt(champVal) : '—'}
                        </td>
                        <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                          {typeof chalVal === 'number' ? row.fmt(chalVal) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
