import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { AlertTriangle, FlaskConical, ShieldAlert } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Badge,
  Card,
  ConfidenceInterval,
  DeltaPill,
  ErrorState,
  LoadingSkeleton,
} from '@/src/design-system/primitives';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { ComparePeriodsResponse, SectorType } from '@/src/types/amr';

const PERIOD_OPTIONS = [
  { id: 'latest_month', label: 'Latest Month (2026-11)' },
  { id: 'recent_3m', label: 'Recent 3 Months (Sep–Nov)' },
  { id: 'prior_3m', label: 'Prior 3 Months (Jun–Aug)' },
  { id: 'all', label: 'Full 6-Month Window' },
] as const;

export function ComparePage() {
  const { theme } = useTheme();
  const palette = getChartTheme(theme);

  const [mode, setMode] = useState<'counties' | 'periods'>('counties');
  const [scopeA, setScopeA] = useState('Nairobi');
  const [scopeB, setScopeB] = useState('Kisumu');
  const [periodA, setPeriodA] = useState<'recent_3m' | 'prior_3m' | 'latest_month' | 'all'>('recent_3m');
  const [periodB, setPeriodB] = useState<'recent_3m' | 'prior_3m' | 'latest_month' | 'all'>('prior_3m');
  const [sector, setSector] = useState<'all' | SectorType>('all');
  const [origin, setOrigin] = useState<'all' | 'hospital' | 'community'>('all');
  const [deduplicate, setDeduplicate] = useState<boolean>(true);

  const params = useMemo(
    () => ({
      mode,
      scope_a: scopeA,
      scope_b: scopeB,
      period_a: periodA,
      period_b: periodB,
      sector,
      origin,
      deduplicate: deduplicate ? 'true' : 'false',
    }),
    [mode, scopeA, scopeB, periodA, periodB, sector, origin, deduplicate]
  );

  const compareQuery = useQuery({
    queryKey: ['analytics', 'compare_periods', params] as const,
    queryFn: () =>
      apiClient.get<ComparePeriodsResponse>(API_ENDPOINTS.analytics.comparePeriods, {
        params,
      }),
    staleTime: STALE_TIMES.analytics,
  });

  if (compareQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={3} />;
  }

  if (compareQuery.isError || !compareQuery.data) {
    return (
      <ErrorState
        message={isApiError(compareQuery.error) ? compareQuery.error.message : 'Failed to load cohort comparison.'}
        onRetry={() => void compareQuery.refetch()}
      />
    );
  }

  const {
    counties,
    scope_a: metricA,
    scope_b: metricB,
    delta_pp: deltaPp,
    diff_ci: diffCi,
    case_mix_adjusted: mhOr,
    phenotype_deltas: phenotypeDeltas = [],
    aware_delta: awareDelta,
    min_n_warning: minNWarning,
    intensity_warning: intensityWarning,
    blind_spot_warning: blindSpotWarning,
    definition_note: definitionNote,
  } = compareQuery.data;

  const labelA = metricA.label || metricA.county;
  const labelB = metricB.label || metricB.county;

  const classChartData = phenotypeDeltas.map((pd) => ({
    antibiotic_class: pd.antibiotic_class.replace('3rd Gen Cephalosporin', '3GC'),
    cohortA: pd.rate_a,
    cohortB: pd.rate_b,
  }));

  const selectClass =
    'mt-1.5 w-full min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">
            Comparative Epidemiology · Newcombe-Wilson CI · Mantel-Haenszel OR · BH FDR
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Compare Scopes &amp; Periods
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Compare counties, national baselines, or surveillance time periods with sector-stratified odds ratios and Benjamini-Hochberg FDR control.
          </p>
        </div>

        {/* Mode switcher */}
        <div
          className="inline-flex rounded-[var(--radius-btn)] border border-[var(--border-secondary)] overflow-hidden text-xs"
          role="group"
          aria-label="Comparison mode"
        >
          <button
            type="button"
            onClick={() => setMode('counties')}
            aria-pressed={mode === 'counties'}
            className={`px-3 py-2 cursor-pointer transition-colors ${
              mode === 'counties'
                ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] font-medium'
                : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
            }`}
          >
            Counties / National
          </button>
          <button
            type="button"
            onClick={() => setMode('periods')}
            aria-pressed={mode === 'periods'}
            className={`px-3 py-2 cursor-pointer transition-colors ${
              mode === 'periods'
                ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] font-medium'
                : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
            }`}
          >
            Time Periods (Same Scope)
          </button>
        </div>
      </div>

      {/* Cohort Selectors & Stratification Filters */}
      <Card padding="md" className="space-y-4">
        {mode === 'counties' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="scope-a" className="block text-xs font-medium text-[var(--text-secondary)]">
                Cohort / Scope A
              </label>
              <select
                id="scope-a"
                value={scopeA}
                onChange={(e) => setScopeA(e.target.value)}
                className={selectClass}
              >
                {counties.map((c) => (
                  <option key={c.county} value={c.county}>
                    {c.county === 'NATIONAL' ? 'NATIONAL (All Counties Aggregate)' : c.county}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="scope-b" className="block text-xs font-medium text-[var(--text-secondary)]">
                Cohort / Scope B (Reference)
              </label>
              <select
                id="scope-b"
                value={scopeB}
                onChange={(e) => setScopeB(e.target.value)}
                className={selectClass}
              >
                {counties.map((c) => (
                  <option key={c.county} value={c.county}>
                    {c.county === 'NATIONAL' ? 'NATIONAL (All Counties Aggregate)' : c.county}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="period-scope" className="block text-xs font-medium text-[var(--text-secondary)]">
                Target County / National Scope
              </label>
              <select
                id="period-scope"
                value={scopeA}
                onChange={(e) => setScopeA(e.target.value)}
                className={selectClass}
              >
                {counties.map((c) => (
                  <option key={c.county} value={c.county}>
                    {c.county === 'NATIONAL' ? 'NATIONAL (All Counties)' : c.county}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="period-a" className="block text-xs font-medium text-[var(--text-secondary)]">
                Target Window (A)
              </label>
              <select
                id="period-a"
                value={periodA}
                onChange={(e) => setPeriodA(e.target.value as typeof periodA)}
                className={selectClass}
              >
                {PERIOD_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="period-b" className="block text-xs font-medium text-[var(--text-secondary)]">
                Reference Window (B)
              </label>
              <select
                id="period-b"
                value={periodB}
                onChange={(e) => setPeriodB(e.target.value as typeof periodB)}
                className={selectClass}
              >
                {PERIOD_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-primary)] text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter comparison by One Health sector"
              value={sector}
              onChange={(e) => setSector(e.target.value as 'all' | SectorType)}
              className="min-h-[34px] px-2.5 py-1 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="all">Sector: All Pillars</option>
              <option value="Human">Human Clinical</option>
              <option value="Animal">Animal Health</option>
              <option value="Environment">Environment</option>
            </select>

            <select
              aria-label="Filter comparison by infection origin"
              value={origin}
              onChange={(e) => setOrigin(e.target.value as 'all' | 'hospital' | 'community')}
              className="min-h-[34px] px-2.5 py-1 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="all">Origin: All Settings</option>
              <option value="hospital">Hospital-origin (&gt;48h)</option>
              <option value="community">Community-origin (&le;48h)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setDeduplicate((d) => !d)}
            aria-pressed={deduplicate}
            className={`px-2.5 py-1.5 rounded-[var(--radius-btn)] border cursor-pointer transition-colors ${
              deduplicate
                ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] border-[var(--accent-teal-border)] font-medium'
                : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-secondary)]'
            }`}
          >
            CLSI M39 First-Isolate: {deduplicate ? 'On' : 'Off'}
          </button>
        </div>
      </Card>

      {/* Diagnostic & Epidemiological Caution Banners */}
      {(blindSpotWarning || minNWarning || intensityWarning) && (
        <div className="space-y-2">
          {blindSpotWarning && (
            <div
              role="note"
              className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-xs"
            >
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{blindSpotWarning}</span>
            </div>
          )}
          {(minNWarning || intensityWarning) && (
            <div
              role="note"
              className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                {minNWarning && <p>{minNWarning}</p>}
                {intensityWarning && <p>{intensityWarning}</p>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Headline Statistical Comparison + Mantel-Haenszel Case-Mix OR */}
      <Card padding="lg" className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-primary)] pb-4">
          <div>
            <p className="text-xs text-[var(--text-muted)]">
              Head-to-head MDR difference ({labelA} vs {labelB})
            </p>
            <h2 className="mt-1 font-display text-xl font-semibold tabular-nums">
              {deltaPp >= 0 ? '+' : ''}{deltaPp.toFixed(1)} percentage points
            </h2>
            {diffCi && (
              <p className="mt-1 text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                Newcombe 95% CI [{diffCi.ci_low_pp >= 0 ? '+' : ''}{diffCi.ci_low_pp} pp, {diffCi.ci_high_pp >= 0 ? '+' : ''}{diffCi.ci_high_pp} pp] · p={diffCi.p_value.toFixed(4)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {diffCi && !diffCi.statistically_distinguishable ? (
              <Badge tone="neutral" label="Indistinguishable from chance" />
            ) : (
              <Badge tone="info" label="Statistically distinguishable" />
            )}
            <DeltaPill deltaPp={deltaPp} contextLabel={`vs ${labelB}`} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Cohort A */}
          <div className="p-4 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold">{labelA}</h3>
              {metricA.readiness_status && metricA.readiness_status !== 'operational' && (
                <Badge tone="critical" label={metricA.readiness_status.replace('_', ' ')} />
              )}
            </div>
            <ConfidenceInterval rate={metricA.mdr_rate} low={metricA.ci_low} high={metricA.ci_high} n={metricA.isolates_n} />
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              Completeness: {metricA.completeness_rate}% · Hotspot: {metricA.hotspot_class}
              {metricA.cultures_per_1000_admissions != null
                ? ` · ${metricA.cultures_per_1000_admissions.toFixed(1)} cultures/1k adm`
                : ''}
            </p>
            {metricA.missing_agents && metricA.missing_agents.length > 0 && (
              <p className="text-[11px] text-[var(--status-critical-text)]">
                Missing AST disks: {metricA.missing_agents.join(', ')}
              </p>
            )}
          </div>

          {/* Cohort B */}
          <div className="p-4 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold">{labelB}</h3>
              {metricB.readiness_status && metricB.readiness_status !== 'operational' && (
                <Badge tone="critical" label={metricB.readiness_status.replace('_', ' ')} />
              )}
            </div>
            <ConfidenceInterval rate={metricB.mdr_rate} low={metricB.ci_low} high={metricB.ci_high} n={metricB.isolates_n} />
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              Completeness: {metricB.completeness_rate}% · Hotspot: {metricB.hotspot_class}
              {metricB.cultures_per_1000_admissions != null
                ? ` · ${metricB.cultures_per_1000_admissions.toFixed(1)} cultures/1k adm`
                : ''}
            </p>
            {metricB.missing_agents && metricB.missing_agents.length > 0 && (
              <p className="text-[11px] text-[var(--status-critical-text)]">
                Missing AST disks: {metricB.missing_agents.join(', ')}
              </p>
            )}
          </div>

          {/* Mantel-Haenszel Case-Mix Adjusted OR */}
          {mhOr && (
            <div className="p-4 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold">Sector-Adjusted Odds Ratio</h3>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">{mhOr.strata_count} strata</span>
              </div>
              <p className="font-display text-xl font-semibold font-mono tabular-nums">
                OR {mhOr.adjusted_or.toFixed(2)}{' '}
                <span className="text-xs font-normal text-[var(--text-secondary)]">
                  (95% CI {mhOr.ci_low.toFixed(2)}–{mhOr.ci_high.toFixed(2)})
                </span>
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">{mhOr.note}</p>
            </div>
          )}
        </div>
      </Card>

      {/* Class-Level Resistance Delta Matrix & Side-by-Side Visualization */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card padding="md" className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold">Antibiotic-Class Resistance Deltas (FDR Controlled)</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Benjamini-Hochberg false discovery rate q-values across sentinel drug classes
              </p>
            </div>
          </div>

          <div className="overflow-x-auto border border-[var(--border-primary)] rounded-[var(--radius-card)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-tertiary)] text-[var(--text-secondary)]">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Antibiotic Class</th>
                  <th className="px-3 py-2.5 font-medium text-right">{labelA}</th>
                  <th className="px-3 py-2.5 font-medium text-right">{labelB}</th>
                  <th className="px-3 py-2.5 font-medium text-right">Delta (pp)</th>
                  <th className="px-3 py-2.5 font-medium text-right">BH FDR q</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)] font-mono tabular-nums">
                {phenotypeDeltas.map((pd) => (
                  <tr key={pd.antibiotic_class} className="hover:bg-[var(--bg-tertiary)]/50">
                    <td className="px-3 py-2.5 font-sans font-medium text-[var(--text-primary)]">
                      {pd.antibiotic_class}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {pd.rate_a.toFixed(1)}% <span className="text-[var(--text-muted)]">({pd.n_a})</span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {pd.rate_b.toFixed(1)}% <span className="text-[var(--text-muted)]">({pd.n_b})</span>
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-semibold ${
                        pd.delta_pp > 0
                          ? 'text-[var(--status-critical-text)]'
                          : pd.delta_pp < 0
                            ? 'text-[var(--status-success-text)]'
                            : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {pd.delta_pp >= 0 ? '+' : ''}{pd.delta_pp.toFixed(1)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <span className={pd.significant ? 'font-semibold text-[var(--status-critical-text)]' : 'text-[var(--text-muted)]'}>
                        {pd.fdr_q_value.toFixed(4)}{pd.significant ? ' *' : ''}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {definitionNote && (
            <p className="text-[11px] text-[var(--text-muted)]">{definitionNote}</p>
          )}
        </Card>

        <Card padding="md" className="lg:col-span-5 space-y-4">
          <div>
            <h2 className="font-display text-sm font-semibold">Class Resistance Comparison &amp; AWaRe Mix</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Side-by-side non-susceptibility across key classes
            </p>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classChartData}>
                <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="antibiotic_class" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 10 }} />
                <YAxis domain={[0, 100]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 10 }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: palette.tooltipBg,
                    borderColor: palette.tooltipBorder,
                    color: palette.tooltipText,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="cohortA" name={labelA} fill={palette.primaryTeal} radius={[3, 3, 0, 0]} />
                <Bar dataKey="cohortB" name={labelB} fill={palette.infoBlue} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {awareDelta && (
            <div className="pt-3 border-t border-[var(--border-primary)] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <FlaskConical className="h-3.5 w-3.5 text-[var(--accent-teal-text)]" aria-hidden="true" />
                  WHO AWaRe Access Share Delta
                </span>
                <span className="font-mono tabular-nums font-semibold">
                  {awareDelta.access_delta_pp >= 0 ? '+' : ''}{awareDelta.access_delta_pp.toFixed(1)} pp
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                <div className="p-2.5 rounded bg-[var(--bg-primary)] border border-[var(--border-primary)]">
                  <p className="font-sans text-[11px] text-[var(--text-muted)] truncate">{labelA}</p>
                  <p className="mt-0.5 text-[var(--status-success-text)]">Access {awareDelta.a.access}%</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Watch {awareDelta.a.watch}% · Res {awareDelta.a.reserve}%</p>
                </div>
                <div className="p-2.5 rounded bg-[var(--bg-primary)] border border-[var(--border-primary)]">
                  <p className="font-sans text-[11px] text-[var(--text-muted)] truncate">{labelB}</p>
                  <p className="mt-0.5 text-[var(--status-success-text)]">Access {awareDelta.b.access}%</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Watch {awareDelta.b.watch}% · Res {awareDelta.b.reserve}%</p>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
