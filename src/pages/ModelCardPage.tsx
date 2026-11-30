import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import {
  CartesianGrid,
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

interface ModelCardResponse {
  model_id: string;
  architecture: string;
  trained_at: string;
  threshold: number;
  borderline_zone: number[];
  training_samples: number;
  validation_samples: number;
  validation_metrics: {
    n: number;
    auroc: number;
    accuracy: number;
    sensitivity: number;
    specificity: number;
    ppv: number;
    npv: number;
    brier_score: number;
  };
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

  const retrainMutation = useMutation({
    mutationFn: () => apiClient.post<{ status: string; model_id: string }>(API_ENDPOINTS.ml.retrain),
    onSuccess: (res) => {
      void rqClient.invalidateQueries({ queryKey: ['ml'] });
      pushToast({ title: `Model ${res.model_id} retrained and calibrated`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to retrain model.', tone: 'error' });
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">ML Governance</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Model Card & Live Model Health
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Active {card.architecture} metadata, live performance from lab-confirmed outcomes, calibration, and 5-dimension PSI drift monitoring.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info" label={`Active Model: ${card.model_id}`} />
          {user?.role === 'admin' && (
            <Button
              variant="secondary"
              size="sm"
              loading={retrainMutation.isPending}
              onClick={() => retrainMutation.mutate()}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Retrain & calibrate
            </Button>
          )}
        </div>
      </div>

      {/* Model Card Metadata */}
      <Card padding="md" className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div>
          <p className="text-[var(--text-muted)]">Intended Use</p>
          <p className="mt-1 text-[var(--text-primary)]">{card.intended_use}</p>
          <p className="mt-1 text-[11px] font-mono text-[var(--text-muted)]">
            Trained on n={card.training_samples} · Holdout n={card.validation_samples} (AUROC {card.validation_metrics.auroc})
          </p>
        </div>
        <div>
          <p className="text-[var(--text-muted)]">Threshold & Fallback Policy</p>
          <p className="mt-1 text-[var(--text-primary)]">
            MDR Flag threshold = {card.threshold.toFixed(2)}; Borderline zone = {card.borderline_zone[0]}–{card.borderline_zone[1]}. Deterministic rule-based fallback activates automatically if ML scoring is unavailable.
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
    </div>
  );
}
