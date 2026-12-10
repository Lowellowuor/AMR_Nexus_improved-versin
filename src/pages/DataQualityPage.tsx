import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ClipboardPlus } from 'lucide-react';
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
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Skeleton,
  StatCard,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { CountyMetric, LabReadinessItem } from '@/src/types/amr';

interface DataQualityResponse {
  overall_completeness: number;
  total_n: number;
  empty_sir_pct: number;
  clsi_failure_rate_pct?: number;
  missed_screens_estimate?: number;
  readiness_history_6m?: Array<{
    month: string;
    operational: number;
    low_stock: number;
    stockout: number;
  }>;
  fields: Array<{
    field: string;
    completeness: number;
    valid: number;
    note: string;
  }>;
  counties: CountyMetric[];
  lab_readiness?: LabReadinessItem[];
}

export function DataQualityPage() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const [county, setCounty] = useState(user?.county || 'Nairobi');
  const [facilityName, setFacilityName] = useState('County Referral Micro Lab');
  const [status, setStatus] = useState<'operational' | 'low_stock' | 'stockout'>('operational');
  const [cultureMediaOk, setCultureMediaOk] = useState(true);
  const [missingAgentsText, setMissingAgentsText] = useState('');
  const [notes, setNotes] = useState('');

  const query = useQuery({
    queryKey: ['analytics', 'data_quality'] as const,
    queryFn: () => apiClient.get<DataQualityResponse>(API_ENDPOINTS.analytics.dataQuality),
    staleTime: STALE_TIMES.analytics,
  });

  const readinessMutation = useMutation({
    mutationFn: () =>
      apiClient.post<LabReadinessItem>(API_ENDPOINTS.analytics.labReadiness, {
        county,
        facility_name: facilityName,
        reporting_month: new Date().toISOString().slice(0, 7),
        status,
        culture_media_ok: cultureMediaOk,
        missing_agents: missingAgentsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        notes: notes.trim() || null,
      }),
    onSuccess: () => {
      void rqClient.invalidateQueries({ queryKey: ['analytics'] });
      setNotes('');
      setMissingAgentsText('');
      pushToast({ title: 'Monthly lab reagent check-in saved', tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to save lab readiness check-in.', tone: 'error' });
    },
  });

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        message={isApiError(query.error) ? query.error.message : 'Failed to load data quality metrics.'}
        requestId={isApiError(query.error) ? query.error.requestId : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const data = query.data;
  const readinessList = data.lab_readiness ?? [];
  const readinessHistory = data.readiness_history_6m ?? [];
  const isAnalystOrAdmin = user?.role === 'admin' || user?.role === 'analyst';

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Surveillance Hygiene &amp; Reagent Readiness</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Data Quality &amp; Lab Diagnostic Capacity
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Field-level completeness, CLSI M100 rule flag rates, and 6-month AST disk &amp; reagent stockout tracking.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Overall field completeness" value={`${data.overall_completeness.toFixed(1)}%`} n={data.total_n} />
        <StatCard label="Empty sir_result share" value={`${data.empty_sir_pct.toFixed(1)}%`} n={data.total_n} subtitle="Target: 0.0% (mandatory field)" />
        <StatCard
          label="CLSI rule flag rate"
          value={`${(data.clsi_failure_rate_pct ?? 0).toFixed(1)}%`}
          subtitle="Intrinsic / breakpoint discordance"
        />
        <StatCard
          label="Est. missed screens (30d)"
          value={data.missed_screens_estimate ?? 0}
          subtitle={`${readinessList.filter((r) => r.status !== 'operational').length} impacted site(s)`}
        />
      </div>

      <div className="flex items-start gap-2.5 p-3.5 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Diagnostic Denominator Guardrail:</strong> Counties reporting 0% carbapenem resistance during reagent stockouts are flagged as{' '}
          <em>Diagnostic Blind Spots</em> in Hotspots until disk/media supplies resume.
        </span>
      </div>

      {readinessHistory.length > 0 && (
        <Card padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">6-Month Lab Reagent Continuity</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Monthly count of reporting sites across Operational, Low Stock, and Stockout capacity states.
              </p>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={readinessHistory}>
                <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="month" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} />
                <YAxis stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: palette.tooltipBg,
                    borderColor: palette.tooltipBorder,
                    color: palette.tooltipText,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="operational" name="Operational" stackId="a" fill={palette.successGreen} />
                <Bar dataKey="low_stock" name="Low Stock" stackId="a" fill={palette.warningAmber} />
                <Bar dataKey="stockout" name="Stockout" stackId="a" fill={palette.criticalRed} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {isAnalystOrAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card padding="md" className="space-y-3">
            <h2 className="font-display text-base font-semibold">Completeness by field</h2>
            <div className="divide-y divide-[var(--border-primary)]">
              {data.fields.map((row) => (
                <div key={row.field} className="py-2.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium font-mono">{row.field}</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {row.completeness.toFixed(1)}%
                    </span>
                  </div>
                  <p className="text-[var(--text-muted)]">{row.note}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <h2 className="font-display text-base font-semibold">Completeness by county</h2>
            <div className="divide-y divide-[var(--border-primary)]">
              {data.counties.map((c) => (
                <div key={c.county} className="py-2 flex items-center justify-between text-xs">
                  <span>{c.county} (n={c.isolates_n})</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {c.completeness_rate.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Lab Reagent & Diagnostic Capacity Check-In */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card padding="md" className="lg:col-span-5 space-y-3">
          <div className="flex items-center gap-2">
            <ClipboardPlus className="h-4 w-4 text-[var(--accent-teal-text)]" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold">Monthly Lab Reagent Check-In</h2>
          </div>

          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">County</label>
                <select
                  disabled={Boolean(user?.county)}
                  value={county}
                  onChange={(e) => setCounty(e.target.value)}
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
                <label className="block text-[var(--text-secondary)] mb-1">Reagent Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as typeof status)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                >
                  <option value="operational">Operational (Full AST Panel)</option>
                  <option value="low_stock">Low Stock (Partial Panel)</option>
                  <option value="stockout">Stockout (Diagnostic Blind Spot)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] mb-1">Facility / Lab Name</label>
              <input
                type="text"
                value={facilityName}
                onChange={(e) => setFacilityName(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] mb-1">Out-of-stock Disks / VITEK Cards (comma-separated)</label>
              <input
                type="text"
                placeholder="e.g., Meropenem, Cefoxitin"
                value={missingAgentsText}
                onChange={(e) => setMissingAgentsText(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={cultureMediaOk}
                onChange={(e) => setCultureMediaOk(e.target.checked)}
                className="accent-[var(--accent-teal)]"
              />
              <span>Blood culture bottles &amp; Mueller-Hinton agar in stock</span>
            </label>

            <div>
              <label className="block text-[var(--text-secondary)] mb-1">Notes</label>
              <input
                type="text"
                placeholder="Supply chain ETA or KEMSA requisition ID..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
            </div>

            <Button
              variant="primary"
              size="sm"
              loading={readinessMutation.isPending}
              onClick={() => readinessMutation.mutate()}
            >
              Submit Lab Readiness Status
            </Button>
          </div>
        </Card>

        <Card padding="md" className="lg:col-span-7 space-y-3">
          <h2 className="font-display text-base font-semibold">Facility Reagent &amp; Stockout Register</h2>
          <div className="divide-y divide-[var(--border-primary)] text-xs">
            {readinessList.map((item) => (
              <div key={item.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {item.facility_name} ({item.county})
                  </p>
                  <p className="text-[var(--text-muted)]">
                    Month: {item.reporting_month} · Culture media:{' '}
                    {item.culture_media_ok ? 'Available' : 'Depleted'}
                    {item.missing_agents.length > 0 && ` · Missing: ${item.missing_agents.join(', ')}`}
                  </p>
                  {item.notes && <p className="mt-0.5 text-[var(--text-secondary)]">{item.notes}</p>}
                </div>
                <Badge
                  tone={
                    item.status === 'operational'
                      ? 'success'
                      : item.status === 'low_stock'
                      ? 'warning'
                      : 'critical'
                  }
                  label={
                    item.status === 'operational'
                      ? 'Operational'
                      : item.status === 'low_stock'
                      ? 'Low Stock'
                      : 'Blind Spot (Stockout)'
                  }
                />
              </div>
            ))}
            {readinessList.length === 0 && (
              <p className="py-4 text-[var(--text-muted)] flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[var(--status-success-text)]" aria-hidden="true" />
                <span>No lab reagent check-ins logged yet for the current cycle.</span>
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
