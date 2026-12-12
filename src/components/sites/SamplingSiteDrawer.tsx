import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, MapPin, ShieldCheck } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Button,
  Drawer,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import type { SamplingSite } from '@/src/types/amr';

const DISK_AGENTS = [
  'Meropenem',
  'Ceftriaxone',
  'Ceftazidime',
  'Ciprofloxacin',
  'Gentamicin',
  'Amikacin',
  'Piperacillin-Tazobactam',
  'Colistin',
  'Vancomycin',
];

export interface SamplingSiteDrawerProps {
  site: SamplingSite | null;
  isOpen: boolean;
  onClose: () => void;
  onInspectCounty?: (countyName: string) => void;
}

export function SamplingSiteDrawer({
  site,
  isOpen,
  onClose,
  onInspectCounty,
}: SamplingSiteDrawerProps) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const canEditReadiness = Boolean(user && user.role !== 'viewer');
  const canManageSite = Boolean(user && (user.role === 'admin' || user.role === 'analyst'));

  const [status, setStatus] = useState<'operational' | 'low_stock' | 'stockout'>('operational');
  const [cultureMediaOk, setCultureMediaOk] = useState(true);
  const [missingAgents, setMissingAgents] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!site) return;
    setStatus(site.readiness_status ?? 'operational');
    setCultureMediaOk(site.culture_media_ok ?? true);
    setMissingAgents(site.missing_agents ?? []);
    setNotes(site.readiness_notes ?? '');
  }, [site]);

  const readinessMutation = useMutation({
    mutationFn: () => {
      if (!site) throw new Error('No site selected');
      return apiClient.post(API_ENDPOINTS.analytics.labReadiness, {
        county: site.county,
        facility_name: site.name,
        reporting_month: new Date().toISOString().slice(0, 7),
        status,
        culture_media_ok: cultureMediaOk,
        missing_agents: missingAgents,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'sampling_sites'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'county_mdr'] });
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'dashboard_summary'] });
      pushToast({ title: 'Updated facility reagent & media readiness', tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Failed to update reagent readiness',
        tone: 'error',
      });
    },
  });

  const sitePatchMutation = useMutation({
    mutationFn: (payload: { active?: boolean; touch_submission?: boolean }) => {
      if (!site) throw new Error('No site selected');
      return apiClient.patch(API_ENDPOINTS.analytics.samplingSiteById(site.id), payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['analytics', 'sampling_sites'] });
      pushToast({ title: 'Updated sentinel site status', tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Failed to update site status',
        tone: 'error',
      });
    },
  });

  const toggleMissingAgent = (agent: string) => {
    setMissingAgents((prev) =>
      prev.includes(agent) ? prev.filter((item) => item !== agent) : [...prev, agent]
    );
  };

  if (!site) {
    return (
      <Drawer isOpen={isOpen} onClose={onClose} title="Sampling site details">
        <p className="text-sm text-[var(--text-muted)]">Select a sentinel site to inspect readiness and telemetry.</p>
      </Drawer>
    );
  }

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={site.name}
      subtitle={`${site.county} · ${site.sector} · ${site.site_type}`}
    >
      <div className="space-y-6">
        {/* Site Coordinates & Reporting Telemetry */}
        <section className="space-y-3 border-b border-[var(--border-primary)] pb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <MapPin className="h-3.5 w-3.5 text-[var(--accent-teal-text)]" aria-hidden="true" />
              {site.latitude.toFixed(4)}, {site.longitude.toFixed(4)}
              {site.coords_masked && ' · ~5.5 km geomasked grid'}
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-teal-text)]" aria-hidden="true" />
              {site.eqa_status || (site.active ? 'Passed EQA' : 'Pending EQA')}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">90d Isolates</p>
              <p className="font-mono text-lg font-semibold tabular-nums">{site.isolates_90d.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Live MDR %</p>
              <p className="font-mono text-lg font-semibold tabular-nums">
                {(site.mdr_rate_pct ?? 0).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">AST Completeness</p>
              <p className="font-mono text-lg font-semibold tabular-nums">
                {(site.ast_completeness_pct ?? 100).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Last Submission</p>
              <p
                className={`font-mono text-lg font-semibold tabular-nums ${
                  (site.stale_days ?? 0) >= 30 ? 'text-[var(--status-warning-text)]' : ''
                }`}
              >
                {site.stale_days ?? 0}d ago
              </p>
            </div>
          </div>

          {(site.active_ipc_clusters ?? 0) > 0 && (
            <p className="text-xs font-medium text-[var(--status-critical-text)]">
              {site.active_ipc_clusters} active 14-day nosocomial IPC cluster(s) detected at this facility.
            </p>
          )}
        </section>

        {/* Inline Reagent & Culture Media Readiness Editor */}
        <section className="space-y-4">
          <div>
            <h3 className="font-display text-sm font-semibold">Laboratory Reagent &amp; Media Readiness</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Updates diagnostic blind-spot flags across the national choropleth and antibiogram matrix.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Reagent readiness status">
              {([
                { id: 'operational', label: 'Operational' },
                { id: 'low_stock', label: 'Low Stock' },
                { id: 'stockout', label: 'Stockout' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!canEditReadiness}
                  onClick={() => setStatus(opt.id)}
                  className={`px-3 py-1.5 rounded-[var(--radius-btn)] border text-xs cursor-pointer transition-colors ${
                    status === opt.id
                      ? opt.id === 'stockout'
                        ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)] font-medium'
                        : opt.id === 'low_stock'
                          ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)] font-medium'
                          : 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] border-[var(--accent-teal-border)] font-medium'
                      : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEditReadiness}
                checked={cultureMediaOk}
                onChange={(e) => setCultureMediaOk(e.target.checked)}
                className="accent-[var(--accent-teal)]"
              />
              <span>Blood &amp; MacConkey / Mueller-Hinton culture media available</span>
            </label>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-[var(--text-muted)]">Missing AST Disks / E-test Reagents</p>
              <div className="flex flex-wrap gap-1.5">
                {DISK_AGENTS.map((agent) => {
                  const selected = missingAgents.includes(agent);
                  return (
                    <button
                      key={agent}
                      type="button"
                      disabled={!canEditReadiness}
                      onClick={() => toggleMissingAgent(agent)}
                      className={`px-2 py-1 text-[11px] rounded-[var(--radius-btn)] border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)] font-medium'
                          : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border-primary)]'
                      }`}
                    >
                      {agent}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="site-readiness-notes" className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                Supply Chain / Lab Lead Notes
              </label>
              <textarea
                id="site-readiness-notes"
                rows={2}
                disabled={!canEditReadiness}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Awaiting KEMSA Meropenem 10ug disk replenishment..."
                className="w-full px-3 py-2 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
            </div>

            {canEditReadiness && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  loading={readinessMutation.isPending}
                  onClick={() => readinessMutation.mutate()}
                >
                  Save Readiness Status
                </Button>
              </div>
            )}
          </div>
        </section>

        {/* Site Governance & Navigation */}
        <section className="space-y-3 border-t border-[var(--border-primary)] pt-5">
          <h3 className="font-display text-sm font-semibold">Sentinel Operations &amp; Links</h3>
          <div className="flex flex-wrap items-center gap-2">
            {canManageSite && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={sitePatchMutation.isPending}
                  onClick={() => sitePatchMutation.mutate({ active: !site.active })}
                >
                  {site.active ? 'Mark Site Inactive' : 'Activate Site'}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={sitePatchMutation.isPending}
                  onClick={() => sitePatchMutation.mutate({ touch_submission: true })}
                >
                  Record Heartbeat Ping
                </Button>
              </>
            )}

            {onInspectCounty && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onClose();
                  onInspectCounty(site.county);
                }}
              >
                Open {site.county} County Drawer
              </Button>
            )}

            <Link
              to={`/history`}
              onClick={onClose}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-teal-text)] hover:underline ml-auto"
            >
              View Isolate History
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    </Drawer>
  );
}
