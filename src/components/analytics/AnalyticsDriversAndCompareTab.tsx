import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import {
  Card,
  ConfidenceInterval,
  DeltaPill,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/src/design-system/primitives';
import { getChartTheme } from '@/src/lib/chartTheme';
import { STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type {
  ComparePeriodsResponse,
  CountyMetric,
  DashboardSummaryResponse,
  RootCauseDriver,
} from '@/src/types/amr';

interface AmuCorrelationResponse {
  points: Array<{ county: string; dddPer1000: number; mdrRate: number; sector: string }>;
  total_n: number;
  pair?: string;
  x_label?: string;
  y_label?: string;
  aware_shares: { access: number; watch: number; reserve: number };
  aware_proxy_comparison?: {
    pharmacy_ddd_access_pct: number;
    isolate_ast_access_pct: number;
    gap_pp: number;
  } | null;
  under_culturing_alert?: string | null;
  pearson_r: number | null;
  spearman?: { rho: number | null; ci_low: number | null; ci_high: number | null; n: number } | null;
  ecological_note?: string;
  who_target_access_pct?: number;
}

export function AnalyticsDriversSection({
  summary,
  county,
  sector,
  pathogen,
  windowParam,
}: {
  summary: DashboardSummaryResponse;
  county: string;
  sector: string;
  pathogen: string;
  windowParam: 'all' | '30d' | '90d' | '180d';
}) {
  const { theme } = useTheme();
  const palette = getChartTheme(theme);
  const [amuPair, setAmuPair] = useState<'overall' | '3gc_esbl' | 'carbapenem_cre' | 'fq_fqr' | 'lag_1q'>('overall');

  const amuQuery = useQuery({
    queryKey: ['analytics', 'amu', county, sector, windowParam, amuPair] as const,
    queryFn: () =>
      apiClient.get<AmuCorrelationResponse>(API_ENDPOINTS.analytics.amu, {
        params: {
          ...(county ? { county } : {}),
          sector: sector || 'all',
          window: windowParam === '180d' ? 'all' : windowParam,
          pair: amuPair,
        },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const rootCausesQuery = useQuery({
    queryKey: ['analytics', 'root_causes', sector, pathogen] as const,
    queryFn: () =>
      apiClient.get<{ items: RootCauseDriver[] }>(API_ENDPOINTS.analytics.rootCauses, {
        params: {
          sector: sector || 'all',
          pathogen: pathogen || 'all',
        },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const priorityPhenotypes = summary.priority_phenotypes ?? [];
  const amu = amuQuery.data;
  const drivers = rootCausesQuery.data?.items ?? [];

  const tooltipStyle = {
    backgroundColor: palette.tooltipBg,
    borderColor: palette.tooltipBorder,
    color: palette.tooltipText,
    borderRadius: 12,
    fontSize: 12,
  };

  return (
    <div className="space-y-5">
      {/* 8/4 WHO BPPL 2024 Priority Phenotypes & AWaRe Exposure */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card padding="lg" className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                WHO BPPL 2024 Priority Phenotypes
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Phenotype surveillance indicators with 95% Wilson bounds (CRPA classified High per 2024 update).
              </p>
            </div>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {priorityPhenotypes.length} active
            </span>
          </div>

          {priorityPhenotypes.length === 0 ? (
            <EmptyState
              title="No priority phenotypes in filter"
              description="Broaden the cohort filter to inspect CRAB, 3GC-R, CRE, MRSA, and CRPA rates."
            />
          ) : (
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-[var(--text-muted)] border-b border-[var(--border-primary)]">
                    <th className="text-left font-medium px-2.5 py-2.5">Code</th>
                    <th className="text-left font-medium px-2.5 py-2.5">Priority phenotype</th>
                    <th className="text-left font-medium px-2.5 py-2.5">WHO tier</th>
                    <th className="text-right font-medium px-2.5 py-2.5">Prevalence (95% CI)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {priorityPhenotypes.map((pp) => {
                    const tier = pp.tier ?? pp.who_tier ?? 'High';
                    const pct = pp.pct ?? pp.rate ?? 0;
                    const n = pp.n ?? pp.tested_n ?? 0;
                    const resN = Math.round((pct / 100) * n);
                    const ci = wilsonInterval(resN, n);
                    return (
                      <tr key={pp.code} className="hover:bg-[var(--bg-tertiary)]/70 transition-colors">
                        <td className="px-2.5 py-3 font-mono font-semibold text-[var(--text-primary)]">{pp.code}</td>
                        <td className="px-2.5 py-3 text-[var(--text-primary)]">{pp.label}</td>
                        <td className="px-2.5 py-3">
                          <span
                            className={
                              tier === 'Critical'
                                ? 'font-medium text-[var(--status-critical-text)]'
                                : 'font-medium text-[var(--status-warning-text)]'
                            }
                          >
                            {tier}
                          </span>
                        </td>
                        <td className="px-2.5 py-3 text-right">
                          <ConfidenceInterval rate={pct} low={ci.low} high={ci.high} n={n} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card padding="lg" className="lg:col-span-4 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              AWaRe Exposure
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              UNGA 2024 benchmark: &ge;70% Access share.
            </p>
          </div>

          <div className="space-y-3.5 text-xs">
            {[
              {
                label: 'Access',
                pct: amu?.aware_shares?.access ?? summary.aware_consumption.accessPct,
                barStyle: { backgroundColor: palette.primaryTeal },
                showTarget: true,
              },
              {
                label: 'Watch',
                pct: amu?.aware_shares?.watch ?? summary.aware_consumption.watchPct,
                barStyle: { backgroundColor: palette.warningAmber },
                showTarget: false,
              },
              {
                label: 'Reserve',
                pct: amu?.aware_shares?.reserve ?? summary.aware_consumption.reservePct,
                barStyle: { backgroundColor: palette.criticalRed },
                showTarget: false,
              },
            ].map((row) => (
              <div key={row.label} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--text-primary)]">{row.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                    {row.pct.toFixed(1)}%
                  </span>
                </div>
                <div className="relative h-2.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, row.pct)}%`, ...row.barStyle }}
                  />
                  {row.showTarget && (
                    <span
                      aria-hidden="true"
                      title="70% UNGA target"
                      className="absolute top-0 bottom-0 w-0.5 bg-[var(--text-primary)]/70"
                      style={{ left: '70%' }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>

          {amu?.aware_proxy_comparison && (
            <div className="pt-3 border-t border-[var(--border-primary)] text-xs space-y-1.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Pharmacy ATC/DDD Access</span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {amu.aware_proxy_comparison.pharmacy_ddd_access_pct}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Diagnostic AST Access</span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {amu.aware_proxy_comparison.isolate_ast_access_pct}%
                </span>
              </div>
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>Proxy gap</span>
                <span className="font-mono">{amu.aware_proxy_comparison.gap_pp} pp</span>
              </div>
            </div>
          )}

          {amu?.under_culturing_alert && (
            <p className="pt-2 border-t border-[var(--border-primary)] text-xs text-[var(--status-warning-text)]">
              {amu.under_culturing_alert}
            </p>
          )}
        </Card>
      </div>

      {/* AMU Correlation + Risk Drivers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                AMU Consumption vs Resistance
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Ecological Spearman correlation between DDD/1,000 and MDR %.
              </p>
            </div>
            <select
              aria-label="Select AMU drug-bug pair"
              value={amuPair}
              onChange={(e) => setAmuPair(e.target.value as typeof amuPair)}
              className="min-h-[34px] px-3 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full cursor-pointer"
            >
              <option value="overall">Total DDD vs Overall MDR</option>
              <option value="3gc_esbl">3GC DDD vs ESBL / 3GC-R</option>
              <option value="carbapenem_cre">Carbapenem DDD vs CRE / CRAB</option>
              <option value="fq_fqr">Fluoroquinolone DDD vs FQ-R</option>
              <option value="lag_1q">Lagged -1Q DDD vs Current MDR</option>
            </select>
          </div>

          {amuQuery.isLoading ? (
            <LoadingSkeleton variant="card" count={1} />
          ) : amuQuery.isError ? (
            <ErrorState
              message={isApiError(amuQuery.error) ? amuQuery.error.message : 'Failed to load AMU correlation.'}
              onRetry={() => void amuQuery.refetch()}
            />
          ) : !amu || amu.points.length === 0 ? (
            <EmptyState
              title="No AMU correlation points"
              description="At least 3 reporting cohorts with DDD records are required for ecological correlation."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)] tabular-nums">
                <span>
                  Spearman rho:{' '}
                  <strong className="font-mono text-[var(--text-primary)]">
                    {amu.spearman?.rho !== null && amu.spearman?.rho !== undefined ? amu.spearman.rho.toFixed(2) : 'N/A'}
                  </strong>
                </span>
                {amu.spearman?.ci_low !== null && amu.spearman?.ci_low !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      95% CI [{amu.spearman.ci_low.toFixed(2)}, {amu.spearman.ci_high?.toFixed(2)}]
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono">n={amu.points.length} cohorts</span>
              </div>

              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart>
                    <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      dataKey="dddPer1000"
                      name={amu.x_label || 'DDD/1,000'}
                      stroke={palette.axisStroke}
                      tick={{ fill: palette.tickText, fontSize: 11 }}
                    />
                    <YAxis
                      type="number"
                      dataKey="mdrRate"
                      name={amu.y_label || 'Resistance %'}
                      unit="%"
                      stroke={palette.axisStroke}
                      tick={{ fill: palette.tickText, fontSize: 11 }}
                    />
                    <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={tooltipStyle} />
                    <Scatter name="Reporting Cohort" data={amu.points} fill={palette.primaryTeal} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              {amu.ecological_note && (
                <p className="text-[11px] text-[var(--text-muted)]">{amu.ecological_note}</p>
              )}
            </>
          )}
        </Card>

        <Card padding="lg" className="space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Risk Drivers (Mantel-Haenszel aOR)
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Ward-stratified adjusted odds ratios and Population Attributable Fraction (PAF %).
            </p>
          </div>

          {rootCausesQuery.isLoading ? (
            <LoadingSkeleton variant="table" count={4} />
          ) : rootCausesQuery.isError ? (
            <ErrorState
              message={isApiError(rootCausesQuery.error) ? rootCausesQuery.error.message : 'Failed to load risk drivers.'}
              onRetry={() => void rootCausesQuery.refetch()}
            />
          ) : drivers.length === 0 ? (
            <EmptyState
              title="No risk-driver records"
              description="Risk factor associations will appear once clinical exposure metadata is captured."
            />
          ) : (
            <div className="divide-y divide-[var(--border-primary)] border-t border-[var(--border-primary)]">
              {drivers.map((drv) => {
                const expRate = drv.total_with > 0 ? (drv.mdr_with_count / drv.total_with) * 100 : 0;
                const unexpRate = drv.total_without > 0 ? (drv.mdr_without_count / drv.total_without) * 100 : 0;
                return (
                  <div key={drv.id} className="py-3 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">{drv.name}</span>
                      <span className="font-mono tabular-nums font-medium text-[var(--status-warning-text)]">
                        aOR {(drv.adjusted_or ?? 1).toFixed(2)} [{(drv.ci_low ?? 0).toFixed(2)}–{(drv.ci_high ?? 0).toFixed(2)}] · PAF {(drv.paf_pct ?? 0).toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)]">{drv.description}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      <span>Exposed: {expRate.toFixed(1)}% ({drv.mdr_with_count}/{drv.total_with})</span>
                      <span aria-hidden="true">·</span>
                      <span>Unexposed: {unexpRate.toFixed(1)}% ({drv.mdr_without_count}/{drv.total_without})</span>
                      <span aria-hidden="true">·</span>
                      <span>Missing: {(drv.missing_pct ?? 0).toFixed(1)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function AnalyticsHeadToHeadSection({
  counties,
  defaultScopeA,
  sector,
  origin,
  deduplicate,
  lockedCounty,
}: {
  counties: CountyMetric[];
  defaultScopeA: string;
  sector: string;
  origin: 'all' | 'hospital' | 'community';
  deduplicate: boolean;
  lockedCounty?: string;
}) {
  const { theme } = useTheme();
  const palette = getChartTheme(theme);

  const [mode, setMode] = useState<'counties' | 'periods'>('counties');
  const [scopeA, setScopeA] = useState(lockedCounty || defaultScopeA || 'Nairobi');
  const [scopeB, setScopeB] = useState(defaultScopeA === 'Kisumu' ? 'Mombasa' : 'Kisumu');

  const compareQuery = useQuery({
    queryKey: ['analytics', 'compare_inline', mode, scopeA, scopeB, sector, origin, deduplicate] as const,
    queryFn: () =>
      apiClient.get<ComparePeriodsResponse>(API_ENDPOINTS.analytics.comparePeriods, {
        params: {
          mode,
          scope_a: scopeA,
          scope_b: scopeB,
          period_a: 'recent_3m',
          period_b: 'prior_3m',
          sector: sector || 'all',
          origin,
          deduplicate: deduplicate ? 'true' : 'false',
        },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const funnelPoints = useMemo(
    () =>
      counties
        .filter((c) => (c.isolates_n ?? 0) > 0 && !c.small_cell_suppressed)
        .map((c) => ({
          county: c.county,
          isolates_n: c.isolates_n,
          mdr_rate: c.mdr_rate,
          eb_shrunk_rate: c.eb_shrunk_rate ?? c.mdr_rate,
          hotspot_class: c.hotspot_class,
        })),
    [counties]
  );

  const tooltipStyle = {
    backgroundColor: palette.tooltipBg,
    borderColor: palette.tooltipBorder,
    color: palette.tooltipText,
    borderRadius: 12,
    fontSize: 12,
  };

  const cmp = compareQuery.data;

  return (
    <div className="space-y-5">
      {/* Head-to-Head Cohort Comparator */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Cohort Comparator
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Side-by-side comparison with Newcombe difference bounds and Mantel-Haenszel case-mix adjustment.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[var(--bg-tertiary)] rounded-full">
              <button
                type="button"
                onClick={() => setMode('counties')}
                className={`px-3 py-1 text-xs rounded-full cursor-pointer transition-colors ${
                  mode === 'counties'
                    ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                County vs county
              </button>
              <button
                type="button"
                onClick={() => setMode('periods')}
                className={`px-3 py-1 text-xs rounded-full cursor-pointer transition-colors ${
                  mode === 'periods'
                    ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Recent 3m vs prior 3m
              </button>
            </div>

            {!lockedCounty && (
              <select
                aria-label="Cohort A"
                value={scopeA}
                onChange={(e) => setScopeA(e.target.value)}
                className="min-h-[34px] px-3 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full cursor-pointer"
              >
                <option value="NATIONAL">NATIONAL</option>
                {KENYA_COUNTIES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}

            {mode === 'counties' && (
              <select
                aria-label="Cohort B"
                value={scopeB}
                onChange={(e) => setScopeB(e.target.value)}
                className="min-h-[34px] px-3 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-full cursor-pointer"
              >
                <option value="NATIONAL">NATIONAL</option>
                {KENYA_COUNTIES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {compareQuery.isLoading ? (
          <LoadingSkeleton variant="card" count={1} />
        ) : compareQuery.isError || !cmp ? (
          <ErrorState
            message={isApiError(compareQuery.error) ? compareQuery.error.message : 'Failed to run cohort comparison.'}
            onRetry={() => void compareQuery.refetch()}
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--border-primary)] border-y border-[var(--border-primary)]">
              <div className="py-3.5 md:pr-4 space-y-1">
                <p className="text-xs text-[var(--text-muted)]">Cohort A · {cmp.scope_a.label || cmp.scope_a.county}</p>
                <ConfidenceInterval
                  rate={cmp.scope_a.mdr_rate}
                  low={cmp.scope_a.ci_low}
                  high={cmp.scope_a.ci_high}
                  n={cmp.scope_a.isolates_n}
                />
              </div>
              <div className="py-3.5 md:px-4 space-y-1">
                <p className="text-xs text-[var(--text-muted)]">Cohort B · {cmp.scope_b.label || cmp.scope_b.county}</p>
                <ConfidenceInterval
                  rate={cmp.scope_b.mdr_rate}
                  low={cmp.scope_b.ci_low}
                  high={cmp.scope_b.ci_high}
                  n={cmp.scope_b.isolates_n}
                />
              </div>
              <div className="py-3.5 md:pl-4 space-y-1">
                <p className="text-xs text-[var(--text-muted)]">Difference &amp; case-mix aOR</p>
                <DeltaPill
                  deltaPp={cmp.delta_pp}
                  contextLabel={`95% CI [${cmp.diff_ci.ci_low_pp.toFixed(1)}, ${cmp.diff_ci.ci_high_pp.toFixed(1)}] pp`}
                />
                {cmp.case_mix_adjusted && (
                  <p className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                    MH aOR {cmp.case_mix_adjusted.adjusted_or.toFixed(2)} [{cmp.case_mix_adjusted.ci_low.toFixed(2)}–{cmp.case_mix_adjusted.ci_high.toFixed(2)}] · p={cmp.diff_ci.p_value.toFixed(3)}
                  </p>
                )}
              </div>
            </div>

            {(cmp.min_n_warning || cmp.intensity_warning || cmp.blind_spot_warning) && (
              <div className="space-y-1 text-xs text-[var(--status-warning-text)]">
                {cmp.min_n_warning && <p>{cmp.min_n_warning}</p>}
                {cmp.intensity_warning && <p>{cmp.intensity_warning}</p>}
                {cmp.blind_spot_warning && <p>{cmp.blind_spot_warning}</p>}
              </div>
            )}

            {cmp.phenotype_deltas && cmp.phenotype_deltas.length > 0 && (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cmp.phenotype_deltas}>
                    <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="antibiotic_class" stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 10 }} />
                    <YAxis domain={[0, 100]} stroke={palette.axisStroke} tick={{ fill: palette.tickText, fontSize: 11 }} unit="%" />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="rate_a" name={cmp.scope_a.label || cmp.scope_a.county} fill={palette.primaryTeal} radius={[6, 6, 0, 0]} />
                    <Bar dataKey="rate_b" name={cmp.scope_b.label || cmp.scope_b.county} fill={palette.infoBlue} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Volume vs MDR Burden Funnel */}
      <Card padding="lg" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Volume vs MDR Burden Funnel
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Separates high-volume hotspots from small-denominator noise (n=30 caution, 40.7% baseline, 44.0% EWS trigger).
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
            {funnelPoints.length} counties plotted
          </span>
        </div>

        {funnelPoints.length === 0 ? (
          <EmptyState
            title="No counties to plot"
            description="Adjust filters to inspect county isolate denominators vs MDR prevalence."
          />
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid stroke={palette.gridStroke} strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="isolates_n"
                  name="Isolates (n)"
                  stroke={palette.axisStroke}
                  tick={{ fill: palette.tickText, fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="mdr_rate"
                  name="MDR Rate"
                  unit="%"
                  domain={[0, 'auto']}
                  stroke={palette.axisStroke}
                  tick={{ fill: palette.tickText, fontSize: 11 }}
                />
                <ZAxis type="number" dataKey="eb_shrunk_rate" range={[60, 260]} name="EB-Shrunk %" />
                <ReferenceLine x={30} stroke={palette.warningAmber} strokeDasharray="4 4" label={{ value: 'n=30 caution', fill: palette.warningAmber, fontSize: 10 }} />
                <ReferenceLine y={40.7} stroke={palette.primaryTeal} strokeDasharray="3 3" label={{ value: '40.7% baseline', fill: palette.primaryTeal, fontSize: 10 }} />
                <ReferenceLine y={44.0} stroke={palette.criticalRed} strokeDasharray="4 4" label={{ value: '44.0% EWS', fill: palette.criticalRed, fontSize: 10 }} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  formatter={(value: unknown, name: unknown) => [
                    typeof value === 'number' ? value.toFixed(1) : String(value),
                    String(name),
                  ]}
                  contentStyle={tooltipStyle}
                />
                <Scatter name="County Cohort" data={funnelPoints} fill={palette.infoBlue} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
