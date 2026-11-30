import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Plus, X } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { KENYA_COUNTIES_LIST } from '@/src/constants/kenya';
import {
  Badge,
  Button,
  Card,
  DataTable,
  type DataTableColumn,
  ErrorState,
  Modal,
  Skeleton,
  useToast,
} from '@/src/design-system/primitives';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import type { AdminUserProvisionResponse, AuthUser, UserRole } from '@/src/types/auth';

function generateBrowserPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+';
  const all = upper + lower + digits + symbols;
  const pick = (charset: string, byte: number) => charset[byte % charset.length];
  const bytes = new Uint32Array(length);
  window.crypto.getRandomValues(bytes);
  const chars = [
    pick(upper, bytes[0]),
    pick(lower, bytes[1]),
    pick(digits, bytes[2]),
    pick(symbols, bytes[3]),
  ];
  for (let i = 4; i < length; i += 1) {
    chars.push(pick(all, bytes[i]));
  }
  return chars.join('');
}

export function AdminUsersPage() {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('clinician');
  const [county, setCounty] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [issuedCredential, setIssuedCredential] = useState<{
    email: string;
    temporaryPassword: string;
    actionLabel: string;
  } | null>(null);
  const [auditTarget, setAuditTarget] = useState<{ user: AuthUser; action: 'reset' | 'toggle' } | null>(null);

  const usersQuery = useQuery({
    queryKey: queryKeys.admin.users(),
    queryFn: () => apiClient.get<{ items: AuthUser[] }>(API_ENDPOINTS.admin.users),
    staleTime: STALE_TIMES.analytics,
  });

  const createUserMutation = useMutation({
    mutationFn: (payload: {
      email: string;
      full_name: string;
      role: UserRole;
      county: string | null;
      password?: string;
    }) => apiClient.post<AdminUserProvisionResponse>(API_ENDPOINTS.admin.users, payload),
    onSuccess: (created) => {
      setEmail('');
      setFullName('');
      setInitialPassword('');
      setCreateOpen(false);
      if (created.temporary_password) {
        setIssuedCredential({
          email: created.email,
          temporaryPassword: created.temporary_password,
          actionLabel: 'New account temporary password',
        });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.users() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.auditEvents() });
      pushToast({ title: 'User created with mandatory first-login password change', tone: 'success' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to create user', tone: 'critical' });
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { role?: UserRole; is_active?: boolean; county?: string | null } }) =>
      apiClient.patch<AuthUser>(API_ENDPOINTS.admin.userById(id), payload),
    onSuccess: (updated) => {
      setAuditTarget(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.users() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.auditEvents() });
      pushToast({
        title: `Updated ${updated.email} (${updated.role}, ${updated.is_active !== false ? 'active' : 'disabled'})`,
        tone: 'info',
      });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to update user', tone: 'critical' });
    },
  });

  const resetPasswordMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.post<AdminUserProvisionResponse>(API_ENDPOINTS.admin.resetPassword(id), {}),
    onSuccess: (updated) => {
      setAuditTarget(null);
      if (updated.temporary_password) {
        setIssuedCredential({
          email: updated.email,
          temporaryPassword: updated.temporary_password,
          actionLabel: 'Reset temporary password',
        });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.users() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.auditEvents() });
      pushToast({ title: `Temporary password issued for ${updated.email}`, tone: 'info' });
    },
    onError: (err) => {
      pushToast({ title: isApiError(err) ? err.message : 'Unable to reset password', tone: 'critical' });
    },
  });

  const handleCreateUser = () => {
    if (!email.trim()) return;
    const trimmedPw = initialPassword.trim();
    createUserMutation.mutate({
      email: email.trim(),
      full_name: fullName.trim() || email.trim(),
      role,
      county: county || null,
      ...(trimmedPw ? { password: trimmedPw } : {}),
    });
  };

  const handleConfirmAuditedAction = () => {
    if (!auditTarget) return;
    if (auditTarget.action === 'reset') {
      resetPasswordMutation.mutate(auditTarget.user.id);
    } else {
      updateUserMutation.mutate({
        id: auditTarget.user.id,
        payload: { is_active: !(auditTarget.user.is_active !== false) },
      });
    }
  };

  const handleCopyIssued = () => {
    if (!issuedCredential) return;
    void navigator.clipboard
      ?.writeText(issuedCredential.temporaryPassword)
      .then(() => pushToast({ title: 'Temporary password copied to clipboard', tone: 'success' }));
  };

  const columns: DataTableColumn<AuthUser>[] = [
    {
      key: 'user',
      header: 'User',
      render: (u) => (
        <div className="text-xs">
          <p className="font-medium">{u.full_name || u.email}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role & County Scope',
      render: (u) => (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label={`Change role for ${u.email}`}
            value={u.role}
            disabled={updateUserMutation.isPending}
            onChange={(e) => {
              updateUserMutation.mutate({
                id: u.id,
                payload: { role: e.target.value as UserRole },
              });
            }}
            className="min-h-[32px] px-2 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded"
          >
            <option value="admin">admin</option>
            <option value="analyst">analyst</option>
            <option value="clinician">clinician</option>
            <option value="viewer">viewer</option>
          </select>
          <span className="text-[var(--text-muted)]">{u.county || 'National'}</span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <Badge tone={u.is_active !== false ? 'success' : 'critical'} label={u.is_active !== false ? 'Active' : 'Disabled'} />
      ),
    },
    {
      key: 'actions',
      header: 'Admin Actions',
      render: (u) => (
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setAuditTarget({ user: u, action: 'reset' })}>
            Reset password
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setAuditTarget({ user: u, action: 'toggle' })}>
            {u.is_active !== false ? 'Disable' : 'Enable'}
          </Button>
        </div>
      ),
    },
  ];

  if (usersQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (usersQuery.isError) {
    return (
      <ErrorState
        message={isApiError(usersQuery.error) ? usersQuery.error.message : 'Failed to load user directory.'}
        requestId={isApiError(usersQuery.error) ? usersQuery.error.requestId : undefined}
        onRetry={() => void usersQuery.refetch()}
      />
    );
  }

  const users = usersQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">Administration</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">User Management</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage RBAC roles, county scoping, account status, and one-time temporary passwords.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)} leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}>
          Create user
        </Button>
      </div>

      {issuedCredential && (
        <Card padding="md" className="border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]">
          <div className="flex flex-wrap items-start justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-semibold text-[var(--status-warning-text)]">
                <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{issuedCredential.actionLabel} (shown once)</span>
              </div>
              <p className="text-[var(--text-primary)]">
                Share this one-time password securely with <span className="font-mono">{issuedCredential.email}</span>. They will be required to change it immediately upon sign-in.
              </p>
              <p className="font-mono text-sm font-semibold text-[var(--text-primary)] select-all pt-1">
                {issuedCredential.temporaryPassword}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="secondary" size="sm" onClick={handleCopyIssued} leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}>
                Copy
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setIssuedCredential(null)} aria-label="Dismiss temporary password">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      <DataTable columns={columns} rows={users} rowKey={(u) => u.id} caption="System users" />

      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create new user"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" loading={createUserMutation.isPending} onClick={handleCreateUser}>
              Create user
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="u-email" className="block font-medium">Work email</label>
            <input id="u-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]" />
          </div>
          <div>
            <label htmlFor="u-name" className="block font-medium">Full name</label>
            <input id="u-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="u-role" className="block font-medium">Role</label>
              <select id="u-role" value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="mt-1 w-full min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]">
                <option value="admin">admin</option>
                <option value="analyst">analyst</option>
                <option value="clinician">clinician</option>
                <option value="viewer">viewer</option>
              </select>
            </div>
            <div>
              <label htmlFor="u-county" className="block font-medium">County scope</label>
              <select id="u-county" value={county} onChange={(e) => setCounty(e.target.value)} className="mt-1 w-full min-h-[36px] px-2.5 bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]">
                <option value="">National (all counties)</option>
                {KENYA_COUNTIES_LIST.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="u-password" className="block font-medium">Temporary password (optional)</label>
              <button
                type="button"
                onClick={() => setInitialPassword(generateBrowserPassword())}
                className="text-[11px] font-medium text-[var(--accent-teal-text)] hover:underline cursor-pointer"
              >
                Generate strong password
              </button>
            </div>
            <input
              id="u-password"
              type="text"
              autoComplete="off"
              placeholder="Leave blank to auto-generate on server"
              value={initialPassword}
              onChange={(e) => setInitialPassword(e.target.value)}
              className="mt-1 w-full min-h-[36px] px-2.5 font-mono bg-[var(--bg-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Must be at least 12 characters with upper, lower, digit, and symbol if entered manually.
            </p>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(auditTarget)}
        onClose={() => setAuditTarget(null)}
        title="Confirm audited user action"
        description="User account modifications are recorded in the security audit trail."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAuditTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              size="sm"
              loading={updateUserMutation.isPending || resetPasswordMutation.isPending}
              onClick={handleConfirmAuditedAction}
            >
              Confirm
            </Button>
          </>
        }
      >
        {auditTarget && (
          <p className="text-xs text-[var(--text-secondary)]">
            {auditTarget.action === 'reset'
              ? `Generate a new one-time temporary password for ${auditTarget.user.email} and invalidate active sessions?`
              : `${auditTarget.user.is_active !== false ? 'Disable' : 'Enable'} account for ${auditTarget.user.email}?`}
          </p>
        )}
      </Modal>
    </div>
  );
}
