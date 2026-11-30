import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { Badge, Button, Card, ErrorState, Skeleton, useToast } from '@/src/design-system/primitives';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';

const ROLES = ['admin', 'analyst', 'clinician', 'viewer'] as const;
const CHANNELS = ['In-App', 'Email', 'SMS', 'Desktop'] as const;

interface NotificationPreferenceRow {
  role: (typeof ROLES)[number];
  min_in_app_severity: string;
  min_email_severity: string;
  min_sms_severity: string;
  min_desktop_severity: string;
  quiet_hours: string;
}

const CHANNEL_FIELD_MAP: Record<(typeof CHANNELS)[number], keyof NotificationPreferenceRow> = {
  'In-App': 'min_in_app_severity',
  Email: 'min_email_severity',
  SMS: 'min_sms_severity',
  Desktop: 'min_desktop_severity',
};

export function RoleRoutingPage() {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [simSeverity, setSimSeverity] = useState<'Critical' | 'High' | 'Medium' | 'Low'>('Critical');
  const [simRole, setSimRole] = useState<(typeof ROLES)[number]>('clinician');
  const [quietHours, setQuietHours] = useState('22:00–06:00 EAT (Critical bypasses quiet hours)');

  const prefsQuery = useQuery({
    queryKey: queryKeys.notifications.preferences,
    queryFn: () =>
      apiClient.get<{ items: NotificationPreferenceRow[] }>(API_ENDPOINTS.notifications.preferences),
    staleTime: STALE_TIMES.reference,
  });

  const statusQuery = useQuery({
    queryKey: queryKeys.notifications.status,
    queryFn: () =>
      apiClient.get<{ channels: Array<{ channel: string; status: string }> }>(
        API_ENDPOINTS.notifications.status
      ),
    staleTime: STALE_TIMES.alerts,
  });

  useEffect(() => {
    const first = prefsQuery.data?.items?.[0];
    if (first?.quiet_hours) {
      setQuietHours(first.quiet_hours);
    }
  }, [prefsQuery.data?.items]);

  const updatePrefMutation = useMutation({
    mutationFn: (payload: Partial<NotificationPreferenceRow> & { role: string }) =>
      apiClient.put<NotificationPreferenceRow>(API_ENDPOINTS.notifications.preferences, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.preferences });
      pushToast({ title: `Saved notification policy for ${updated.role}`, tone: 'info' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to save routing policy',
        tone: 'critical',
      });
    },
  });

  const testSendMutation = useMutation({
    mutationFn: () =>
      apiClient.post<{ id: string; status: string }>(API_ENDPOINTS.notifications.send, {
        channel: simulatedChannels[0] || 'In-App',
        recipient_role: simRole,
        subject: `Simulation: ${simSeverity} alert -> ${simRole}`,
        message: `Routed via: ${simulatedChannels.join(', ') || 'Suppressed'}`,
      }),
    onSuccess: () => {
      pushToast({ title: `Test notification queued for ${simRole}`, tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to dispatch test notification',
        tone: 'critical',
      });
    },
  });

  if (prefsQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (prefsQuery.isError) {
    return (
      <ErrorState
        message={isApiError(prefsQuery.error) ? prefsQuery.error.message : 'Failed to load routing rules.'}
        requestId={isApiError(prefsQuery.error) ? prefsQuery.error.requestId : undefined}
        onRetry={() => void prefsQuery.refetch()}
      />
    );
  }

  const prefMap = new Map((prefsQuery.data?.items ?? []).map((p) => [p.role, p]));
  const channelHealth = statusQuery.data?.channels ?? CHANNELS.map((channel) => ({ channel, status: 'Healthy' }));

  const getRule = (role: (typeof ROLES)[number], ch: (typeof CHANNELS)[number]) => {
    const row = prefMap.get(role);
    if (!row) return 'High+';
    return String(row[CHANNEL_FIELD_MAP[ch]] || 'High+');
  };

  const simulatedChannels = CHANNELS.filter((ch) => {
    const rule = getRule(simRole, ch);
    if (rule === 'Off') return false;
    if (simSeverity === 'Critical') return true;
    if (simSeverity === 'High') return rule !== 'Critical';
    if (simSeverity === 'Medium') return rule === 'Low+' || rule === 'Medium+';
    return rule === 'Low+';
  });

  const handleSaveQuietHours = () => {
    for (const r of ROLES) {
      updatePrefMutation.mutate({ role: r, quiet_hours: quietHours });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Alert Delivery Matrix</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Role Notification Routing
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Configure severity thresholds per channel, quiet hours, channel health, and test routing simulation.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {channelHealth.map((ch) => (
          <Card key={ch.channel} padding="sm" className="flex items-center justify-between text-xs">
            <span className="font-medium">{ch.channel} Gateway</span>
            <Badge tone={ch.status === 'Healthy' ? 'success' : 'warning'} label={ch.status} />
          </Card>
        ))}
      </div>

      <Card padding="md" className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
              <th className="py-2 pr-4">Role</th>
              {CHANNELS.map((ch) => (
                <th key={ch} className="py-2 pr-4">{ch}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-primary)]">
            {ROLES.map((role) => (
              <tr key={role}>
                <td className="py-2.5 pr-4 font-semibold capitalize">{role}</td>
                {CHANNELS.map((ch) => (
                  <td key={ch} className="py-2.5 pr-4">
                    <select
                      aria-label={`${role} ${ch} threshold`}
                      value={getRule(role, ch)}
                      disabled={updatePrefMutation.isPending}
                      onChange={(e) => {
                        const field = CHANNEL_FIELD_MAP[ch];
                        updatePrefMutation.mutate({ role, [field]: e.target.value });
                      }}
                      className="min-h-[34px] px-2 py-1 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                    >
                      <option value="Low+">Low+</option>
                      <option value="Medium+">Medium+</option>
                      <option value="High+">High+</option>
                      <option value="Critical">Critical only</option>
                      <option value="Off">Off</option>
                    </select>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card padding="md" className="space-y-3 text-xs">
          <h2 className="font-display text-base font-semibold">Quiet Hours Policy</h2>
          <input
            type="text"
            aria-label="Quiet hours rule"
            value={quietHours}
            onChange={(e) => setQuietHours(e.target.value)}
            className="w-full min-h-[38px] px-3 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          />
          <Button
            variant="secondary"
            size="sm"
            loading={updatePrefMutation.isPending}
            onClick={handleSaveQuietHours}
          >
            Save quiet hours
          </Button>
        </Card>

        <Card padding="md" className="space-y-3 text-xs">
          <h2 className="font-display text-base font-semibold">Routing Simulator</h2>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Simulate role"
              value={simRole}
              onChange={(e) => setSimRole(e.target.value as (typeof ROLES)[number])}
              className="min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <select
              aria-label="Simulate severity"
              value={simSeverity}
              onChange={(e) => setSimSeverity(e.target.value as typeof simSeverity)}
              className="min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
          <p className="text-[var(--text-secondary)]">
            Active delivery channels:{' '}
            <strong>{simulatedChannels.length > 0 ? simulatedChannels.join(', ') : 'None (suppressed)'}</strong>
          </p>
          <Button
            variant="secondary"
            size="sm"
            loading={testSendMutation.isPending}
            disabled={simulatedChannels.length === 0}
            onClick={() => testSendMutation.mutate()}
          >
            Send test notification
          </Button>
        </Card>
      </div>
    </div>
  );
}
