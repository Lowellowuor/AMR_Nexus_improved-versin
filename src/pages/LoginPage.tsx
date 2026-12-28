import React, { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowLeft, Check, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { apiClient, isApiError } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import collabIllustration from '@/src/assets/images/bento_clinical_collab_1797950710322.jpg';
import {
  CAPABILITY_ACCESS_MATRIX,
  getGroupedModulesForRole,
  getRoleAccessSpec,
  ROLE_ACCESS_SPECS,
} from '@/src/config/roles';
import { useAuth } from '@/src/hooks/useAuth';
import { WelcomeFooter } from '@/src/pages/welcome/WelcomeFooter';
import { WelcomeHeader } from '@/src/pages/welcome/WelcomeHeader';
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

export function LoginPage() {
  const { login, bootstrapAdmin, isAuthenticated, user, sessionMessage, clearSessionMessage } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [mfaChallenge, setMfaChallenge] = useState<{
    email: string;
    password: string;
    message: string;
  } | null>(null);
  const [mfaMode, setMfaMode] = useState<'totp' | 'recovery'>('totp');
  const [mfaCode, setMfaCode] = useState('');
  const [isMfaSubmitting, setIsMfaSubmitting] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    document.title = 'Sign in | AMR Nexus';
  }, []);

  const fromPath = (location.state as { from?: string } | null)?.from || '/dashboard';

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
  const groupedModules = useMemo(() => getGroupedModulesForRole(selectedRole), [selectedRole]);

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
      const result = await login(values);
      if (result.mfaRequired) {
        setMfaChallenge({
          email: values.email,
          password: values.password,
          message: result.message,
        });
        setMfaMode('totp');
        setMfaCode('');
        return;
      }
      if (result.user.must_change_password) {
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

  const onMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallenge) return;
    const trimmed = mfaCode.trim();
    if (!trimmed) {
      setSubmitError(
        mfaMode === 'totp'
          ? 'Enter your 6-digit authenticator code.'
          : 'Enter one of your single-use recovery codes.'
      );
      return;
    }
    setSubmitError(null);
    setIsMfaSubmitting(true);
    try {
      const result = await login({
        email: mfaChallenge.email,
        password: mfaChallenge.password,
        ...(mfaMode === 'totp' ? { totp_code: trimmed } : { recovery_code: trimmed }),
      });
      if (result.mfaRequired) {
        setSubmitError('Enter a valid verification code to finish signing in.');
        return;
      }
      setMfaChallenge(null);
      setMfaCode('');
      if (result.user.must_change_password) {
        navigate('/force-change-password', { replace: true });
      } else {
        navigate(fromPath, { replace: true });
      }
    } catch (error) {
      if (isApiError(error)) {
        setSubmitError(
          error.status === 401
            ? 'Invalid or expired verification code. Please try again.'
            : error.message
        );
      } else {
        setSubmitError('Unable to verify your code right now. Please try again.');
      }
    } finally {
      setIsMfaSubmitting(false);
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
    <div className="min-h-screen flex flex-col bg-[#FAF6F2] text-[#241E1C] overflow-x-clip">
      <WelcomeHeader hideSignInButton />

      <main id="main-content" className="relative flex-1 overflow-hidden">
        {/* Subtle organic corner shapes matching the landing page */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute top-0 left-0 w-24 h-28 bg-[#CFE2D3]/75 rounded-br-[48px] -translate-x-10 -translate-y-4 rotate-[-14deg]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute bottom-12 right-0 w-24 h-28 bg-[#F9DCAD]/80 rounded-tl-[44px] translate-x-10 rotate-[18deg]"
        />

        <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 pt-6 pb-14 lg:pt-8 lg:pb-20 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/welcome"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5F554E] hover:text-[#241E1C] hover:underline transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to overview</span>
            </Link>

            <div className="inline-flex items-center gap-2 text-xs text-[#6B6159]">
              <span>Supervised by</span>
              <span className="font-editorial font-bold text-[#1E3A5F] tracking-tight border border-[#1E3A5F]/25 bg-white/80 px-2 py-0.5 rounded-sm">
                MoH Kenya
              </span>
            </div>
          </div>

          {sessionMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-4 rounded-[20px] bg-[#FCEBD6] text-[#6B3A14] text-sm"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#CF572E]" aria-hidden="true" />
              <span>{sessionMessage}</span>
            </div>
          )}

          {/* Top Split: Rounded Linen Sign-In Card + Lavender Role Overview Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Column: Standard Sign-In OR One-Time First-Run Administrator Setup */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="rounded-[28px] bg-[#F4ECE4] p-7 sm:p-9 flex-1 flex flex-col justify-between gap-6">
                {needsSetup ? (
                  <div className="space-y-5">
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 rounded-full bg-white text-[#4E693F] flex items-center justify-center shrink-0">
                        <KeyRound className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h1 className="font-editorial text-2xl font-bold tracking-[-0.015em] text-[#241E1C]">
                          Initial administrator setup
                        </h1>
                        <p className="mt-1 font-editorial-body text-xs sm:text-sm text-[#4B413A] leading-relaxed">
                          No accounts exist yet. Create the primary Ministry of Health administrator account to initialize AMR Nexus.
                        </p>
                      </div>
                    </div>

                    {submitError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2.5 p-3.5 rounded-[16px] bg-[#FCE4E0] text-[#8F2A1A] text-xs font-medium"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{submitError}</span>
                      </div>
                    )}

                    <form onSubmit={handleBootstrapSubmit(onBootstrapSubmit)} noValidate className="space-y-4">
                      <div>
                        <label htmlFor="setup-name" className="block text-xs font-semibold text-[#3F3630]">
                          Administrator full name
                        </label>
                        <input
                          id="setup-name"
                          type="text"
                          autoComplete="name"
                          aria-invalid={Boolean(bootstrapErrors.full_name)}
                          {...registerBootstrap('full_name')}
                          className="mt-1.5 w-full min-h-[44px] px-4 py-2.5 text-sm bg-white text-[#241E1C] border border-[#D9CFC5] rounded-[14px] focus:border-[#4E693F] focus:outline-none"
                        />
                        {bootstrapErrors.full_name && (
                          <p className="mt-1 text-xs text-[#A3301D]" role="alert">
                            {bootstrapErrors.full_name.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="setup-email" className="block text-xs font-semibold text-[#3F3630]">
                          Administrator email
                        </label>
                        <input
                          id="setup-email"
                          type="email"
                          autoComplete="email"
                          aria-invalid={Boolean(bootstrapErrors.email)}
                          {...registerBootstrap('email')}
                          className="mt-1.5 w-full min-h-[44px] px-4 py-2.5 text-sm bg-white text-[#241E1C] border border-[#D9CFC5] rounded-[14px] focus:border-[#4E693F] focus:outline-none"
                        />
                        {bootstrapErrors.email && (
                          <p className="mt-1 text-xs text-[#A3301D]" role="alert">
                            {bootstrapErrors.email.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="setup-password" className="block text-xs font-semibold text-[#3F3630]">
                          Password
                        </label>
                        <input
                          id="setup-password"
                          type="password"
                          autoComplete="new-password"
                          aria-invalid={Boolean(bootstrapErrors.password)}
                          {...registerBootstrap('password')}
                          className="mt-1.5 w-full min-h-[44px] px-4 py-2.5 text-sm bg-white text-[#241E1C] border border-[#D9CFC5] rounded-[14px] focus:border-[#4E693F] focus:outline-none"
                        />
                        <p className="mt-1 text-[11px] text-[#6B6159]">
                          Minimum 12 characters with uppercase, lowercase, number, and symbol.
                        </p>
                        {bootstrapErrors.password && (
                          <p className="mt-1 text-xs text-[#A3301D]" role="alert">
                            {bootstrapErrors.password.message}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="setup-confirm" className="block text-xs font-semibold text-[#3F3630]">
                          Confirm password
                        </label>
                        <input
                          id="setup-confirm"
                          type="password"
                          autoComplete="new-password"
                          aria-invalid={Boolean(bootstrapErrors.confirm_password)}
                          {...registerBootstrap('confirm_password')}
                          className="mt-1.5 w-full min-h-[44px] px-4 py-2.5 text-sm bg-white text-[#241E1C] border border-[#D9CFC5] rounded-[14px] focus:border-[#4E693F] focus:outline-none"
                        />
                        {bootstrapErrors.confirm_password && (
                          <p className="mt-1 text-xs text-[#A3301D]" role="alert">
                            {bootstrapErrors.confirm_password.message}
                          </p>
                        )}
                      </div>

                      {requiresBootstrapToken && (
                        <div>
                          <label htmlFor="setup-token" className="block text-xs font-semibold text-[#3F3630]">
                            Bootstrap setup token
                          </label>
                          <input
                            id="setup-token"
                            type="password"
                            autoComplete="off"
                            placeholder="Enter AMR_BOOTSTRAP_TOKEN"
                            {...registerBootstrap('bootstrap_token')}
                            className="mt-1.5 w-full min-h-[44px] px-4 py-2.5 text-sm font-mono bg-white text-[#241E1C] border border-[#D9CFC5] rounded-[14px] focus:border-[#4E693F] focus:outline-none"
                          />
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isBootstrapSubmitting}
                        className="w-full min-h-[48px] px-6 py-3 rounded-full bg-[#4E693F] hover:bg-[#3F5732] disabled:opacity-60 text-[#FAF6F2] text-sm font-semibold transition-colors cursor-pointer"
                      >
                        {isBootstrapSubmitting ? 'Creating account...' : 'Create administrator & sign in'}
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {mfaChallenge ? (
                      <>
                        <div className="flex items-start gap-3">
                          <div className="h-10 w-10 rounded-full bg-white text-[#4E693F] flex items-center justify-center shrink-0">
                            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div className="space-y-1">
                            <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
                              Two-factor verification
                            </p>
                            <h1 className="font-editorial text-2xl font-bold tracking-[-0.02em] text-[#241E1C]">
                              Verify your identity
                            </h1>
                            <p className="font-editorial-body text-xs sm:text-sm text-[#4B413A] leading-relaxed">
                              {mfaChallenge.message}
                            </p>
                          </div>
                        </div>

                        {submitError && (
                          <div
                            role="alert"
                            className="flex items-start gap-2.5 p-3.5 rounded-[16px] bg-[#FCE4E0] text-[#8F2A1A] text-xs font-medium"
                          >
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{submitError}</span>
                          </div>
                        )}

                        <form onSubmit={(e) => void onMfaSubmit(e)} noValidate className="space-y-4">
                          <div>
                            <label
                              htmlFor="login-mfa-code"
                              className="block text-xs font-semibold text-[#3F3630]"
                            >
                              {mfaMode === 'totp'
                                ? '6-digit authenticator code'
                                : 'Single-use recovery code'}
                            </label>
                            <input
                              id="login-mfa-code"
                              type="text"
                              autoFocus
                              autoComplete="one-time-code"
                              inputMode={mfaMode === 'totp' ? 'numeric' : 'text'}
                              placeholder={mfaMode === 'totp' ? '123456' : 'XXXX-XXXX'}
                              value={mfaCode}
                              onChange={(e) => setMfaCode(e.target.value)}
                              className="mt-1.5 w-full min-h-[46px] px-4 py-2.5 text-sm font-mono tracking-widest bg-white text-[#241E1C] placeholder:text-[#96897F] border border-[#D9CFC5] rounded-[14px] focus:border-[#4E693F] focus:outline-none transition-colors"
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={isMfaSubmitting}
                            className="w-full min-h-[48px] px-6 py-3 rounded-full bg-[#4E693F] hover:bg-[#3F5732] disabled:opacity-60 text-[#FAF6F2] text-sm font-semibold transition-colors cursor-pointer"
                          >
                            {isMfaSubmitting ? 'Verifying...' : 'Verify and sign in'}
                          </button>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setSubmitError(null);
                                setMfaCode('');
                                setMfaMode((prev) => (prev === 'totp' ? 'recovery' : 'totp'));
                              }}
                              className="font-semibold text-[#4E693F] hover:underline cursor-pointer"
                            >
                              {mfaMode === 'totp'
                                ? 'Use a recovery code instead'
                                : 'Use authenticator app code'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMfaChallenge(null);
                                setMfaCode('');
                                setSubmitError(null);
                              }}
                              className="text-[#5F554E] hover:text-[#241E1C] hover:underline cursor-pointer"
                            >
                              Back to sign in
                            </button>
                          </div>
                        </form>
                      </>
                    ) : (
                      <>
                        <div className="space-y-1.5">
                          <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
                            Authorized workspace
                          </p>
                          <h1 className="font-editorial text-2xl sm:text-[1.85rem] font-bold tracking-[-0.02em] text-[#241E1C]">
                            Sign in to AMR Nexus
                          </h1>
                          <p className="font-editorial-body text-sm text-[#4B413A] leading-relaxed">
                            Enter your Ministry of Health, county, hospital, or laboratory credentials.
                          </p>
                        </div>

                        {submitError && (
                          <div
                            role="alert"
                            className="flex items-start gap-2.5 p-3.5 rounded-[16px] bg-[#FCE4E0] text-[#8F2A1A] text-xs font-medium"
                          >
                            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{submitError}</span>
                          </div>
                        )}

                        <form onSubmit={handleLoginSubmit(onLoginSubmit)} noValidate className="space-y-4">
                          <div>
                            <label htmlFor="login-email" className="block text-xs font-semibold text-[#3F3630]">
                              Work email
                            </label>
                            <input
                              id="login-email"
                              type="email"
                              autoComplete="email"
                              placeholder="name@health.go.ke"
                              aria-invalid={Boolean(loginErrors.email)}
                              {...registerLogin('email')}
                              className="mt-1.5 w-full min-h-[46px] px-4 py-2.5 text-sm bg-white text-[#241E1C] placeholder:text-[#96897F] border border-[#D9CFC5] rounded-[14px] focus:border-[#4E693F] focus:outline-none transition-colors"
                            />
                            {loginErrors.email && (
                              <p className="mt-1 text-xs text-[#A3301D]" role="alert">
                                {loginErrors.email.message}
                              </p>
                            )}
                          </div>

                          <div>
                            <label htmlFor="login-password" className="block text-xs font-semibold text-[#3F3630]">
                              Password
                            </label>
                            <input
                              id="login-password"
                              type="password"
                              autoComplete="current-password"
                              placeholder="Enter your password"
                              aria-invalid={Boolean(loginErrors.password)}
                              {...registerLogin('password')}
                              className="mt-1.5 w-full min-h-[46px] px-4 py-2.5 text-sm bg-white text-[#241E1C] placeholder:text-[#96897F] border border-[#D9CFC5] rounded-[14px] focus:border-[#4E693F] focus:outline-none transition-colors"
                            />
                            {loginErrors.password && (
                              <p className="mt-1 text-xs text-[#A3301D]" role="alert">
                                {loginErrors.password.message}
                              </p>
                            )}
                          </div>

                          <button
                            type="submit"
                            disabled={isLoginSubmitting}
                            className="w-full min-h-[48px] px-6 py-3 rounded-full bg-[#4E693F] hover:bg-[#3F5732] disabled:opacity-60 text-[#FAF6F2] text-sm font-semibold transition-colors cursor-pointer"
                          >
                            {isLoginSubmitting ? 'Signing in...' : 'Sign in'}
                          </button>
                        </form>

                        <p className="font-editorial-body text-xs text-[#5F554E] leading-relaxed">
                          Need an account or password reset? Contact your county AMR focal person or see
                          the{' '}
                          <Link to="/welcome/access" className="font-semibold text-[#4E693F] hover:underline">
                            onboarding guide
                          </Link>
                          .
                        </p>
                      </>
                    )}
                  </div>
                )}

                <div className="pt-4 border-t border-[#E0D6CA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6159]">
                  <Link to="/privacy" className="hover:text-[#CF572E] hover:underline">
                    Kenya DPA 2019 Privacy Notice
                  </Link>
                  <Link to="/welcome/safety" className="hover:text-[#CF572E] hover:underline">
                    Safety boundaries
                  </Link>
                </div>
              </div>
            </div>

            {/* Right Column: Soft Lavender Editorial Role Inspector */}
            <div className="lg:col-span-7 flex flex-col">
              <div className="rounded-[28px] bg-[#ECE8FC] p-7 sm:p-9 flex-1 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center pb-5 border-b border-[#D6CEF2]">
                  <div className="sm:col-span-7 space-y-2">
                    <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4C456E]">
                      Role Inspector · {totalVisibleModules} views
                    </p>
                    <h2 className="font-editorial text-2xl font-bold tracking-[-0.015em] text-[#241E1C] [text-wrap:balance]">
                      Who can view what by role
                    </h2>
                    <p className="font-editorial-body text-xs sm:text-sm text-[#3F3A4D] leading-relaxed">
                      Inspect module visibility and county-scoped permissions across all four AMR Nexus roles.
                    </p>
                  </div>
                  <div className="sm:col-span-5 aspect-[16/10] w-full overflow-hidden rounded-[18px]">
                    <img
                      src={collabIllustration}
                      alt="Kenyan clinician and microbiology laboratory scientist collaborating."
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain mix-blend-multiply"
                    />
                  </div>
                </div>

                {/* Role Selector Pills */}
                <div
                  role="tablist"
                  aria-label="Inspect role permissions"
                  className="flex flex-wrap gap-1.5"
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
                        className={`min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'bg-[#241E1C] text-[#FAF6F2]'
                            : 'bg-white/75 text-[#3F3A4D] hover:bg-white'
                        }`}
                      >
                        {spec.title}
                      </button>
                    );
                  })}
                </div>

                {/* Active Role Summary */}
                <div className="space-y-2">
                  <div>
                    <h3 className="font-editorial text-lg font-bold text-[#241E1C]">
                      {activeRoleSpec.title}{' '}
                      <span className="font-mono text-xs font-semibold text-[#4C456E]">
                        ({activeRoleSpec.role})
                      </span>
                    </h3>
                    <p className="text-xs text-[#5B5373]">
                      {activeRoleSpec.scopeLabel} · {activeRoleSpec.accessLevel}
                    </p>
                  </div>
                  <p className="font-editorial-body text-xs sm:text-sm leading-relaxed text-[#3F3A4D]">
                    {activeRoleSpec.summary}
                  </p>
                </div>

                {/* Allowed vs Restricted Breakdown */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-[20px] bg-white/75 space-y-2">
                    <h4 className="font-editorial font-bold text-[#355244]">
                      Permitted capabilities
                    </h4>
                    <ul className="space-y-1.5 text-[#3F3630]">
                      {activeRoleSpec.canDo.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Check className="h-3.5 w-3.5 text-[#4E693F] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-4 rounded-[20px] bg-white/60 space-y-2">
                    <h4 className="font-editorial font-bold text-[#6B4A35]">
                      Restricted / hidden views
                    </h4>
                    <ul className="space-y-1.5 text-[#4B413A]">
                      {activeRoleSpec.restrictedFrom.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Lock className="h-3.5 w-3.5 text-[#7A6E66] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Below Fold: Full 4-Role Sidebar Views & Access Matrix on Crisp White Rounded Surface */}
          <section
            aria-label="Detailed role permissions matrix"
            className="rounded-[28px] bg-white border border-[#E6DDD3] p-7 sm:p-9 space-y-6"
          >
            <div className="space-y-1">
              <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
                Governance reference
              </p>
              <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#241E1C]">
                Sidebar views &amp; 4-role capability matrix
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {groupedModules.map((section) => (
                <div
                  key={section.group}
                  className="p-4 rounded-[18px] bg-[#FAF6F2] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-editorial font-bold text-[#241E1C]">
                      {section.group}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-[#6B6159]">
                      {section.visible.length}/{section.visible.length + section.restricted.length}
                    </span>
                  </div>
                  {section.visible.length > 0 ? (
                    <p className="text-[#4B413A] leading-relaxed">
                      {section.visible.join(' · ')}
                    </p>
                  ) : (
                    <p className="text-[#7A6E66]">Hidden for {activeRoleSpec.role}</p>
                  )}
                  {section.restricted.length > 0 && (
                    <p className="text-[11px] text-[#9A4E22]">
                      Blocked: {section.restricted.join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="overflow-x-auto rounded-[18px] border border-[#EAE1D8]">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EAE1D8] bg-[#F4ECE4] text-[#4B413A]">
                    <th className="px-4 py-2.5 font-semibold">Module / Capability</th>
                    <th className="px-3 py-2.5 font-semibold">Admin</th>
                    <th className="px-3 py-2.5 font-semibold">Analyst</th>
                    <th className="px-3 py-2.5 font-semibold">Clinician</th>
                    <th className="px-3 py-2.5 font-semibold">Viewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DE]">
                  {CAPABILITY_ACCESS_MATRIX.map((row) => (
                    <tr key={row.capability} className="hover:bg-[#FAF6F2]">
                      <td className="px-4 py-2.5 font-medium text-[#241E1C]">
                        {row.capability}
                      </td>
                      {(['admin', 'analyst', 'clinician', 'viewer'] as const).map((r) => {
                        const val = row[r];
                        const toneClass =
                          val === 'Restricted'
                            ? 'text-[#7A6E66]'
                            : val === 'Read-only'
                              ? 'text-[#9A4E22] font-semibold'
                              : 'text-[#3F5C30] font-semibold';
                        return (
                          <td key={r} className={`px-3 py-2.5 whitespace-nowrap ${toneClass}`}>
                            {val}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>

      <WelcomeFooter />
    </div>
  );
}
