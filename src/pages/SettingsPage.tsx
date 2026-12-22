import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { CAPABILITY_ACCESS_MATRIX, getRoleAccessSpec } from '@/src/config/roles';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { Button, Card, Modal, useToast } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import type { AuthUser, UserRole } from '@/src/types/auth';

interface ExportDataResponse {
  user: AuthUser;
  recent_audit_events: Array<{
    id: string;
    action: string;
    resource: string;
    result: string;
    timestamp: string;
  }>;
  exported_at: string;
}

export function SettingsPage() {
  const { user, changePassword } = useAuth();
  const { theme, setTheme, density, setDensity, reducedMotion, setReducedMotion } = useTheme();
  const { pushToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [minEmailSeverity, setMinEmailSeverity] = useState('High');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const exportMutation = useMutation({
    mutationFn: () => apiClient.get<ExportDataResponse>(API_ENDPOINTS.auth.exportData),
    onSuccess: (data) => {
      const rows = [
        'record_type,field_or_action,value_or_resource,timestamp',
        `profile,email,${data.user.email},${data.exported_at}`,
        `profile,role,${data.user.role},${data.exported_at}`,
        `profile,county,${data.user.county ?? 'National'},${data.exported_at}`,
        ...data.recent_audit_events.map(
          (ev) => `audit,${ev.action},${ev.resource} (${ev.result}),${ev.timestamp}`
        ),
      ];
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'amr-nexus-my-data.csv';
      link.click();
      URL.revokeObjectURL(url);
      pushToast({ title: 'Personal account & audit CSV downloaded', tone: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to export account data',
        tone: 'critical',
      });
    },
  });

  const deleteRequestMutation = useMutation({
    mutationFn: () =>
      apiClient.post<{ status: string; message: string }>(API_ENDPOINTS.auth.deleteRequest, {}),
    onSuccess: (res) => {
      setDeleteModalOpen(false);
      pushToast({ title: res.message || 'Account deletion request submitted to DPO', tone: 'info' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to submit deletion request',
        tone: 'critical',
      });
    },
  });

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || newPassword.length < 12) {
      pushToast({ title: 'Enter current password and a strong password (>= 12 chars with upper, lower, digit, symbol)', tone: 'warning' });
      return;
    }
    try {
      await changePassword({ current_password: currentPassword, new_password: newPassword });
      setCurrentPassword('');
      setNewPassword('');
      pushToast({ title: 'Password updated', tone: 'success' });
    } catch (err) {
      pushToast({
        title: isApiError(err) ? err.message : 'Failed to update password',
        tone: 'critical',
      });
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Account & Preferences</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Signed in as <span className="font-mono">{user?.email}</span> ({user?.role})
        </p>
      </div>

      {/* Display & Accessibility */}
      <Card padding="md" className="space-y-4">
        <h2 className="font-display text-base font-semibold">Theme, density & motion</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label htmlFor="pref-theme" className="block font-medium text-[var(--text-secondary)]">Theme</label>
            <select
              id="pref-theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
              className="mt-1 w-full min-h-[38px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="dark">Dark (Deep Navy)</option>
              <option value="light">Light (Neutral)</option>
            </select>
          </div>
          <div>
            <label htmlFor="pref-density" className="block font-medium text-[var(--text-secondary)]">Table density</label>
            <select
              id="pref-density"
              value={density}
              onChange={(e) => setDensity(e.target.value as 'comfortable' | 'compact')}
              className="mt-1 w-full min-h-[38px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </select>
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={(e) => setReducedMotion(e.target.checked)}
                className="accent-[var(--accent-teal)]"
              />
              <span>Reduced motion</span>
            </label>
          </div>
        </div>
      </Card>

      {/* Notifications & Password */}
      <Card padding="md" className="space-y-4">
        <h2 className="font-display text-base font-semibold">Notification threshold & security</h2>
        <div className="text-xs">
          <label htmlFor="email-thresh" className="block font-medium text-[var(--text-secondary)]">
            Minimum alert severity for email notifications
          </label>
          <select
            id="email-thresh"
            value={minEmailSeverity}
            onChange={(e) => {
              setMinEmailSeverity(e.target.value);
              pushToast({ title: 'Notification preference updated', tone: 'info' });
            }}
            className="mt-1 w-full max-w-xs min-h-[38px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          >
            <option value="Critical">Critical only</option>
            <option value="High">High & Critical</option>
            <option value="Medium">Medium & above</option>
          </select>
        </div>

        <form onSubmit={(e) => void handlePasswordChange(e)} className="pt-3 border-t border-[var(--border-primary)] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-xs">
          <div>
            <label htmlFor="cur-pw" className="block font-medium text-[var(--text-secondary)]">Current password</label>
            <input
              id="cur-pw"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
          <div>
            <label htmlFor="new-pw" className="block font-medium text-[var(--text-secondary)]">New password</label>
            <input
              id="new-pw"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
          <Button type="submit" variant="secondary" size="md">
            Change password
          </Button>
        </form>
      </Card>

      {/* Role Capability Matrix */}
      {user && (
        <Card padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">Module &amp; Capability Access Matrix</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Active role: <span className="font-medium text-[var(--text-primary)]">{getRoleAccessSpec(user.role).title}</span> ({getRoleAccessSpec(user.role).scopeLabel})
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-medium">Module / Capability</th>
                  {(['admin', 'analyst', 'clinician', 'viewer'] as UserRole[]).map((roleKey) => (
                    <th
                      key={roleKey}
                      className={`py-2 px-2.5 font-medium capitalize ${
                        user.role === roleKey ? 'text-[var(--accent-teal-text)] font-semibold' : ''
                      }`}
                    >
                      {roleKey}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {CAPABILITY_ACCESS_MATRIX.map((row) => (
                  <tr key={row.capability}>
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{row.capability}</td>
                    {(['admin', 'analyst', 'clinician', 'viewer'] as UserRole[]).map((roleKey) => {
                      const level = row[roleKey];
                      const isActive = user.role === roleKey;
                      const toneClass =
                        level === 'Restricted'
                          ? 'text-[var(--text-muted)]'
                          : level === 'Read-only'
                            ? 'text-[var(--status-warning-text)]'
                            : 'text-[var(--status-success-text)]';
                      return (
                        <td
                          key={roleKey}
                          className={`py-2 px-2.5 whitespace-nowrap ${toneClass} ${
                            isActive ? 'bg-[var(--bg-secondary)] font-semibold' : ''
                          }`}
                        >
                          {level}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Privacy & Data (DPA 2019) */}
      <Card padding="md" className="space-y-3">
        <h2 className="font-display text-base font-semibold">Privacy & Data (Kenya DPA 2019)</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            loading={exportMutation.isPending}
            onClick={() => exportMutation.mutate()}
            leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Download my data (CSV)
          </Button>
          <Button variant="danger" size="sm" onClick={() => setDeleteModalOpen(true)}>
            Request account deletion
          </Button>
        </div>
      </Card>

      <Modal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Request account deletion"
        description="Your request is routed to the Ministry of Health Data Protection Officer and system administrator."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDeleteModalOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleteRequestMutation.isPending}
              onClick={() => deleteRequestMutation.mutate()}
            >
              Submit request
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Statutory public-health audit records linked to your role are retained in accordance with Kenya Data Protection Act 2019 exemptions.
        </p>
      </Modal>
    </div>
  );
}
