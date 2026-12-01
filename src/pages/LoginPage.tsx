import React, { useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Check, KeyRound, Lock, Moon, Shield, Sun } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import {
  getGroupedModulesForRole,
  getRoleAccessSpec,
  ROLE_ACCESS_SPECS,
} from '@/src/config/roles';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { Button, Card, IconButton } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import type { BootstrapStatusResponse, UserRole } from '@/src/types/auth';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid work email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

const bootstrapSchema = z
  .object({
    full_name: z.string().trim().min(2, 'Enter administrator full name.'),
    email: z.string().trim().email('Enter a valid work email address.'),
    password: z
      .string()
      .min(12, 'Password must be at least 12 characters.')
      .regex(/[A-Z]/, 'Include at least one uppercase letter.')
      .regex(/[a-z]/, 'Include at least one lowercase letter.')
      .regex(/[0-9]/, 'Include at least one number.')
      .regex(/[^A-Za-z0-9]/, 'Include at least one symbol.'),
    confirm_password: z.string().min(1, 'Confirm administrator password.'),
    bootstrap_token: z.string().optional(),
  })
  .refine((data) => data.password === data.confirm_password, {
    path: ['confirm_password'],
    message: 'Passwords do not match.',
  });

type LoginFormValues = z.infer<typeof loginSchema>;
type BootstrapFormValues = z.infer<typeof bootstrapSchema>;

const COMPARISON_ROWS: Array<{
  capability: string;
  admin: string;
  analyst: string;
  clinician: string;
  viewer: string;
}> = [
  {
    capability: 'Surveillance & Maps (10 views)',
    admin: 'View',
    analyst: 'View',
    clinician: 'View',
    viewer: 'View',
  },
  {
    capability: 'Prediction History & Alerts',
    admin: 'Read + Write',
    analyst: 'Read + Write',
    clinician: 'Read + Write',
    viewer: 'Read-only',
  },
  {
    capability: 'Predict MDR, Cases, Lab Queue',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Full',
    viewer: 'Restricted',
  },
  {
    capability: 'Clinical Guidance & Bulk Import',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Full',
    viewer: 'Restricted',
  },
  {
    capability: 'Action Tracker',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Full',
    viewer: 'Restricted',
  },
  {
    capability: 'Data Quality Audits',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Restricted',
    viewer: 'Restricted',
  },
  {
    capability: 'Reports & WHO GLASS Exports',
    admin: 'Export',
    analyst: 'Export',
    clinician: 'Export',
    viewer: 'Export',
  },
  {
    capability: 'Notification Routing & Admin',
    admin: 'Full',
    analyst: 'Restricted',
    clinician: 'Restricted',
    viewer: 'Restricted',
  },
];

