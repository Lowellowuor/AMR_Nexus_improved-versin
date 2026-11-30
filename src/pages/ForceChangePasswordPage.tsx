import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, KeyRound, LogOut, Shield } from 'lucide-react';
import { isApiError } from '@/src/api/client';
import { Button, Card, useToast } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';

const forcePasswordSchema = z
  .object({
    new_password: z
      .string()
      .min(12, 'Password must be at least 12 characters.')
      .regex(/[A-Z]/, 'Include at least one uppercase letter.')
      .regex(/[a-z]/, 'Include at least one lowercase letter.')
      .regex(/[0-9]/, 'Include at least one number.')
      .regex(/[^A-Za-z0-9]/, 'Include at least one symbol.'),
    confirm_password: z.string().min(1, 'Confirm your new password.'),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    path: ['confirm_password'],
    message: 'Passwords do not match.',
  });

type ForcePasswordFormValues = z.infer<typeof forcePasswordSchema>;

export function ForceChangePasswordPage() {
  const { user, forceChangePassword, logout } = useAuth();
  const { pushToast } = useToast();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForcePasswordFormValues>({
    resolver: zodResolver(forcePasswordSchema),
    defaultValues: { new_password: '', confirm_password: '' },
  });

  const onSubmit = async (values: ForcePasswordFormValues) => {
    setSubmitError(null);
    try {
      await forceChangePassword({ new_password: values.new_password });
      pushToast({ title: 'Password updated. Welcome to AMR Nexus.', tone: 'success' });
    } catch (error) {
      if (isApiError(error)) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Failed to update password. Please try again.');
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-center gap-2 font-display text-lg font-semibold">
          <Shield className="h-5 w-5 text-[var(--accent-teal-text)]" aria-hidden="true" />
          <span>AMR Nexus</span>
        </div>

        <Card padding="lg">
          <div className="flex items-start gap-3">
            <KeyRound className="h-5 w-5 text-[var(--accent-teal-text)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h1 className="font-display text-lg font-semibold">Password change required</h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Signed in as <span className="font-medium">{user?.email}</span>. You must set a new
                personal password before accessing surveillance or clinical tools.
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

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="new-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.new_password)}
                {...register('new_password')}
                className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Minimum 12 characters with uppercase, lowercase, numeric, and symbol characters.
              </p>
              {errors.new_password && (
                <p className="mt-1 text-xs text-[var(--status-critical-text)]" role="alert">
                  {errors.new_password.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={Boolean(errors.confirm_password)}
                {...register('confirm_password')}
                className="mt-1.5 w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
              />
              {errors.confirm_password && (
                <p className="mt-1 text-xs text-[var(--status-critical-text)]" role="alert">
                  {errors.confirm_password.message}
                </p>
              )}
            </div>

            <div className="pt-1 flex flex-col gap-2">
              <Button type="submit" variant="primary" size="lg" loading={isSubmitting} className="w-full">
                Update password and continue
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={logout}
                leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
              >
                Sign out
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
