import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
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
import type { CountyMetric, PathogenProfile } from '@/src/types/amr';

const AWARE_ORDER = { Access: 1, Watch: 2, Reserve: 3 } as const;

interface GuidanceApiResponse {
  syndrome: string;
  county: string;
  sector: string;
  county_mdr_rate: number;
  county_isolates_n: number;
  recommended_first_line: string;
  aware_category: string;
  stewardship_caution: string;
  escalation_note: string;
  disclaimer: string;
}

export function GuidancePage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const [pathogenName, setPathogenName] = useState(
    searchParams.get('pathogen') || 'Klebsiella pneumoniae'
  );
  const [county, setCounty] = useState(user?.county || 'Nairobi');
  const [syndrome, setSyndrome] = useState('Bloodstream / Sepsis');
  const [allergyFilter, setAllergyFilter] = useState<'none' | 'beta_lactam' | 'fluoroquinolone'>('none');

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

  const guidanceQuery = useQuery({
    queryKey: ['guidance', syndrome, county, pathogenName] as const,
    queryFn: () =>
      apiClient.post<GuidanceApiResponse>(API_ENDPOINTS.guidance.query, {
        syndrome,
        county,
        sector: pathogenName.includes('Salmonella') ? 'Animal' : 'Human',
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
        if (allergyFilter === 'beta_lactam') {
          return (
            !ab.antibiotic_class.includes('Cephalosporin') &&
            !ab.antibiotic_class.includes('Carbapenem') &&
            !ab.antibiotic_class.includes('Penicillin')
          );
        }
        if (allergyFilter === 'fluoroquinolone') {
          return !ab.antibiotic_class.includes('Fluoroquinolone');
        }
        return true;
      })
      .sort((a, b) => {
        const awareDiff = AWARE_ORDER[a.aware_class] - AWARE_ORDER[b.aware_class];
        if (awareDiff !== 0) return awareDiff;
        return b.susceptible_n / Math.max(1, b.total_n) - a.susceptible_n / Math.max(1, a.total_n);
      });
  }, [pathogen, allergyFilter]);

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
            Deterministic surveillance narrative prioritising Access, then Watch, then Reserve agents.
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

      <Card padding="md" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 no-print">
        <div>
          <label htmlFor="g-syndrome" className="block text-xs font-medium text-[var(--text-secondary)]">
            Clinical Syndrome
          </label>
          <select
            id="g-syndrome"
            value={syndrome}
            onChange={(e) => setSyndrome(e.target.value)}
            className="mt-1 w-full min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="Bloodstream / Sepsis">Bloodstream / Sepsis</option>
            <option value="Urinary Tract Infection (UTI)">Urinary Tract Infection (UTI)</option>
            <option value="Wound / Soft Tissue">Wound / Soft Tissue</option>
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
            className="mt-1 w-full min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            {pathogens.map((p) => (
              <option key={p.code} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="g-county" className="block text-xs font-medium text-[var(--text-secondary)]">
            Surveillance County Context
          </label>
          <select
            id="g-county"
            value={county}
            disabled={Boolean(user?.county)}
            onChange={(e) => setCounty(e.target.value)}
            className="mt-1 w-full min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            {counties.map((c) => (
              <option key={c.county} value={c.county}>
                {c.county}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="g-allergy" className="block text-xs font-medium text-[var(--text-secondary)]">
            Patient Allergy Filter
          </label>
          <select
            id="g-allergy"
            value={allergyFilter}
            onChange={(e) => setAllergyFilter(e.target.value as typeof allergyFilter)}
            className="mt-1 w-full min-h-[38px] px-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="none">No documented allergy</option>
            <option value="beta_lactam">Beta-lactam allergy (exclude penicillins/cephalosporins/carbapenems)</option>
            <option value="fluoroquinolone">Fluoroquinolone intolerance</option>
          </select>
        </div>
      </Card>

      {guidanceQuery.data && (
        <Card padding="md" className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1">
            <p className="font-semibold text-[var(--accent-teal-text)]">
              Recommended Empirical Option ({guidanceQuery.data.aware_category})
            </p>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {guidanceQuery.data.recommended_first_line}
            </p>
            <p className="text-[var(--text-secondary)]">{guidanceQuery.data.escalation_note}</p>
          </div>
          <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] space-y-1">
            <p className="font-semibold">Stewardship Caution</p>
            <p>{guidanceQuery.data.stewardship_caution}</p>
          </div>
        </Card>
      )}

      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold">
            Observed Susceptibility Ranking for <span className="italic">{pathogen.name}</span> ({county})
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[var(--text-secondary)]">
          <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-1">
            <h3 className="font-semibold text-[var(--text-primary)]">Subgroup & Cross-Sector Notes</h3>
            <p>Hospital-acquired ICU isolates show higher cephalosporin resistance than community OPD isolates.</p>
            <p>Cross-sector signal: matching resistance phenotypes observed in downstream wastewater/animal surveillance.</p>
          </div>
          <div className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-1">
            <h3 className="font-semibold text-[var(--text-primary)]">Counterfactual & Stewardship Note</h3>
            <p>
              De-escalate from Watch/Reserve agents to narrowest Access agent within 48 hours once
              patient-specific MIC/disk diffusion susceptibility results return.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
