import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Copy, Download, ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { CAPABILITY_ACCESS_MATRIX, getRoleAccessSpec } from '@/src/config/roles';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { Badge, Button, Card, Modal, useToast } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import type {
  AuthUser,
  BreakGlassActivateResponse,
  BreakGlassReasonCode,
  MfaSetupResponse,
  MfaVerifyResponse,
  UserRole,
} from '@/src/types/auth';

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
  const { user, changePassword, refreshUser } = useAuth();
  const { theme, setTheme, density, setDensity, reducedMotion, setReducedMotion } = useTheme();
  const { pushToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [minEmailSeverity, setMinEmailSeverity] = useState('High');
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  // TOTP MFA state (secrets and recovery codes cleared from memory when dismissed)
  const [mfaSetupData, setMfaSetupData] = useState<MfaSetupResponse | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disableMfaOpen, setDisableMfaOpen] = useState(false);
  const [disableMfaPassword, setDisableMfaPassword] = useState('');
  const [disableMfaCode, setDisableMfaCode] = useState('');

  // Emergency break-glass state
  const [breakGlassOpen, setBreakGlassOpen] = useState(false);
  const [bgCounty, setBgCounty] = useState<string>(KENYA_COUNTIES_LIST[0] || 'Nairobi');
  const [bgReason, setBgReason] = useState<BreakGlassReasonCode>('emergency_sepsis');
  const [bgJustification, setBgJustification] = useState('');
  const [activeBreakGlass, setActiveBreakGlass] = useState<BreakGlassActivateResponse | null>(null);

  const canUseBreakGlass = Boolean(user && ['admin', 'analyst', 'clinician'].includes(user.role));

  const mfaSetupMutation = useMutation({
    mutationFn: () => apiClient.post<MfaSetupResponse>(API_ENDPOINTS.auth.mfaSetup, {}),
    onSuccess: (data) => {
      setMfaSetupData(data);
      setMfaVerifyCode('');
      setRecoveryCodes(null);
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to start MFA setup.',
        tone: 'critical',
      });
    },
  });

  const mfaVerifyMutation = useMutation({
    mutationFn: (totpCode: string) =>
      apiClient.post<MfaVerifyResponse>(API_ENDPOINTS.auth.mfaVerify, { totp_code: totpCode }),
    onSuccess: async (res) => {
      setMfaSetupData(null);
      setMfaVerifyCode('');
      setRecoveryCodes(res.recovery_codes);
      await refreshUser();
      pushToast({
        title: 'Two-factor authentication enabled. Save your recovery codes now.',
        tone: 'success',
      });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Invalid 6-digit authenticator code.',
        tone: 'critical',
      });
    },
  });

  const mfaDisableMutation = useMutation({
    mutationFn: (payload: { current_password: string; totp_code: string }) =>
      apiClient.post<{ mfa_enabled: boolean }>(API_ENDPOINTS.auth.mfaDisable, payload),
    onSuccess: async () => {
      setDisableMfaOpen(false);
      setDisableMfaPassword('');
      setDisableMfaCode('');
      setRecoveryCodes(null);
      await refreshUser();
      pushToast({ title: 'Two-factor authentication disabled', tone: 'info' });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to disable MFA.',
        tone: 'critical',
      });
    },
  });

  const breakGlassMutation = useMutation({
    mutationFn: () =>
      apiClient.post<BreakGlassActivateResponse>(API_ENDPOINTS.auth.breakGlass, {
        target_county: bgCounty,
        reason_code: bgReason,
        justification: bgJustification.trim(),
      }),
    onSuccess: (res) => {
      setActiveBreakGlass(res);
      setBreakGlassOpen(false);
      setBgJustification('');
      pushToast({
        title: `Emergency access granted for ${res.target_county} (expires in 2 hours). Admin alerted.`,
        tone: 'warning',
      });
    },
    onError: (err) => {
      pushToast({
        title: isApiError(err) ? err.message : 'Unable to activate break-glass access.',
        tone: 'critical',
      });
    },
  });

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      pushToast({ title: `${label} copied`, tone: 'success' });
    } catch {
      pushToast({ title: 'Clipboard unavailable in this browser context.', tone: 'warning' });
    }
  };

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

      {/* Two-Factor Authentication (TOTP MFA) */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[var(--accent-teal-text)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold">Two-factor authentication (TOTP)</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Protects your account with a 6-digit authenticator app code and 8 single-use recovery codes.
              </p>
            </div>
          </div>
          <Badge
            tone={user?.mfa_enabled ? 'success' : 'warning'}
            label={user?.mfa_enabled ? 'MFA enabled' : 'MFA disabled'}
          />
        </div>

        {recoveryCodes && (
          <div className="p-3.5 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] space-y-2.5 text-xs">
            <p className="font-semibold">
              Save these 8 single-use recovery codes now. They will not be shown again.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
              {recoveryCodes.map((code) => (
                <code
                  key={code}
                  className="px-2 py-1 rounded bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-primary)] text-center"
                >
                  {code}
                </code>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void copyText(recoveryCodes.join('\n'), 'Recovery codes')}
                leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Copy all codes
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setRecoveryCodes(null)}
              >
                I have saved these codes
              </Button>
            </div>
          </div>
        )}

        {mfaSetupData ? (
          <div className="p-3.5 rounded-[var(--radius-card)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-3 text-xs">
            <p className="text-[var(--text-secondary)]">
              Add this setup key or URI to Google Authenticator, Authy, 1Password, or any RFC 6238 authenticator app, then enter the 6-digit code below.
            </p>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-[var(--text-secondary)]">Setup key:</span>
                <code className="px-2 py-1 rounded bg-[var(--bg-secondary)] font-mono text-[11px] break-all">
                  {mfaSetupData.secret}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void copyText(mfaSetupData.secret, 'Setup key')}
                  leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Copy
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-[var(--text-secondary)]">Provisioning URI:</span>
                <code className="px-2 py-1 rounded bg-[var(--bg-secondary)] font-mono text-[11px] break-all max-w-full">
                  {mfaSetupData.otpauth_uri}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void copyText(mfaSetupData.otpauth_uri, 'Provisioning URI')}
                  leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  Copy
                </Button>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!mfaVerifyCode.trim()) return;
                mfaVerifyMutation.mutate(mfaVerifyCode.trim());
              }}
              className="flex flex-wrap items-end gap-2 pt-2 border-t border-[var(--border-primary)]"
            >
              <div>
                <label htmlFor="mfa-verify-code" className="block font-medium text-[var(--text-secondary)]">
                  6-digit verification code
                </label>
                <input
                  id="mfa-verify-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  value={mfaVerifyCode}
                  onChange={(e) => setMfaVerifyCode(e.target.value)}
                  className="mt-1 w-40 min-h-[38px] px-2.5 font-mono bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                />
              </div>
              <Button type="submit" variant="primary" size="sm" loading={mfaVerifyMutation.isPending}>
                Verify &amp; enable MFA
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setMfaSetupData(null);
                  setMfaVerifyCode('');
                }}
              >
                Cancel
              </Button>
            </form>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {user?.mfa_enabled ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setDisableMfaOpen(true)}
              >
                Disable MFA
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                loading={mfaSetupMutation.isPending}
                onClick={() => mfaSetupMutation.mutate()}
              >
                Set up authenticator
              </Button>
            )}
          </div>
        )}
      </Card>

      {/* Emergency Break-Glass Access */}
      {canUseBreakGlass && (
        <Card padding="md" className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 text-[var(--status-warning-text)] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="font-display text-base font-semibold">Emergency break-glass access</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Request audited 2-hour cross-county read access for urgent sepsis, transfer, ICU, or outbreak cases. Administrators are alerted immediately and must review within 24 hours.
                </p>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setBreakGlassOpen(true)}>
              Activate break-glass
            </Button>
          </div>

          {activeBreakGlass && (
            <div className="p-3 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs space-y-1">
              <p className="font-semibold">
                Active session for {activeBreakGlass.target_county} ({activeBreakGlass.reason_code})
              </p>
              <p className="font-mono text-[11px]">
                ID: {activeBreakGlass.id} · Expires: {activeBreakGlass.expires_at}
              </p>
            </div>
          )}
        </Card>
      )}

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

      <Modal
        isOpen={disableMfaOpen}
        onClose={() => setDisableMfaOpen(false)}
        title="Disable two-factor authentication"
        description="Enter your current password and a valid 6-digit authenticator code to disable MFA."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDisableMfaOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              size="sm"
              loading={mfaDisableMutation.isPending}
              onClick={() =>
                mfaDisableMutation.mutate({
                  current_password: disableMfaPassword,
                  totp_code: disableMfaCode.trim(),
                })
              }
            >
              Disable MFA
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="disable-mfa-pw" className="block font-medium text-[var(--text-secondary)]">
              Current password
            </label>
            <input
              id="disable-mfa-pw"
              type="password"
              value={disableMfaPassword}
              onChange={(e) => setDisableMfaPassword(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
          <div>
            <label htmlFor="disable-mfa-code" className="block font-medium text-[var(--text-secondary)]">
              6-digit authenticator code
            </label>
            <input
              id="disable-mfa-code"
              type="text"
              inputMode="numeric"
              placeholder="123456"
              value={disableMfaCode}
              onChange={(e) => setDisableMfaCode(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 font-mono bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={breakGlassOpen}
        onClose={() => setBreakGlassOpen(false)}
        title="Activate emergency break-glass access"
        description="Grants 2 hours of audited cross-county read access and alerts system administrators immediately."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setBreakGlassOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              size="sm"
              loading={breakGlassMutation.isPending}
              disabled={bgJustification.trim().length < 10}
              onClick={() => breakGlassMutation.mutate()}
            >
              Activate 2-hour access
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="bg-county" className="block font-medium text-[var(--text-secondary)]">
              Target county
            </label>
            <select
              id="bg-county"
              value={bgCounty}
              onChange={(e) => setBgCounty(e.target.value)}
              className="mt-1 w-full min-h-[38px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              {KENYA_COUNTIES_LIST.map((county) => (
                <option key={county} value={county}>
                  {county}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bg-reason" className="block font-medium text-[var(--text-secondary)]">
              Clinical reason code
            </label>
            <select
              id="bg-reason"
              value={bgReason}
              onChange={(e) => setBgReason(e.target.value as BreakGlassReasonCode)}
              className="mt-1 w-full min-h-[38px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            >
              <option value="emergency_sepsis">Emergency sepsis management</option>
              <option value="patient_transfer">Cross-county patient transfer</option>
              <option value="outbreak_investigation">Active outbreak investigation</option>
              <option value="code_blue_icu">Code blue / ICU emergency</option>
            </select>
          </div>
          <div>
            <label htmlFor="bg-justification" className="block font-medium text-[var(--text-secondary)]">
              Clinical justification (minimum 10 characters)
            </label>
            <textarea
              id="bg-justification"
              rows={3}
              value={bgJustification}
              onChange={(e) => setBgJustification(e.target.value)}
              placeholder="Do not include patient names or national ID numbers."
              className="mt-1 w-full p-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
