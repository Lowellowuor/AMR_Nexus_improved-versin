import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, HelpCircle, PlayCircle } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { RegionDetailDrawer } from '@/src/components/geo/RegionDetailDrawer';
import { KenyaSurveillanceMap } from '@/src/components/map/KenyaSurveillanceMap';
import {
  Badge,
  Button,
  Card,
  ConfidenceInterval,
  DeltaPill,
  ErrorState,
  LoadingSkeleton,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { ActionItem, CountyMetric, PathogenProfile } from '@/src/types/amr';

interface HotspotsResponse {
  items: CountyMetric[];
  hotspot_definitions?: Record<string, string>;
}

export function HotspotsPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const rqClient = useQueryClient();
  const isReadOnly = user?.role === 'viewer';

  const [pathogen, setPathogen] = useState('all');
  const [mechanism, setMechanism] = useState<'all' | 'esbl' | 'cre' | 'fqr'>('all');
  const [origin, setOrigin] = useState<'all' | 'hospital' | 'community'>('all');
  const [drawerCounty, setDrawerCounty] = useState<CountyMetric | null>(null);

  const pathogensQuery = useQuery({
    queryKey: ['analytics', 'pathogens'] as const,
    queryFn: () => apiClient.get<{ items: PathogenProfile[] }>(API_ENDPOINTS.analytics.pathogens),
    staleTime: STALE_TIMES.analytics,
  });

  const hotspotsQuery = useQuery({
    queryKey: ['analytics', 'hotspots', pathogen, mechanism, origin] as const,
    queryFn: () =>
      apiClient.get<HotspotsResponse>(API_ENDPOINTS.analytics.hotspots, {
        params: {
          pathogen,
          mechanism,
          origin,
        },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const launchActionMutation = useMutation({
    mutationFn: (c: CountyMetric) =>
      apiClient.post<ActionItem>(API_ENDPOINTS.actions.create, {
        title: `${c.hotspot_class} Hotspot Containment: ${c.county}`,
        alert_class: c.hotspot_class === 'Persistent' ? 'Critical Outbreak Cluster' : 'Emerging Hotspot Trend',
        county: c.county,
        assignee: `${c.county} County IPC / AMS Lead`,
        playbook_steps: [
          `Audit blood culture and AST denominators in ${c.county} referral facilities`,
          'Initiate antimicrobial stewardship ward round on Watch/Reserve prescribing',
          'Confirm reagent availability and escalate persistent ESBL/CRE clusters to IPC',
        ],
      }),
    onSuccess: (act) => {
      void rqClient.invalidateQueries({ queryKey: queryKeys.actions.all });
      pushToast({ title: `Action playbook launched for ${act.county} (${act.id})`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to launch hotspot action.',
        tone: 'error',
      });
    },
  });

  if (hotspotsQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={4} />;
  }

  if (hotspotsQuery.isError) {
    return (
      <ErrorState
        message={isApiError(hotspotsQuery.error) ? hotspotsQuery.error.message : 'Failed to load hotspot data.'}
        onRetry={() => void hotspotsQuery.refetch()}
      />
    );
  }

  const counties = hotspotsQuery.data?.items ?? [];
  const pathogenList = pathogensQuery.data?.items ?? [];
  const definitions = hotspotsQuery.data?.hotspot_definitions ?? {
    Persistent: 'Empirical Bayes rate > national baseline (+5 pp) across >= 3 consecutive months with FDR q < 0.05.',
    Emerging: 'Rapid >= +4 pp rise over the last 60 days with positive exceedance probability.',
    Episodic: 'Single-month spike above +5 pp baseline without multi-month persistence.',
    Baseline: 'Within expected Empirical Bayes confidence envelope.',
  };
  const blindSpotCount = counties.filter((c) => c.diagnostic_blind_spot).length;
  const noDataCount = counties.filter(
    (c) => c.testing_gap_reason === 'no_cultures_submitted' || c.isolates_n === 0
  ).length;
  const stockoutCount = counties.filter(
    (c) => c.testing_gap_reason === 'reagent_stockout' || c.readiness_status === 'stockout'
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Spatial Clustering · Empirical Bayes &amp; BH FDR</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            AMR Surveillance Hotspots
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Counties stratified by pathogen, resistance mechanism, and infection origin using Empirical-Bayes exceedance and BH FDR q-values.
          </p>
        </div>

        <div
          title={Object.entries(definitions).map(([k, v]) => `${k}: ${v}`).join(' ')}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-xs text-[var(--text-secondary)] cursor-help"
        >
          <HelpCircle className="h-4 w-4 text-[var(--accent-teal-text)] shrink-0" aria-hidden="true" />
          <span>Empirical Bayes &amp; FDR rules</span>
        </div>
      </div>

      <Card padding="md" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor="hs-pathogen" className="block text-[11px] font-medium text-[var(--text-muted)]">
            Target Pathogen
          </label>
          <select
            id="hs-pathogen"
            value={pathogen}
            onChange={(e) => setPathogen(e.target.value)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Surveillance Pathogens</option>
            {pathogenList.map((p) => (
              <option key={p.code} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hs-mech" className="block text-[11px] font-medium text-[var(--text-muted)]">
            Resistance Mechanism
          </label>
          <select
            id="hs-mech"
            value={mechanism}
            onChange={(e) => setMechanism(e.target.value as typeof mechanism)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">Overall MDR Burden</option>
            <option value="esbl">ESBL / 3rd-Gen Cephalosporin-R</option>
            <option value="cre">CRE / Carbapenem-R</option>
            <option value="fqr">Fluoroquinolone-R</option>
          </select>
        </div>

        <div>
          <label htmlFor="hs-origin" className="block text-[11px] font-medium text-[var(--text-muted)]">
            Infection Origin
          </label>
          <select
            id="hs-origin"
            value={origin}
            onChange={(e) => setOrigin(e.target.value as typeof origin)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Origins (Community + Hospital)</option>
            <option value="hospital">Hospital-onset (&gt;2d)</option>
            <option value="community">Community-onset (&le;2d)</option>
          </select>
        </div>
      </Card>

      <Card padding="sm" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-[var(--bg-primary)]">
        {Object.entries(definitions).map(([tier, rule]) => (
          <div key={tier} className="space-y-0.5">
            <span className="font-semibold text-[var(--text-primary)]">{tier}:</span>{' '}
            <span className="text-[var(--text-muted)]">{rule}</span>
          </div>
        ))}
      </Card>

      {blindSpotCount > 0 && (
        <div
          role="status"
          className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            <strong>{blindSpotCount} diagnostic blind spot(s) flagged</strong> ({stockoutCount} reagent stockout,{' '}
            {noDataCount} with zero AST isolates submitted). Do <strong>not</strong> interpret missing or zero-isolate counties as 0% resistance.
          </span>
        </div>
      )}

      <Card padding="md">
        <KenyaSurveillanceMap
          counties={counties}
          selectedCounty={drawerCounty?.county}
          onSelectCounty={setDrawerCounty}
        />
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {counties.map((c) => (
          <Card
            key={c.county}
            padding="md"
            className="cursor-pointer hover:border-[var(--accent-teal-border)] transition-colors flex flex-col justify-between"
            onClick={() => setDrawerCounty(c)}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold">{c.county}</h2>
                <Badge preset="hotspot" label={c.hotspot_class} />
              </div>

              {c.small_cell_suppressed ? (
                <div className="mt-3 p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs text-[var(--text-muted)]">
                  Suppressed (&lt; 5 isolates) for privacy under Kenya DPA 2019 viewer disclosure rules.
                </div>
              ) : (
                <>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <ConfidenceInterval rate={c.mdr_rate} low={c.ci_low} high={c.ci_high} n={c.isolates_n} />
                    <DeltaPill deltaPp={c.delta_vs_national_pp} contextLabel="vs national" />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                    {c.eb_shrunk_rate != null && <span>EB rate: {c.eb_shrunk_rate.toFixed(1)}%</span>}
                    {c.fdr_q_value != null && <span>FDR q={c.fdr_q_value.toFixed(3)}</span>}
                    {c.cultures_per_1000_admissions != null && (
                      <span>{c.cultures_per_1000_admissions.toFixed(1)}/1k adm</span>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="mt-3 space-y-2">
              {(c.diagnostic_blind_spot || c.readiness_status === 'stockout' || c.readiness_status === 'low_stock') && (
                <div className="pt-2.5 border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
                  {c.diagnostic_blind_spot ? (
                    <Badge
                      tone="warning"
                      label={
                        c.testing_gap_reason === 'no_cultures_submitted' || c.isolates_n === 0
                          ? 'No AST data (testing gap)'
                          : 'Diagnostic Blind Spot'
                      }
                      title="Zero submitted isolates or reagent stockout may mask underlying resistance — never interpret as 0% resistance."
                    />
                  ) : (
                    <Badge
                      tone={c.readiness_status === 'stockout' ? 'critical' : 'warning'}
                      label={c.readiness_status === 'stockout' ? 'Reagent Stockout' : 'Low Reagent Stock'}
                    />
                  )}
                  {c.missing_agents && c.missing_agents.length > 0 ? (
                    <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[180px]" title={c.missing_agents.join(', ')}>
                      Out: {c.missing_agents.join(', ')}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {c.isolates_n === 0 ? 'Not 0% resistance' : 'Verify testing coverage'}
                    </span>
                  )}
                </div>
              )}

              {!isReadOnly && (c.hotspot_class === 'Persistent' || c.hotspot_class === 'Emerging') && (
                <div className="pt-2 border-t border-[var(--border-primary)] flex justify-end">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={launchActionMutation.isPending}
                    leftIcon={<PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={(e) => {
                      e.stopPropagation();
                      launchActionMutation.mutate(c);
                    }}
                  >
                    Launch Action
                  </Button>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      <RegionDetailDrawer
        county={drawerCounty}
        isOpen={Boolean(drawerCounty)}
        onClose={() => setDrawerCounty(null)}
      />
    </div>
  );
}