export function LoginPage() {
  const { login, bootstrapAdmin, isAuthenticated, user, sessionMessage, clearSessionMessage } =
    useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');

  const fromPath =
    (location.state as { from?: string } | null)?.from || '/dashboard';

  const bootstrapQuery = useQuery({
    queryKey: ['auth', 'bootstrap-status'],
    queryFn: () =>
      apiClient.get<BootstrapStatusResponse>(API_ENDPOINTS.auth.bootstrapStatus, {
        skipAuthRedirect: true,
      }),
    retry: 1,
    staleTime: 30_000,
  });

  const needsSetup = Boolean(bootstrapQuery.data?.needs_setup);
  const requiresBootstrapToken = Boolean(bootstrapQuery.data?.requires_token);

  const {
    register: registerLogin,
    handleSubmit: handleLoginSubmit,
    formState: { errors: loginErrors, isSubmitting: isLoginSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const {
    register: registerBootstrap,
    handleSubmit: handleBootstrapSubmit,
    formState: { errors: bootstrapErrors, isSubmitting: isBootstrapSubmitting },
  } = useForm<BootstrapFormValues>({
    resolver: zodResolver(bootstrapSchema),
    defaultValues: { full_name: '', email: '', password: '', confirm_password: '', bootstrap_token: '' },
  });

  const activeRoleSpec = useMemo(() => getRoleAccessSpec(selectedRole), [selectedRole]);
  const groupedModules = useMemo(
    () => getGroupedModulesForRole(selectedRole),
    [selectedRole]
  );

  if (isAuthenticated && user) {
    if (user.must_change_password) {
      return <Navigate to="/force-change-password" replace />;
    }
    return <Navigate to={fromPath} replace />;
  }

  const onLoginSubmit = async (values: LoginFormValues) => {
    setSubmitError(null);
    clearSessionMessage();
    try {
      const signedInUser = await login(values);
      if (signedInUser.must_change_password) {
        navigate('/force-change-password', { replace: true });
      } else {
        navigate(fromPath, { replace: true });
      }
    } catch (error) {
      if (isApiError(error)) {
        if (error.status === 401 || error.status === 400 || error.status === 403) {
          setSubmitError('Invalid email or password, or your account is inactive.');
        } else {
          setSubmitError(error.message);
        }
      } else {
        setSubmitError('Unable to sign in right now. Please try again.');
      }
    }
  };

  const onBootstrapSubmit = async (values: BootstrapFormValues) => {
    setSubmitError(null);
    clearSessionMessage();
    try {
      await bootstrapAdmin({
        email: values.email,
        full_name: values.full_name,
        password: values.password,
        bootstrap_token: values.bootstrap_token?.trim() || undefined,
      });
      navigate('/dashboard', { replace: true });
    } catch (error) {
      if (isApiError(error)) {
        setSubmitError(error.message);
        if (error.status === 403) {
          void bootstrapQuery.refetch();
        }
      } else {
        setSubmitError('Unable to complete initial administrator setup.');
      }
    }
  };

  const totalVisibleModules = groupedModules.reduce((sum, g) => sum + g.visible.length, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <header className="px-4 sm:px-6 h-14 flex items-center justify-between border-b border-[var(--border-primary)] bg-[var(--bg-secondary)]">
        <Link
          to="/welcome"
          className="flex items-center gap-2 font-display text-base font-semibold text-[var(--text-primary)] whitespace-nowrap shrink-0"
        >
          <Shield className="h-5 w-5 text-[var(--accent-teal-text)]" aria-hidden="true" />
          <span>AMR Nexus</span>
        </Link>
        <div className="flex items-center gap-4 shrink-0">
          <Link to="/privacy" className="text-xs text-[var(--text-secondary)] hover:underline whitespace-nowrap shrink-0">
            Privacy notice
          </Link>
          <IconButton
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </IconButton>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-6 lg:py-10">
        <div className="max-w-6xl mx-auto space-y-4">
          {sessionMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] text-xs"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{sessionMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Standard Sign-In OR One-Time First-Run Administrator Setup */}
            <div className="lg:col-span-5 space-y-4">
              <Card padding="lg">
                {needsSetup ? (
                  <>
                    <div className="flex items-start gap-2.5">
                      <KeyRound className="h-5 w-5 text-[var(--accent-teal-text)] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <h1 className="font-display text-xl font-semibold">Initial administrator setup</h1>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          No accounts exist yet. Create the primary Ministry of Health administrator account to initialize AMR Nexus.
                        </p>
                      </div>
                    </div>

                    {submitError && (
                      <div
                        role="alert"
                        className="mt-4 flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-xs"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{submitError}</span>
                      </div>
                    )}

                    <form onSubmit={handleBootstrapSubmit(onBootstrapSubmit)} noValidate className="mt-5 space-y-4">
                      <div>
                        <label htmlFor="setup-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Administrator full name
                        </label>
                        <input
                          id="setup-name"
                          type="text"
                          autoComplete="name"
                          aria-invalid={Boolean(bootstrapErrors.full_name)}
                          {...registerBootstrap('full_name')}
                          className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                        />
                        {bootstrapErrors.full_name && (
                          <p className="mt-1 text-xs text-[var(--status-critical-text)]" role="alert">
                            {bootstrapErrors.full_name.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="setup-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Administrator email
                        </label>
                        <input
                          id="setup-email"
                          type="email"
                          autoComplete="email"
                          aria-invalid={Boolean(bootstrapErrors.email)}
                          {...registerBootstrap('email')}
                          className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                        />
                        {bootstrapErrors.email && (
                          <p className="mt-1 text-xs text-[var(--status-critical-text)]" role="alert">
                            {bootstrapErrors.email.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="setup-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Password
                        </label>
                        <input
                          id="setup-password"
                          type="password"
                          autoComplete="new-password"
                          aria-invalid={Boolean(bootstrapErrors.password)}
                          {...registerBootstrap('password')}
                          className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                        />
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          Minimum 12 characters with uppercase, lowercase, number, and symbol.
                        </p>
                        {bootstrapErrors.password && (
                          <p className="mt-1 text-xs text-[var(--status-critical-text)]" role="alert">
                            {bootstrapErrors.password.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="setup-confirm" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Confirm password
                        </label>
                        <input
                          id="setup-confirm"
                          type="password"
                          autoComplete="new-password"
                          aria-invalid={Boolean(bootstrapErrors.confirm_password)}
                          {...registerBootstrap('confirm_password')}
                          className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                        />
                        {bootstrapErrors.confirm_password && (
                          <p className="mt-1 text-xs text-[var(--status-critical-text)]" role="alert">
                            {bootstrapErrors.confirm_password.message}
                          </p>
                        )}
                      </div>

                      {requiresBootstrapToken && (
                        <div>
                          <label htmlFor="setup-token" className="block text-xs font-medium text-[var(--text-secondary)]">
                            Bootstrap setup token
                          </label>
                          <input
                            id="setup-token"
                            type="password"
                            autoComplete="off"
                            placeholder="Enter AMR_BOOTSTRAP_TOKEN"
                            {...registerBootstrap('bootstrap_token')}
                            className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm font-mono bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                          />
                        </div>
                      )}

                      <Button type="submit" variant="primary" size="lg" loading={isBootstrapSubmitting} className="w-full">
                        Create administrator &amp; sign in
                      </Button>
                    </form>
                  </>
                ) : (
                  <>
                    <h1 className="font-display text-xl font-semibold">Sign in to AMR Nexus</h1>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Ministry of Health Kenya · Role-Separated Surveillance Access
                    </p>

                    {submitError && (
                      <div
                        role="alert"
                        className="mt-4 flex items-start gap-2.5 p-3 rounded-[var(--radius-btn)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border border-[var(--status-critical-border)] text-xs"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{submitError}</span>
                      </div>
                    )}

                    <form onSubmit={handleLoginSubmit(onLoginSubmit)} noValidate className="mt-5 space-y-4">
                      <div>
                        <label htmlFor="login-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Work email
                        </label>
                        <input
                          id="login-email"
                          type="email"
                          autoComplete="email"
                          aria-invalid={Boolean(loginErrors.email)}
                          {...registerLogin('email')}
                          className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                        />
                        {loginErrors.email && (
                          <p className="mt-1 text-xs text-[var(--status-critical-text)]" role="alert">
                            {loginErrors.email.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="login-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                          Password
                        </label>
                        <input
                          id="login-password"
                          type="password"
                          autoComplete="current-password"
                          aria-invalid={Boolean(loginErrors.password)}
                          {...registerLogin('password')}
                          className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
                        />
                        {loginErrors.password && (
                          <p className="mt-1 text-xs text-[var(--status-critical-text)]" role="alert">
                            {loginErrors.password.message}
                          </p>
                        )}
                      </div>

                      <Button type="submit" variant="primary" size="lg" loading={isLoginSubmitting} className="w-full">
                        Sign in
                      </Button>
                    </form>

                    <p className="mt-4 text-xs text-[var(--text-muted)]">
                      Need an account or password reset? Contact your Ministry of Health or county administrator.
                    </p>
                  </>
                )}

                <div className="mt-5 pt-4 border-t border-[var(--border-primary)] flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <Link to="/privacy" className="hover:text-[var(--text-primary)] hover:underline">
                    Kenya DPA 2019 Privacy Notice
                  </Link>
                  <Link to="/welcome" className="hover:text-[var(--text-primary)] hover:underline">
                    Back to overview
                  </Link>
                </div>
              </Card>
            </div>

            {/* Right Column: Role Governance Overview (No Credentials Exposed) */}
            <div className="lg:col-span-7 space-y-4">
              <Card padding="lg" className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold">
                      Who can view what by role
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Inspect module visibility and county-scoped permissions across admin, analyst, clinician, and viewer logins.
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                    {totalVisibleModules} accessible modules
                  </span>
                </div>

                {/* Role Selector Segmented Control */}
                <div
                  role="tablist"
                  aria-label="Inspect role permissions"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)]"
                >
                  {ROLE_ACCESS_SPECS.map((spec) => {
                    const isActive = spec.role === selectedRole;
                    return (
                      <button
                        key={spec.role}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setSelectedRole(spec.role)}
                        className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-[calc(var(--radius-btn)-2px)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-[var(--accent-teal)] text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]'
                        }`}
                      >
                        {spec.title}
                      </button>
                    );
                  })}
                </div>

                {/* Active Role Summary */}
                <div className="pb-4 border-b border-[var(--border-primary)] space-y-2">
                  <div>
                    <h3 className="font-display text-base font-semibold">
                      {activeRoleSpec.title} ({activeRoleSpec.role})
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {activeRoleSpec.scopeLabel} · {activeRoleSpec.accessLevel}
                    </p>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {activeRoleSpec.summary}
                  </p>
                </div>

                {/* Allowed vs Restricted Breakdown */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
                  <div className="space-y-2">
                    <h4 className="font-semibold text-[var(--status-success-text)]">
                      Permitted capabilities
                    </h4>
                    <ul className="space-y-1.5 text-[var(--text-secondary)]">
                      {activeRoleSpec.canDo.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Check className="h-3.5 w-3.5 text-[var(--status-success-text)] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h4 className="font-semibold text-[var(--status-warning-text)]">
                      Restricted / hidden views
                    </h4>
                    <ul className="space-y-1.5 text-[var(--text-secondary)]">
                      {activeRoleSpec.restrictedFrom.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Lock className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Live Navigation Modules Visible for This Role */}
                <div className="pt-4 border-t border-[var(--border-primary)] space-y-3">
                  <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                    Sidebar views visible for {activeRoleSpec.title}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {groupedModules.map((section) => (
                      <div
                        key={section.group}
                        className="p-3 rounded-[var(--radius-btn)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {section.group}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                            {section.visible.length}/{section.visible.length + section.restricted.length}
                          </span>
                        </div>
                        {section.visible.length > 0 ? (
                          <p className="text-[var(--text-secondary)] leading-relaxed">
                            {section.visible.join(' · ')}
                          </p>
                        ) : (
                          <p className="text-[var(--text-muted)]">
                            Hidden for {activeRoleSpec.role}
                          </p>
                        )}
                        {section.restricted.length > 0 && (
                          <p className="text-[11px] text-[var(--status-warning-text)]">
                            Blocked: {section.restricted.join(', ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Side-by-side 4-Role Comparison Matrix */}
                <div className="pt-4 border-t border-[var(--border-primary)] space-y-2.5">
                  <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                    4-role access matrix
                  </h4>
                  <div className="overflow-x-auto border border-[var(--border-primary)] rounded-[var(--radius-btn)]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-muted)]">
                          <th className="px-3 py-2 font-medium">Module / Capability</th>
                          <th className="px-2.5 py-2 font-medium">Admin</th>
                          <th className="px-2.5 py-2 font-medium">Analyst</th>
                          <th className="px-2.5 py-2 font-medium">Clinician</th>
                          <th className="px-2.5 py-2 font-medium">Viewer</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-primary)]">
                        {COMPARISON_ROWS.map((row) => (
                          <tr key={row.capability}>
                            <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                              {row.capability}
                            </td>
                            {(['admin', 'analyst', 'clinician', 'viewer'] as const).map((r) => {
                              const val = row[r];
                              const toneClass =
                                val === 'Restricted'
                                  ? 'text-[var(--text-muted)]'
                                  : val === 'Read-only'
                                    ? 'text-[var(--status-warning-text)] font-medium'
                                    : 'text-[var(--status-success-text)] font-medium';
                              return (
                                <td key={r} className={`px-2.5 py-2 whitespace-nowrap ${toneClass}`}>
                                  {val}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
