import React from 'react';
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button, Card } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';

export function NotFoundPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <Card padding="lg" className="max-w-md w-full text-center">
        <div className="mx-auto h-12 w-12 rounded-full bg-[var(--bg-tertiary)] border border-[var(--border-primary)] flex items-center justify-center text-[var(--text-muted)]">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-4 font-mono text-xs text-[var(--text-muted)]">HTTP 404 · Route Not Found</p>
        <h1 className="mt-1 font-display text-xl font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          The requested path does not exist in AMR Nexus.
        </p>
        <div className="mt-6 flex justify-center">
          <Link to={isAuthenticated ? '/dashboard' : '/welcome'}>
            <Button variant="primary" size="md">
              {isAuthenticated ? 'Return to dashboard' : 'Go to home page'}
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
