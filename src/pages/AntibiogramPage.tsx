import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Filter, ShieldCheck } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatCard,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { AntibiogramResponse, AwareScorecardResponse } from '@/src/types/amr';

const COUNTIES = [
  'Nairobi',
  'Mombasa',
  'Kisumu',
  'Nakuru',
  'Uasin Gishu',
  'Kiambu',
  'Kilifi',
  'Machakos',
  'Kakamega',
  'Garissa',
  'Nyeri',
  'Meru',
];

function susceptibilityTone(pct: number): string {
  if (pct >= 80) {
    return 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]';
  }
  if (pct >= 50) {
    return 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]';
  }
  return 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]';
}

export function AntibiogramPage() {
  const { user } = useAuth();
  const [county, setCounty] = useState(user?.county || '');
  const [sector, setSector] = useState('all');
  const [facility, setFacility] = useState('all');
  const [ward, setWard] = useState('all');
  const [specimenType, setSpecimenType] = useState('all');
  const [infectionOrigin, setInfectionOrigin] = useState('all');
  const [deduplicate, setDeduplicate] = useState(true);
  const [humanDiagnosticOnly, setHumanDiagnosticOnly] = useState(true);

  const queryParams = useMemo(() => {
    const qs = new URLSearchParams();
    if (county) qs.set('county', county);
    if (sector !== 'all') qs.set('sector', sector);
    if (facility !== 'all') qs.set('facility_name', facility);
    if (ward !== 'all') qs.set('ward_type', ward);
    if (specimenType !== 'all') qs.set('specimen_type', specimenType);
    if (infectionOrigin !== 'all') qs.set('infection_origin', infectionOrigin);
    qs.set('deduplicate', deduplicate ? 'true' : 'false');
    qs.set('human_diagnostic_only', humanDiagnosticOnly ? 'true' : 'false');
    return qs.toString();
  }, [county, sector, facility, ward, specimenType, infectionOrigin, deduplicate, humanDiagnosticOnly]);

  const antibiogramQuery = useQuery({
    queryKey: ['analytics', 'antibiogram', queryParams],
    queryFn: () =>
      apiClient.get<AntibiogramResponse>(`${API_ENDPOINTS.analytics.antibiogram}?${queryParams}`),
    staleTime: STALE_TIMES.analytics,
  });

  const awareQuery = useQuery({
    queryKey: ['analytics', 'aware-scorecard', county],
    queryFn: () => {
      const qs = county ? `?county=${encodeURIComponent(county)}` : '';
      return apiClient.get<AwareScorecardResponse>(
        `${API_ENDPOINTS.analytics.awareScorecard}${qs}`
      );
    },
    staleTime: STALE_TIMES.analytics,
  });

  if (antibiogramQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={4} />;
  }

  if (antibiogramQuery.isError) {
    return (
      <ErrorState
        message={
          isApiError(antibiogramQuery.error)
            ? antibiogramQuery.error.message
            : 'Failed to load CLSI M39 cumulative antibiogram.'
        }
        onRetry={() => void antibiogramQuery.refetch()}
      />
    );
  }

  const data = antibiogramQuery.data;
  const aware = awareQuery.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">
            CLSI M39 5th Ed. (2022) Empiric Prescribing Support
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Cumulative Antibiogram &amp; WHO AWaRe Scorecard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info" label={data?.standard || 'CLSI M39 5th Ed. (2022)'} />
          <Badge
            tone={deduplicate ? 'success' : 'warning'}
            label={deduplicate ? 'First-isolate 365d deduplicated' : 'Un-deduplicated raw counts'}
          />
          {humanDiagnosticOnly && (
            <Badge tone="info" label="Human diagnostic isolates only" />
          )}
        </div>
      </div>

      {/* Filters */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
          <Filter className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Stratify antibiogram matrix</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            aria-label="Filter county"
            disabled={Boolean(user?.county)}
            value={county}
            onChange={(e) => setCounty(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="">All Kenya Counties</option>
            {COUNTIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter sector"
            disabled={humanDiagnosticOnly}
            value={humanDiagnosticOnly ? 'Human' : sector}
            onChange={(e) => setSector(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All One Health Sectors</option>
            <option value="Human">Human</option>
            <option value="Animal">Animal</option>
            <option value="Environment">Environment</option>
          </select>

          <select
            aria-label="Filter facility"
            value={facility}
            onChange={(e) => setFacility(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Facilities</option>
            {(data?.facilities ?? []).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter ward"
            value={ward}
            onChange={(e) => setWard(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Wards / Units</option>
            {(data?.wards ?? []).map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter specimen type"
            value={specimenType}
            onChange={(e) => setSpecimenType(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Specimen Types</option>
            <option value="Blood">Blood</option>
            <option value="Urine">Urine</option>
            <option value="Wound Swab">Wound Swab</option>
            <option value="Stool">Stool</option>
            <option value="Sputum">Sputum</option>
          </select>

          <select
            aria-label="Filter infection origin"
            value={infectionOrigin}
            onChange={(e) => setInfectionOrigin(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Origins (Community + Hospital)</option>
            <option value="community">Community-onset (&le;2d)</option>
            <option value="hospital">Hospital-onset (&gt;2d)</option>
          </select>

          <label className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)] flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={humanDiagnosticOnly}
              onChange={(e) => setHumanDiagnosticOnly(e.target.checked)}
              className="accent-[var(--accent-teal)]"
            />
            <span>Human diagnostic only</span>
          </label>

          <label className="min-h-[38px] px-3 py-1.5 text-xs bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)] flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={deduplicate}
              onChange={(e) => setDeduplicate(e.target.checked)}
              className="accent-[var(--accent-teal)]"
            />
            <span>CLSI M39 365-day dedup</span>
          </label>
        </div>
      </Card>

      {data && (data.unlinkable_patient_ids ?? 0) > 0 && (
        <div
          role="note"
          className="flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {data.unlinkable_patient_ids} isolate(s) lacked a linkable <code className="font-mono">patient_id_hash</code> and were kept un-deduplicated per CLSI M39 fallback rules.
          </span>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Raw isolates" value={data?.raw_isolates ?? 0} />
        <StatCard label="Unique patient isolates" value={data?.deduplicated_isolates ?? 0} />
        <StatCard label="Repeat isolates removed" value={data?.duplicates_removed ?? 0} />
        <StatCard
          label={`WHO >= ${aware?.who_target_access_pct ?? 70}% Access met`}
          value={
            aware
              ? `${aware.facilities_meeting_target}/${aware.facilities_total} labs`
              : '—'
          }
        />
      </div>

      {/* Antibiogram Matrix */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold">
              Pathogen &times; Antibiotic Susceptibility Matrix (%S)
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Values show percentage of susceptible isolates (%S). Cells with n &lt; 30 carry a
              statistical caution indicator per CLSI M39 guidelines.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--status-success-bg)] border border-[var(--status-success-border)]" />
              &ge; 80% S
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)]" />
              50–79% S
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)]" />
              &lt; 50% S
            </span>
          </div>
        </div>

        {!data || data.matrix.length === 0 ? (
          <EmptyState
            title="No isolates match current antibiogram filters"
            description="Adjust county, facility, or ward filters to compute susceptibility rates."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="py-2 pr-4 font-medium sticky left-0 bg-[var(--bg-secondary)]">
                    Pathogen (n)
                  </th>
                  {data.antibiotics.map((abx) => (
                    <th key={abx} className="py-2 px-2.5 font-medium text-center whitespace-nowrap">
                      {abx}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {data.matrix.map((row) => (
                  <tr key={row.pathogen}>
                    <td className="py-2.5 pr-4 font-medium sticky left-0 bg-[var(--bg-secondary)] whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span>{row.pathogen}</span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                          (n={row.total_isolates})
                        </span>
                        {row.low_n_caution && (
                          <span
                            title="Fewer than 30 isolates — interpret with statistical caution per CLSI M39"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] text-[10px]"
                          >
                            &lt;30
                          </span>
                        )}
                      </div>
                    </td>
                    {data.antibiotics.map((abx) => {
                      const cell = row.cells[abx];
                      if (!cell) {
                        return (
                          <td key={abx} className="py-2 px-2.5 text-center text-[var(--text-muted)]">
                            —
                          </td>
                        );
                      }
                      return (
                        <td key={abx} className="py-2 px-2 text-center">
                          <div
                            title={`${cell.susceptible_n} S / ${cell.intermediate_n} I / ${cell.resistant_n} R (n=${cell.n})${
                              cell.ci_low != null && cell.ci_high != null
                                ? ` · 95% Wilson CI [${cell.ci_low}%, ${cell.ci_high}%]`
                                : ''
                            }`}
                            className={`inline-flex flex-col items-center px-2 py-1 rounded border font-mono tabular-nums ${susceptibilityTone(
                              cell.pct_susceptible
                            )}`}
                          >
                            <span className="font-semibold">{cell.pct_susceptible.toFixed(0)}%</span>
                            <span className="text-[10px] opacity-80">
                              n={cell.n}
                              {cell.low_n_caution ? '*' : ''}
                            </span>
                            {cell.ci_low != null && cell.ci_high != null && (
                              <span className="text-[9px] opacity-75">
                                {cell.ci_low.toFixed(0)}–{cell.ci_high.toFixed(0)}%
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* WHO AWaRe Scorecard */}
      {aware && (
        <Card padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">
                WHO AWaRe Facility Stewardship Scorecard (&ge; {aware.who_target_access_pct ?? 70}% UNGA 2024 Access Target)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {aware.metric_basis || 'Isolate AST exposure proxy (distinct from ATC/DDD consumption)'}:{' '}
                {aware.national_shares.access}% Access · {aware.national_shares.watch}% Watch ·{' '}
                {aware.national_shares.reserve}% Reserve
              </p>
            </div>
            <Badge
              tone={aware.national_shares.access >= (aware.who_target_access_pct ?? 70) ? 'success' : 'warning'}
              label={`Overall Access: ${aware.national_shares.access}%`}
            />
          </div>

          {aware.facilities.length === 0 ? (
            <EmptyState
              title="No facility AWaRe data recorded yet"
              description="Facility stewardship shares populate automatically as isolates are logged."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-medium">Facility</th>
                    <th className="py-2 pr-3 font-medium">County</th>
                    <th className="py-2 pr-3 font-medium text-right">n</th>
                    <th className="py-2 pr-3 font-medium text-right">Access %</th>
                    <th className="py-2 pr-3 font-medium text-right">Watch %</th>
                    <th className="py-2 pr-3 font-medium text-right">Reserve %</th>
                    <th className="py-2 font-medium">WHO {aware.who_target_access_pct ?? 70}% Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {aware.facilities.map((fac) => {
                    const meetsTarget = fac.meets_who_70_target ?? fac.meets_who_60_target;
                    return (
                      <tr key={fac.facility_name}>
                        <td className="py-2 pr-3 font-medium">{fac.facility_name}</td>
                        <td className="py-2 pr-3 text-[var(--text-secondary)]">{fac.county}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{fac.total_n}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{fac.access_pct}%</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{fac.watch_pct}%</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{fac.reserve_pct}%</td>
                        <td className="py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {meetsTarget ? (
                              <span className="inline-flex items-center gap-1 text-[var(--status-success-text)]">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Target met</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[var(--status-warning-text)]">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Below {aware.who_target_access_pct ?? 70}%</span>
                              </span>
                            )}
                            {fac.reserve_alert && (
                              <Badge tone="critical" label="Reserve spike" />
                            )}
                            {meetsTarget && !fac.reserve_alert && (
                              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-teal-text)]" aria-hidden="true" />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
