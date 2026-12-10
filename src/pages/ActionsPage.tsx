import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  Modal,
  StatCard,
  useToast,
} from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { ActionItem } from '@/src/types/amr';

export function ActionsPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const [newOpen, setNewOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [alertClass, setAlertClass] = useState('Stewardship / IPC Response');
  const [county, setCounty] = useState(user?.county || 'Nairobi');
  const [assignee, setAssignee] = useState(user?.full_name || user?.email || '');
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  );
  const [stepsText, setStepsText] = useState(
    'Verify diagnostic culture & AST susceptibility\nInitiate IPC contact precautions / stewardship huddle\nDocument resolution confirmation'
  );

  const [assigneeDrafts, setAssigneeDrafts] = useState<Record<string, string>>({});
  const [blockerDrafts, setBlockerDrafts] = useState<Record<string, string>>({});

  const actionsQuery = useQuery({
    queryKey: queryKeys.actions.list(),
    queryFn: () => apiClient.get<{ items: ActionItem[] }>(API_ENDPOINTS.actions.list),
    staleTime: STALE_TIMES.analytics,
  });

  const createActionMutation = useMutation({
    mutationFn: () =>
      apiClient.post<ActionItem>(API_ENDPOINTS.actions.create, {
        title: title.trim(),
        alert_class: alertClass.trim(),
        county,
        assignee: assignee.trim() || user?.email || 'Assigned Lead',
        due_date: dueDate,
        playbook_steps: stepsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: (created) => {
      setNewOpen(false);
      setTitle('');
      void rqClient.invalidateQueries({ queryKey: queryKeys.actions.all });
      pushToast({ title: `Action ${created.id} created`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to create action playbook.',
        tone: 'error',
      });
    },
  });

  const updateActionMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      apiClient.patch<ActionItem>(API_ENDPOINTS.actions.update(id), patch),
    onSuccess: (updated) => {
      void rqClient.invalidateQueries({ queryKey: queryKeys.actions.all });
      pushToast({ title: `Action ${updated.id} updated`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to update action.',
        tone: 'error',
      });
    },
  });

  if (actionsQuery.isLoading) {
    return <LoadingSkeleton variant="card" count={3} />;
  }

  if (actionsQuery.isError) {
    return (
      <ErrorState
        message={isApiError(actionsQuery.error) ? actionsQuery.error.message : 'Failed to load actions.'}
        onRetry={() => void actionsQuery.refetch()}
      />
    );
  }

  const actions = actionsQuery.data?.items ?? [];
  const completed = actions.filter((a) => a.status === 'completed').length;

  const toggleStep = (act: ActionItem, step: string) => {
    const current = new Set(act.completed_steps ?? []);
    if (current.has(step)) {
      current.delete(step);
    } else {
      current.add(step);
    }
    const nextSteps = Array.from(current);
    const nextStatus =
      act.status === 'completed'
        ? 'completed'
        : nextSteps.length > 0
          ? 'in_progress'
          : 'open';
    updateActionMutation.mutate({
      id: act.id,
      patch: { completed_steps: nextSteps, status: nextStatus },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Response Playbooks</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Action Tracker</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Interactive response playbooks with step check-offs, owner reassignment, blocker notes, and SLA tracking.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => setNewOpen(true)}
          leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          New Action
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total actions" value={actions.length} />
        <StatCard label="Completed" value={completed} n={actions.length} />
        <StatCard label="SLA breached" value={actions.filter((a) => a.sla_status === 'breached').length} />
      </div>

      {actions.length === 0 ? (
        <EmptyState
          title="No active interventions"
          description="Create a new corrective surveillance action or launch one from an Alert or Hotspot."
        />
      ) : (
        <div className="space-y-3">
          {actions.map((act) => {
            const doneSteps = act.completed_steps ?? [];
            const draftAssignee = assigneeDrafts[act.id] ?? act.assignee;
            const draftBlocker = blockerDrafts[act.id] ?? (act.blocker_note || '');
            return (
              <Card key={act.id} padding="md" className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge preset="sla" label={act.sla_status} />
                      <Badge
                        tone={act.status === 'completed' ? 'success' : act.status === 'in_progress' ? 'warning' : 'info'}
                        label={act.status.replace('_', ' ')}
                      />
                      <span className="text-xs text-[var(--text-muted)]">
                        {act.alert_class} · {act.county}
                        {act.linked_alert_id ? ` · Alert ${act.linked_alert_id}` : ''}
                      </span>
                    </div>
                    <h2 className="mt-1 font-display text-base font-semibold">{act.title}</h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Owner: <strong>{act.assignee}</strong> · Due: <span className="font-mono tabular-nums">{act.due_date}</span> ·{' '}
                      <span className="font-mono tabular-nums">
                        {doneSteps.length}/{act.playbook_steps.length} steps
                      </span>
                    </p>
                  </div>
                  {act.status !== 'completed' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      loading={updateActionMutation.isPending}
                      onClick={() =>
                        updateActionMutation.mutate({
                          id: act.id,
                          patch: {
                            status: 'completed',
                            sla_status: 'met',
                            completed_steps: act.playbook_steps,
                          },
                        })
                      }
                    >
                      Mark completed
                    </Button>
                  ) : (
                    <Badge tone="success" label="Completed" />
                  )}
                </div>

                <div className="pt-2 border-t border-[var(--border-primary)] space-y-1.5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">Playbook steps</p>
                  <div className="space-y-1.5">
                    {act.playbook_steps.map((step) => {
                      const isDone = doneSteps.includes(step);
                      return (
                        <label
                          key={step}
                          className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isDone}
                            disabled={updateActionMutation.isPending}
                            onChange={() => toggleStep(act, step)}
                            className="mt-0.5 accent-[var(--accent-teal)]"
                          />
                          <span className={isDone ? 'line-through text-[var(--text-muted)]' : ''}>
                            {step}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {act.status !== 'completed' && (
                  <div className="pt-2 border-t border-[var(--border-primary)] grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Reassign owner for ${act.id}`}
                        value={draftAssignee}
                        onChange={(e) =>
                          setAssigneeDrafts((prev) => ({ ...prev, [act.id]: e.target.value }))
                        }
                        placeholder="Assignee name/email"
                        className="flex-1 min-h-[34px] px-2.5 py-1 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!draftAssignee.trim() || draftAssignee.trim() === act.assignee}
                        onClick={() =>
                          updateActionMutation.mutate({
                            id: act.id,
                            patch: { assignee: draftAssignee.trim() },
                          })
                        }
                      >
                        Reassign
                      </Button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Blocker note for ${act.id}`}
                        value={draftBlocker}
                        onChange={(e) =>
                          setBlockerDrafts((prev) => ({ ...prev, [act.id]: e.target.value }))
                        }
                        placeholder="Add blocker note (e.g., awaiting reagent delivery)..."
                        className="flex-1 min-h-[34px] px-2.5 py-1 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          updateActionMutation.mutate({
                            id: act.id,
                            patch: { blocker_note: draftBlocker.trim() || null },
                          })
                        }
                      >
                        Save blocker
                      </Button>
                    </div>
                  </div>
                )}

                {act.blocker_note && act.status === 'completed' && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Logged blocker note: {act.blocker_note}
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={newOpen}
        onClose={() => setNewOpen(false)}
        title="Launch New Action Playbook"
        description="Assign a county/facility response playbook with named accountability and due date."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={createActionMutation.isPending}
              disabled={title.trim().length < 3}
              onClick={() => createActionMutation.mutate()}
            >
              Create Action
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="act-title" className="block font-medium text-[var(--text-secondary)]">
              Action Title
            </label>
            <input
              id="act-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Audit carbapenem prescribing in ICU Ward B"
              className="mt-1 w-full min-h-[36px] px-2.5 py-1 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="act-class" className="block font-medium text-[var(--text-secondary)]">
                Alert / Response Class
              </label>
              <input
                id="act-class"
                type="text"
                value={alertClass}
                onChange={(e) => setAlertClass(e.target.value)}
                className="mt-1 w-full min-h-[36px] px-2.5 py-1 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
            </div>
            <div>
              <label htmlFor="act-county" className="block font-medium text-[var(--text-secondary)]">
                County
              </label>
              <select
                id="act-county"
                disabled={Boolean(user?.county)}
                value={county}
                onChange={(e) => setCounty(e.target.value)}
                className="mt-1 w-full min-h-[36px] px-2.5 py-1 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              >
                {KENYA_COUNTIES_LIST.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="act-assignee" className="block font-medium text-[var(--text-secondary)]">
                Assignee
              </label>
              <input
                id="act-assignee"
                type="text"
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                className="mt-1 w-full min-h-[36px] px-2.5 py-1 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
            </div>
            <div>
              <label htmlFor="act-due" className="block font-medium text-[var(--text-secondary)]">
                Due Date
              </label>
              <input
                id="act-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full min-h-[36px] px-2.5 py-1 font-mono bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="act-steps" className="block font-medium text-[var(--text-secondary)]">
              Playbook Steps (one per line)
            </label>
            <textarea
              id="act-steps"
              rows={4}
              value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              className="mt-1 w-full p-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
