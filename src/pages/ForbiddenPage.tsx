import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { Button, Card } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import type { UserRole } from '@/src/types/auth';

export interface ForbiddenPageProps {
  requiredRoles?: UserRole[];
}

export function ForbiddenPage({ requiredRoles }: ForbiddenPageProps) {
  const { user } = useAuth();

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <Card padding="lg" className="max-w-md w-full text-center">
        <div className="mx-auto h-12 w-12 rounded-full bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] flex items-center justify-center text-[var(--status-critical-text)]">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-4 font-mono text-xs text-[var(--text-muted)]">HTTP 403 · Access Restricted</p>
        <h1 className="mt-1 font-display text-xl font-semibold">You do not have access to this view</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Your current role (<span className="font-medium">{user?.role ?? 'unknown'}</span>) is not
          permitted to open this module
          {requiredRoles && requiredRoles.length > 0
            ? ` (requires: ${requiredRoles.join(', ')})`
            : ''}
          .
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link to="/dashboard">
            <Button variant="primary" size="md">
              Return to dashboard
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
