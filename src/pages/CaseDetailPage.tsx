import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, FileDown, GitMerge, Lock, Printer, Split } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  Card,
  DisclaimerBanner,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Modal,
  useToast,
} from '@/src/design-system/primitives';
import { exportClinicalPdf } from '@/src/lib/pdfExport';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import { detectPotentialPii } from '@/src/lib/standards';
import type { CaseRecord } from '@/src/types/amr';

export function CaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const [noteInput, setNoteInput] = useState('');
  const [mergeOpen, setMergeOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const notePiiWarnings = useMemo(() => detectPotentialPii(noteInput), [noteInput]);

  const caseQuery = useQuery({
    queryKey: queryKeys.cases.byId(id || ''),
    queryFn: () => apiClient.get<CaseRecord>(API_ENDPOINTS.cases.byId(id || '')),
    enabled: Boolean(id),
    staleTime: STALE_TIMES.cases,
  });

  const allCasesQuery = useQuery({
    queryKey: queryKeys.cases.list(),
    queryFn: () => apiClient.get<{ items: CaseRecord[] }>(API_ENDPOINTS.cases.list),
    enabled: mergeOpen,
    staleTime: STALE_TIMES.cases,
  });

  const invalidateCase = () => {
    if (id) {
      void rqClient.invalidateQueries({ queryKey: queryKeys.cases.byId(id) });
    }
    void rqClient.invalidateQueries({ queryKey: queryKeys.cases.all });
  };

  const addNoteMutation = useMutation({
    mutationFn: (note: string) =>
      apiClient.post<CaseRecord>(API_ENDPOINTS.cases.notes(id || ''), { note }),
    onSuccess: () => {
      setNoteInput('');
      invalidateCase();
      pushToast({ title: 'Append-only note recorded', tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to append note.', tone: 'error' });
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: (action: 'close' | 'reopen') =>
      apiClient.post<CaseRecord>(
        action === 'close' ? API_ENDPOINTS.cases.close(id || '') : API_ENDPOINTS.cases.reopen(id || '')
      ),
    onSuccess: (updated) => {
      invalidateCase();
      pushToast({ title: `Case ${updated.status}`, tone: 'info' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to update case status.', tone: 'error' });
    },
  });

  const mergeMutation = useMutation({
    mutationFn: (sourceCaseId: string) =>
      apiClient.post<CaseRecord>(API_ENDPOINTS.cases.merge, {
        target_case_id: id,
        source_case_id: sourceCaseId,
      }),
    onSuccess: (_, sourceCaseId) => {
      setMergeOpen(false);
      setMergeTargetId('');
      invalidateCase();
      pushToast({ title: `Merged ${sourceCaseId} into ${id}`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to merge cases.', tone: 'error' });
    },
  });

  const splitMutation = useMutation({
    mutationFn: () =>
      apiClient.post<{ parent_case: CaseRecord; new_case_id: string }>(
        API_ENDPOINTS.cases.split(id || '')
      ),
    onSuccess: (res) => {
      setSplitOpen(false);
      invalidateCase();
      pushToast({ title: `Split isolate into ${res.new_case_id}`, tone: 'success' });
    },
    onError: (err) => {
      setSplitOpen(false);
      pushToast({ title: isApiError(err) ? err.message : 'Unable to split case.', tone: 'warning' });
    },
  });

  if (caseQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={3} />;
  }

  if (caseQuery.isError) {
    if (isApiError(caseQuery.error) && caseQuery.error.status === 404) {
      return (
        <EmptyState
          title="Case not found"
          description={`No case with identifier ${id} was found.`}
          action={
            <Link to="/cases">
              <Button variant="secondary" size="sm">
                Back to Cases
              </Button>
            </Link>
          }
        />
      );
    }
    return (
      <ErrorState
        message={isApiError(caseQuery.error) ? caseQuery.error.message : 'Failed to load case.'}
        onRetry={() => void caseQuery.refetch()}
      />
    );
  }

  const caseRecord = caseQuery.data;
  if (!caseRecord) return null;

  const otherCases = (allCasesQuery.data?.items ?? []).filter((c) => c.id !== caseRecord.id);

  const handleExportPdf = async () => {
    await exportClinicalPdf({
      title: `Case Report (${caseRecord.id})`,
      subtitle: `${caseRecord.patient_id_hash} · ${caseRecord.facility_name} (${caseRecord.county})`,
      sections: [
        {
          heading: 'Case Overview',
          lines: [
            `Pathogen: ${caseRecord.primary_pathogen} | Sector: ${caseRecord.sector} | Status: ${caseRecord.status}`,
            `Validation State: ${caseRecord.validation_state} | Linked Isolates: ${caseRecord.isolate_ids.join(', ')}`,
          ],
        },
        {
          heading: 'Case Antibiogram',
          lines: caseRecord.antibiogram.map(
            (ab) =>
              `${ab.antibiotic} (${ab.aware_class}): S=${ab.susceptible_n}, I=${ab.intermediate_n}, R=${ab.resistant_n} (n=${ab.tested_n})`
          ),
        },
      ],
      filename: `amr-case-${caseRecord.id}.pdf`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/cases" className="inline-flex items-center gap-1 text-xs text-[var(--accent-teal-text)] hover:underline no-print">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Cases</span>
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-semibold tracking-tight font-mono">
              {caseRecord.id}
            </h1>
            <Badge preset="validation" label={caseRecord.validation_state} />
            <Badge tone={caseRecord.status === 'open' ? 'info' : 'neutral'} label={caseRecord.status} />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            <span className="font-mono">{caseRecord.patient_id_hash}</span> ·{' '}
            <span className="italic">{caseRecord.primary_pathogen}</span> · {caseRecord.facility_name} ({caseRecord.county})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <Button variant="secondary" size="sm" onClick={() => window.print()} leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}>
            Print
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleExportPdf()} leftIcon={<FileDown className="h-3.5 w-3.5" aria-hidden="true" />}>
            Download PDF
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setMergeOpen(true)} leftIcon={<GitMerge className="h-3.5 w-3.5" aria-hidden="true" />}>
            Merge
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setSplitOpen(true)} leftIcon={<Split className="h-3.5 w-3.5" aria-hidden="true" />}>
            Split
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={toggleStatusMutation.isPending}
            onClick={() => toggleStatusMutation.mutate(caseRecord.status === 'open' ? 'close' : 'reopen')}
            leftIcon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {caseRecord.status === 'open' ? 'Close case' : 'Reopen case'}
          </Button>
        </div>
      </div>

      <DisclaimerBanner />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Per-case Antibiogram */}
          <Card padding="md" className="space-y-3">
            <h2 className="font-display text-base font-semibold">Per-case Antibiogram</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Antibiotic</th>
                    <th className="py-2 pr-3">AWaRe</th>
                    <th className="py-2 pr-3 text-right">S</th>
                    <th className="py-2 pr-3 text-right">I</th>
                    <th className="py-2 pr-3 text-right">R</th>
                    <th className="py-2 text-right">Tested (n)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {caseRecord.antibiogram.map((ab) => (
                    <tr key={ab.antibiotic}>
                      <td className="py-2 pr-3 font-medium">{ab.antibiotic}</td>
                      <td className="py-2 pr-3"><Badge preset="aware" label={ab.aware_class} /></td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{ab.susceptible_n}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{ab.intermediate_n}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{ab.resistant_n}</td>
                      <td className="py-2 text-right font-mono tabular-nums">n={ab.tested_n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Event Timeline */}
          <Card padding="md" className="space-y-3">
            <h2 className="font-display text-base font-semibold">Case Event Timeline</h2>
            <ul className="divide-y divide-[var(--border-primary)]">
              {caseRecord.events.map((ev) => (
                <li key={ev.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold uppercase text-[var(--accent-teal-text)]">
                      {ev.type}
                    </span>
                    <span className="font-mono text-[var(--text-muted)]">
                      {ev.actor} · {ev.timestamp}
                    </span>
                  </div>
                  <p className="text-[var(--text-secondary)]">{ev.summary}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        {/* Right Column: Append-only Notes & Links */}
        <div className="space-y-4">
          <Card padding="md" className="space-y-3">
            <h2 className="font-display text-base font-semibold">Linked Isolates & Modules</h2>
            <div className="space-y-1.5 text-xs">
              {caseRecord.isolate_ids.map((isoId) => (
                <Link
                  key={isoId}
                  to={`/history?record=${encodeURIComponent(isoId)}`}
                  className="block font-mono text-[var(--accent-teal-text)] hover:underline"
                >
                  Isolate {isoId}
                </Link>
              ))}
              <Link to="/alerts" className="block text-[var(--text-secondary)] hover:underline">
                Linked Alerts ({caseRecord.alert_ids.length})
              </Link>
              <Link to="/actions" className="block text-[var(--text-secondary)] hover:underline">
                Linked Actions ({caseRecord.action_ids.length})
              </Link>
              <Link to="/sampling-sites" className="block text-[var(--text-secondary)] hover:underline">
                Sampling Site Registry
              </Link>
            </div>
          </Card>

          <Card padding="md" className="space-y-3">
            <h2 className="font-display text-base font-semibold">Append-only Clinical Notes</h2>
            {caseRecord.notes.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No notes recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {caseRecord.notes.map((n) => (
                  <div key={n.id} className="p-2.5 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] text-xs space-y-1">
                    <p className="text-[var(--text-primary)]">{n.text}</p>
                    <p className="text-[11px] font-mono text-[var(--text-muted)]">
                      {n.author} · {n.timestamp}
                    </p>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2 pt-2 border-t border-[var(--border-primary)] no-print">
              <textarea
                rows={2}
                aria-label="Add append-only clinical note"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Add immutable note (no names, phone numbers, or national IDs)..."
                className="w-full p-2 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
              {notePiiWarnings.length > 0 && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-2 rounded bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-[11px]"
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Potential PII ({notePiiWarnings.join(', ')}). Remove identifiers before appending under Kenya DPA 2019.
                  </span>
                </div>
              )}
              <Button
                variant="primary"
                size="sm"
                loading={addNoteMutation.isPending}
                disabled={!noteInput.trim()}
                onClick={() => addNoteMutation.mutate(noteInput.trim())}
              >
                Append note
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Merge Confirmation Modal */}
      <Modal
        isOpen={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="Merge another case into this case"
        description="Review exactly what will change before confirming."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setMergeOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={mergeMutation.isPending}
              disabled={!mergeTargetId}
              onClick={() => mergeMutation.mutate(mergeTargetId)}
            >
              Confirm merge
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <select
            aria-label="Select case to merge"
            value={mergeTargetId}
            onChange={(e) => setMergeTargetId(e.target.value)}
            className="w-full min-h-[38px] px-3 py-1.5 bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="">Choose source case...</option>
            {otherCases.map((oc) => (
              <option key={oc.id} value={oc.id}>
                {oc.id} ({oc.patient_id_hash} · {oc.isolate_ids.length} isolate(s))
              </option>
            ))}
          </select>
          {mergeTargetId && (
            <p className="p-2.5 rounded bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]">
              All isolates from {mergeTargetId} will be re-linked to {caseRecord.id}, and {mergeTargetId} will be closed/retired.
            </p>
          )}
        </div>
      </Modal>

      {/* Split Confirmation Modal */}
      <Modal
        isOpen={splitOpen}
        onClose={() => setSplitOpen(false)}
        title="Split isolate into new case"
        description="Review exactly what will change before confirming."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setSplitOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={splitMutation.isPending}
              onClick={() => splitMutation.mutate()}
            >
              Confirm split
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          The most recent isolate in {caseRecord.id} will be detached into a separate case episode
          with a recorded split event in both timelines.
        </p>
      </Modal>
    </div>
  );
}
