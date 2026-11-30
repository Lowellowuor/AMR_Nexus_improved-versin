import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatCard,
  useToast,
} from '@/src/design-system/primitives';
import { STALE_TIMES } from '@/src/lib/queryClient';
import type { ActionItem } from '@/src/types/amr';

export function ActionsPage() {
  const { pushToast } = useToast();
  const rqClient = useQueryClient();

  const actionsQuery = useQuery({
    queryKey: ['actions'] as const,
    queryFn: () => apiClient.get<{ items: ActionItem[] }>(API_ENDPOINTS.actions.list),
    staleTime: STALE_TIMES.analytics,
  });

  const updateActionMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.patch<ActionItem>(API_ENDPOINTS.actions.update(id), {
        status: 'completed',
        sla_status: 'met',
      }),
    onSuccess: (updated) => {
      void rqClient.invalidateQueries({ queryKey: ['actions'] });
      pushToast({ title: `Action ${updated.id} completed`, tone: 'success' });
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

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Response Playbooks</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Action Tracker</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Named assignees, due dates, SLA status, and alert-class response playbooks.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total actions" value={actions.length} />
        <StatCard label="Completed" value={completed} n={actions.length} />
        <StatCard label="SLA breached" value={actions.filter((a) => a.sla_status === 'breached').length} />
      </div>

      {actions.length === 0 ? (
        <EmptyState
          title="No active interventions"
          description="No corrective surveillance actions are currently assigned for your scope."
        />
      ) : (
        <div className="space-y-3">
          {actions.map((act) => (
            <Card key={act.id} padding="md" className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge preset="sla" label={act.sla_status} />
                    <span className="text-xs text-[var(--text-muted)]">
                      {act.alert_class} · {act.county}
                    </span>
                  </div>
                  <h2 className="mt-1 font-display text-base font-semibold">{act.title}</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Assignee: <strong>{act.assignee}</strong> · Due: <span className="font-mono">{act.due_date}</span>
                  </p>
                </div>
                {act.status !== 'completed' ? (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={updateActionMutation.isPending}
                    onClick={() => updateActionMutation.mutate(act.id)}
                  >
                    Mark completed
                  </Button>
                ) : (
                  <Badge tone="success" label="Completed" />
                )}
              </div>

              <div className="pt-2 border-t border-[var(--border-primary)]">
                <p className="text-xs font-medium text-[var(--text-muted)] mb-1">Playbook steps</p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-[var(--text-secondary)]">
                  {act.playbook_steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
