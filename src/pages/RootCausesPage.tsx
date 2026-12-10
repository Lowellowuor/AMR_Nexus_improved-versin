import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  Card,
  ConfidenceInterval,
  DeltaPill,
  ErrorState,
  Skeleton,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { STALE_TIMES } from '@/src/lib/queryClient';
import { wilsonInterval } from '@/src/lib/stats';
import type { PathogenProfile, RootCauseDriver } from '@/src/types/amr';

export function RootCausesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isReadOnly = user?.role === 'viewer';
  const { pushToast } = useToast();

  const [sector, setSector] = useState('all');
  const [pathogen, setPathogen] = useState('all');
  const [annotationDrafts, setAnnotationDrafts] = useState<Record<string, string>>({});

  const pathogensQuery = useQuery({
    queryKey: ['analytics', 'pathogens'] as const,
    queryFn: () => apiClient.get<{ items: PathogenProfile[] }>(API_ENDPOINTS.analytics.pathogens),
    staleTime: STALE_TIMES.analytics,
  });

  const driversQuery = useQuery({
    queryKey: ['analytics', 'root_causes', sector, pathogen] as const,
    queryFn: () =>
      apiClient.get<{ items: RootCauseDriver[] }>(API_ENDPOINTS.analytics.rootCauses, {
        params: { sector, pathogen },
      }),
    staleTime: STALE_TIMES.analytics,
  });

  const annotateMutation = useMutation({
    mutationFn: ({ driverId, text }: { driverId: string; text: string }) =>
      apiClient.post<{ id: string; author: string; text: string; created_at: string }>(
        API_ENDPOINTS.analytics.rootCauseAnnotations(driverId),
        { text }
      ),
    onSuccess: (_data, vars) => {
      setAnnotationDrafts((prev) => ({ ...prev, [vars.driverId]: '' }));
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'root_causes'] });
      pushToast({ title: 'Analyst annotation saved', tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to save annotation',
        tone: 'critical',
      });
    },
  });

  const handleAddAnnotation = (driverId: string) => {
    const text = (annotationDrafts[driverId] || '').trim();
    if (!text) return;
    annotateMutation.mutate({ driverId, text });
  };

  if (driversQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (driversQuery.isError) {
    return (
      <ErrorState
        message={
          isApiError(driversQuery.error)
            ? driversQuery.error.message
            : 'Failed to load root-cause drivers.'
        }
        requestId={isApiError(driversQuery.error) ? driversQuery.error.requestId : undefined}
        onRetry={() => void driversQuery.refetch()}
      />
    );
  }

  const drivers = driversQuery.data?.items ?? [];
  const pathogenList = pathogensQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Driver Attribution · MH Adjusted OR &amp; Levin PAF</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
            Contributing Factors &amp; Root Causes
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            MDR prevalence comparing isolates with vs. without each recorded driver, stratified by sector and pathogen.
          </p>
        </div>

        {!isReadOnly && (
          <Link to="/predict">
            <Button variant="secondary" size="sm">
              Go to Predict MDR
            </Button>
          </Link>
        )}
      </div>

      <Card padding="md" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="rc-sector" className="block text-[11px] font-medium text-[var(--text-muted)]">
            One Health Sector
          </label>
          <select
            id="rc-sector"
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            className="mt-1 w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="all">All Sectors</option>
            <option value="Human">Human</option>
            <option value="Animal">Animal</option>
            <option value="Environment">Environment</option>
          </select>
        </div>

        <div>
          <label htmlFor="rc-pathogen" className="block text-[11px] font-medium text-[var(--text-muted)]">
            Pathogen Stratification
          </label>
          <select
            id="rc-pathogen"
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

      <div className="space-y-4">
        {drivers.map((drv) => {
          const ciWith = wilsonInterval(drv.mdr_with_count, drv.total_with);
          const ciWithout = wilsonInterval(drv.mdr_without_count, drv.total_without);
          const deltaPp = Number((ciWith.rate - ciWithout.rate).toFixed(1));

          return (
            <Card key={drv.id} padding="md" className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold">{drv.name}</h2>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{drv.description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {drv.adjusted_or != null && (
                    <Badge
                      tone={drv.adjusted_or >= 1.2 ? 'warning' : 'info'}
                      label={`MH aOR ${drv.adjusted_or.toFixed(2)}${
                        drv.ci_low != null && drv.ci_high != null
                          ? ` [${drv.ci_low.toFixed(2)}–${drv.ci_high.toFixed(2)}]`
                          : ''
                      }`}
                    />
                  )}
                  {drv.paf_pct != null && (
                    <Badge
                      tone="neutral"
                      label={`Levin PAF ${drv.paf_pct.toFixed(1)}%`}
                      title="Population Attributable Fraction estimated via Levin formula"
                    />
                  )}
                  <DeltaPill deltaPp={deltaPp} contextLabel="with vs without" />
                  <span className="text-xs font-mono text-[var(--status-warning-text)]">
                    missing: n={drv.missing_count.toLocaleString()}
                    {drv.missing_pct != null ? ` (${drv.missing_pct.toFixed(1)}%)` : ''}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs">
                <div>
                  <p className="text-[var(--text-muted)] mb-1">MDR rate WITH driver</p>
                  <ConfidenceInterval rate={ciWith.rate} low={ciWith.low} high={ciWith.high} n={ciWith.n} />
                </div>
                <div>
                  <p className="text-[var(--text-muted)] mb-1">MDR rate WITHOUT driver</p>
                  <ConfidenceInterval rate={ciWithout.rate} low={ciWithout.low} high={ciWithout.high} n={ciWithout.n} />
                </div>
              </div>

              {drv.confounding_note && (
                <p className="text-[11px] text-[var(--text-muted)]">{drv.confounding_note}</p>
              )}

              <div className="space-y-2 pt-2 border-t border-[var(--border-primary)]">
                <p className="text-xs font-medium text-[var(--text-muted)]">Analyst annotations</p>
                {drv.annotations.map((ann) => (
                  <div key={ann.id} className="text-xs p-2.5 rounded bg-[var(--bg-primary)] border border-[var(--border-primary)]">
                    <p>{ann.text}</p>
                    <p className="mt-1 text-[11px] font-mono text-[var(--text-muted)]">
                      {ann.author} · {ann.created_at}
                    </p>
                  </div>
                ))}
                {!isReadOnly && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Add annotation for ${drv.name}`}
                      value={annotationDrafts[drv.id] ?? ''}
                      onChange={(e) =>
                        setAnnotationDrafts((prev) => ({ ...prev, [drv.id]: e.target.value }))
                      }
                      placeholder="Add epidemiological interpretation..."
                      className="flex-1 min-w-[200px] min-h-[36px] px-3 py-1 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={annotateMutation.isPending}
                      onClick={() => handleAddAnnotation(drv.id)}
                    >
                      Save note
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
