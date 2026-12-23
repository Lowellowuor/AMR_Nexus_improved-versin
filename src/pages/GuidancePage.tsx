import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Printer, ShieldAlert } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  Card,
  ConfidenceInterval,
  DisclaimerBanner,
  ErrorState,
  LoadingSkeleton,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type { ClinicalGuidanceResponse, CountyMetric, PathogenProfile } from '@/src/types/amr';

const AWARE_ORDER = { Access: 1, Watch: 2, Reserve: 3 } as const;

export function GuidancePage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const [pathogenName, setPathogenName] = useState(
    searchParams.get('pathogen') || 'Klebsiella pneumoniae'
  );
  const [county, setCounty] = useState(user?.county || 'Nairobi');
  const [syndrome, setSyndrome] = useState('Bloodstream / Sepsis');
  const [specimenType, setSpecimenType] = useState('Blood');
  const [esblFlag, setEsblFlag] = useState<'unknown' | 'yes' | 'no'>('unknown');
  const [carbapenemaseFlag, setCarbapenemaseFlag] = useState<'unknown' | 'yes' | 'no'>('unknown');
  const [renalImpairment, setRenalImpairment] = useState(false);
  const [pregnancyLactation, setPregnancyLactation] = useState(false);
  const [penicillinAllergy, setPenicillinAllergy] = useState(false);
  const [fqIntolerance, setFqIntolerance] = useState(false);
  const [ageYears, setAgeYears] = useState<string>('48');
  const [priorAbx, setPriorAbx] = useState<'unknown' | 'yes' | 'no'>('unknown');

  const pathogensQuery = useQuery({
    queryKey: ['analytics', 'pathogens'] as const,
    queryFn: () => apiClient.get<{ items: PathogenProfile[] }>(API_ENDPOINTS.analytics.pathogens),
    staleTime: STALE_TIMES.analytics,
  });

  const countiesQuery = useQuery({
    queryKey: ['analytics', 'county_mdr'] as const,
    queryFn: () => apiClient.get<{ items: CountyMetric[] }>(API_ENDPOINTS.analytics.countyMdr),
    staleTime: STALE_TIMES.analytics,
  });

  const inferredSector = pathogenName.includes('Salmonella') ? 'Animal' : 'Human';

  const guidanceQuery = useQuery({
    queryKey: [
      'guidance',
      syndrome,
      county,
      pathogenName,
      specimenType,
      esblFlag,
      carbapenemaseFlag,
      renalImpairment,
      pregnancyLactation,
      penicillinAllergy,
      ageYears,
      priorAbx,
    ] as const,
    queryFn: () =>
      apiClient.post<ClinicalGuidanceResponse>(API_ENDPOINTS.guidance.query, {
        syndrome,
        county,
        sector: inferredSector,
        pathogen: pathogenName,
        specimen_type: specimenType,
        esbl_flag: esblFlag,
        carbapenemase_flag: carbapenemaseFlag,
        renal_impairment: renalImpairment,
        pregnancy_lactation: pregnancyLactation,
        penicillin_allergy: penicillinAllergy,
        age_years: ageYears.trim() !== '' && !Number.isNaN(Number(ageYears)) ? Number(ageYears) : undefined,
        prior_antibiotic_exposure: priorAbx,
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const pathogens = pathogensQuery.data?.items ?? [];
  const counties = countiesQuery.data?.items ?? [];
  const pathogen = useMemo(
    () => pathogens.find((p) => p.name === pathogenName) ?? pathogens[0] ?? null,
    [pathogens, pathogenName]
  );

  const rankedOptions = useMemo(() => {
    if (!pathogen) return [];
    return [...pathogen.antibiogram]
      .filter((ab) => {
        if (penicillinAllergy) {
          if (
            ab.antibiotic_class.includes('Penicillin') ||
            ab.antibiotic_class.includes('Cephalosporin')
          ) {
            return false;
          }
        }
        if (fqIntolerance && ab.antibiotic_class.includes('Fluoroquinolone')) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const awareDiff = AWARE_ORDER[a.aware_class] - AWARE_ORDER[b.aware_class];
        if (awareDiff !== 0) return awareDiff;
        return b.susceptible_n / Math.max(1, b.total_n) - a.susceptible_n / Math.max(1, a.total_n);
      });
  }, [pathogen, penicillinAllergy, fqIntolerance]);

  if (pathogensQuery.isLoading || countiesQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={3} />;
  }

  if (pathogensQuery.isError || !pathogen) {
    return (
      <ErrorState
        message={
          isApiError(pathogensQuery.error)
            ? pathogensQuery.error.message
            : 'Unable to load pathogen antibiograms for guidance.'
        }
        onRetry={() => void pathogensQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">AWaRe-Aware Empirical Support</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Clinical Guidance
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Antibiogram-grounded empirical decision support integrating PK/PD exclusions, resistance mechanisms, and county stockouts.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          className="no-print"
          onClick={() => window.print()}
          leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Print guidance
        </Button>
      </div>

      <DisclaimerBanner
        extraNote="AWaRe stewardship note: Reserve antibiotics should only be initiated following specialist consultation or confirmed susceptibility."
      />

      <Card padding="md" className="space-y-4 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="g-syndrome" className="block text-xs font-medium text-[var(--text-secondary)]">
              Clinical Syndrome
            </label>
            <select
              id="g-syndrome"
              value={syndrome}
              onChange={(e) => setSyndrome(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="Bloodstream / Sepsis">Bloodstream / Sepsis</option>
              <option value="Urinary Tract Infection (UTI)">Urinary Tract Infection (UTI)</option>
              <option value="Wound / Soft Tissue">Wound / Soft Tissue</option>
              <option value="Hospital-Acquired Pneumonia">Hospital-Acquired Pneumonia</option>
              <option value="Veterinary Mastitis">Veterinary Mastitis</option>
            </select>
          </div>

          <div>
            <label htmlFor="g-pathogen" className="block text-xs font-medium text-[var(--text-secondary)]">
              Target Pathogen
            </label>
            <select
              id="g-pathogen"
              value={pathogen.name}
              onChange={(e) => setPathogenName(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              {pathogens.map((p) => (
                <option key={p.code} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="g-specimen" className="block text-xs font-medium text-[var(--text-secondary)]">
              Specimen Site (PK/PD)
            </label>
            <select
              id="g-specimen"
              value={specimenType}
              onChange={(e) => setSpecimenType(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="Blood">Blood / Bacteraemia</option>
              <option value="Urine">Urine</option>
              <option value="Wound">Wound / Pus</option>
              <option value="Sputum">Sputum / Respiratory</option>
              <option value="Milk">Milk (Veterinary)</option>
              <option value="Wastewater">Wastewater</option>
            </select>
          </div>

          <div>
            <label htmlFor="g-county" className="block text-xs font-medium text-[var(--text-secondary)]">
              County Antibiogram
            </label>
            <select
              id="g-county"
              value={county}
              disabled={Boolean(user?.county)}
              onChange={(e) => setCounty(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              {counties.map((c) => (
                <option key={c.county} value={c.county}>
                  {c.county}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="g-esbl" className="block text-xs font-medium text-[var(--text-secondary)]">
                ESBL Screen
              </label>
              <select
                id="g-esbl"
                value={esblFlag}
                onChange={(e) => setEsblFlag(e.target.value as 'unknown' | 'yes' | 'no')}
                className="mt-1 w-full min-h-[38px] px-2 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                <option value="unknown">Unknown</option>
                <option value="yes">Positive</option>
                <option value="no">Negative</option>
              </select>
            </div>
            <div>
              <label htmlFor="g-carb" className="block text-xs font-medium text-[var(--text-secondary)]">
                Carbapenemase
              </label>
              <select
                id="g-carb"
                value={carbapenemaseFlag}
                onChange={(e) => setCarbapenemaseFlag(e.target.value as 'unknown' | 'yes' | 'no')}
                className="mt-1 w-full min-h-[38px] px-2 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                <option value="unknown">Unknown</option>
                <option value="yes">Positive</option>
                <option value="no">Negative</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-[var(--border-primary)] text-xs text-[var(--text-secondary)]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={renalImpairment}
              onChange={(e) => setRenalImpairment(e.target.checked)}
              className="accent-[var(--accent-teal)]"
            />
            Renal impairment (eGFR &lt; 30 mL/min)
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={pregnancyLactation}
              onChange={(e) => setPregnancyLactation(e.target.checked)}
              className="accent-[var(--accent-teal)]"
            />
            Pregnancy / Lactation
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={penicillinAllergy}
              onChange={(e) => setPenicillinAllergy(e.target.checked)}
              className="accent-[var(--accent-teal)]"
            />
            Penicillin anaphylaxis
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={fqIntolerance}
              onChange={(e) => setFqIntolerance(e.target.checked)}
              className="accent-[var(--accent-teal)]"
            />
            Fluoroquinolone intolerance
          </label>
          <div className="inline-flex items-center gap-1.5">
            <label htmlFor="g-age" className="text-[var(--text-muted)]">Age:</label>
            <input
              id="g-age"
              type="number"
              min={0}
              max={120}
              value={ageYears}
              onChange={(e) => setAgeYears(e.target.value)}
              className="w-16 px-2 py-1 text-xs font-mono tabular-nums bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
          <div className="inline-flex items-center gap-1.5">
            <label htmlFor="g-prior-abx" className="text-[var(--text-muted)]">Prior Abx (90d):</label>
            <select
              id="g-prior-abx"
              value={priorAbx}
              onChange={(e) => setPriorAbx(e.target.value as 'unknown' | 'yes' | 'no')}
              className="px-2 py-1 text-xs bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="unknown">Unknown</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
        </div>
      </Card>

      {guidanceQuery.data && (
        <div className="space-y-4">
          <Card padding="md" className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-[var(--accent-teal-text)]">
                Recommended Empirical Option ({guidanceQuery.data.aware_category})
              </p>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {guidanceQuery.data.recommended_first_line}
              </p>
              <p className="text-[var(--text-secondary)]">{guidanceQuery.data.escalation_note}</p>
              {guidanceQuery.data.empiric_mdr_risk != null && (
                <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] pt-1">
                  Empiric MDR Risk: {(guidanceQuery.data.empiric_mdr_risk * 100).toFixed(0)}% · Cutoff:{' '}
                  {(guidanceQuery.data.cost_threshold ?? 0.5).toFixed(2)} · Conformal Set:{' '}
                  {guidanceQuery.data.conformal_set && guidanceQuery.data.conformal_set.length > 0
                    ? `{${guidanceQuery.data.conformal_set.join(', ')}}`
                    : 'N/A'}
                </p>
              )}
            </div>
            <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] space-y-1">
              <p className="font-semibold">Stewardship Caution</p>
              <p>{guidanceQuery.data.stewardship_caution}</p>
            </div>
          </Card>

          {guidanceQuery.data.pk_pd_exclusions.length > 0 && (
            <div className="p-3.5 rounded-[var(--radius-card)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-xs space-y-1.5">
              <p className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Active PK/PD &amp; Mechanism Exclusions ({guidanceQuery.data.pk_pd_exclusions.length})
              </p>
              <ul className="list-disc pl-5 space-y-1">
                {guidanceQuery.data.pk_pd_exclusions.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {(guidanceQuery.data.stockout_agents?.length ?? 0) > 0 && (
            <div className="p-3 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>County Diagnostic / Formulary Notice ({county}):</strong> Stockouts reported for{' '}
                {guidanceQuery.data.stockout_agents?.join(', ')} in active lab readiness logs.
              </span>
            </div>
          )}

          {guidanceQuery.data.antibiogram_grounded_options.length > 0 && (
            <Card padding="lg" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold">
                  County Antibiogram-Grounded Options: <span className="italic">{guidanceQuery.data.pathogen}</span>
                </h2>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {guidanceQuery.data.antibiogram_standard || 'CLSI M39 Deduplicated'}
                </span>
              </div>
              <div className="overflow-x-auto border border-[var(--border-primary)] rounded-[var(--radius-card)]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[var(--bg-primary)] text-[var(--text-muted)] border-b border-[var(--border-primary)]">
                    <tr>
                      <th className="py-2 px-3 font-medium">Agent</th>
                      <th className="py-2 px-3 font-medium">AWaRe</th>
                      <th className="py-2 px-3 font-medium text-right">Local %S</th>
                      <th className="py-2 px-3 font-medium text-right">WISCA %S</th>
                      <th className="py-2 px-3 font-medium text-right">Tested n</th>
                      <th className="py-2 px-3 font-medium">Clinical Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)]">
                    {guidanceQuery.data.antibiogram_grounded_options.map((opt) => (
                      <tr key={opt.antibiotic}>
                        <td className="py-2.5 px-3 font-semibold">{opt.antibiotic}</td>
                        <td className="py-2.5 px-3">
                          <Badge preset="aware" label={opt.aware_class} />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {opt.local_pct_s !== null ? `${opt.local_pct_s.toFixed(1)}%` : 'N/A'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--accent-teal-text)]">
                          {opt.wisca_predicted_pct_s != null ? `${opt.wisca_predicted_pct_s.toFixed(1)}%` : 'N/A'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {opt.local_n}
                          {opt.low_n_caution && (
                            <span className="ml-1 text-[10px] text-[var(--status-warning-text)]">(low n)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text-secondary)]">{opt.clinical_note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">
            National Susceptibility Ranking for <span className="italic">{pathogen.name}</span>
          </h2>
          <Badge tone="warning" label="Cross-resistance warning: ESBL co-confers resistance across 3rd-gen cephalosporins" />
        </div>

        <div className="divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-[var(--radius-card)]">
          {rankedOptions.map((opt, idx) => {
            const ci = wilsonInterval(opt.susceptible_n, opt.total_n);
            return (
              <div key={opt.antibiotic} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[var(--text-muted)]">#{idx + 1}</span>
                    <span className="text-sm font-semibold">{opt.antibiotic}</span>
                    <Badge preset="aware" label={opt.aware_class} />
                  </div>
                  <p className="text-[var(--text-muted)]">{opt.antibiotic_class}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[var(--text-muted)]">Observed Susceptibility (95% Wilson CI)</p>
                  <ConfidenceInterval rate={ci.rate} low={ci.low} high={ci.high} n={ci.n} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
