import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield } from 'lucide-react';
import { Button, Card } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';

export function PrivacyPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <header className="px-4 sm:px-6 h-14 flex items-center justify-between border-b border-[var(--border-primary)] bg-[var(--bg-secondary)]">
        <Link
          to={isAuthenticated ? '/dashboard' : '/welcome'}
          className="flex items-center gap-2 font-display text-base font-semibold text-[var(--text-primary)]"
        >
          <Shield className="h-5 w-5 text-[var(--accent-teal-text)]" aria-hidden="true" />
          <span>AMR Nexus</span>
        </Link>
        <Link to={isAuthenticated ? '/dashboard' : '/login'}>
          <Button variant="secondary" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}>
            {isAuthenticated ? 'Back to dashboard' : 'Sign in'}
          </Button>
        </Link>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <p className="text-xs font-medium text-[var(--accent-teal-text)]">
            Ministry of Health, Republic of Kenya
          </p>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Privacy & Data Protection Notice
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Issued in accordance with the Kenya Data Protection Act, 2019 (No. 24 of 2019).
          </p>
        </div>

        <Card padding="lg" className="space-y-4">
          <h2 className="font-display text-lg font-semibold">1. Purpose and lawful basis</h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            AMR Nexus supports national public-health surveillance, antimicrobial stewardship, and
            WHO GLASS reporting under the supervision of the Ministry of Health. Data is processed
            for public-health surveillance, outbreak response, and clinical decision support.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">2. Pseudonymisation and data minimisation</h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            The platform does not collect or display patient names, national identification numbers,
            or contact details. Human clinical episodes are linked strictly using a one-way
            pseudonymous <code className="font-mono">patient_id_hash</code> generated prior to or at
            submission.
          </p>

          <h2 className="font-display text-lg font-semibold pt-2">3. Data subject and user rights</h2>
          <ul className="list-disc pl-5 space-y-1.5 text-sm text-[var(--text-secondary)]">
            <li>Right to be informed of how personal or operational user account data is processed.</li>
            <li>Right of access to your account profile and activity data (available in Settings).</li>
            <li>Right to correction of inaccurate user account information via your administrator.</li>
            <li>Right to request erasure or restriction where no overriding statutory public-health retention obligation applies.</li>
          </ul>

          <h2 className="font-display text-lg font-semibold pt-2">4. Data Protection Officer contact</h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            For data protection inquiries, access requests, or incident reports under the Kenya Data
            Protection Act 2019, contact the Ministry of Health Data Protection Officer at{' '}
            <a
              href="mailto:dpo@health.go.ke"
              className="text-[var(--accent-teal-text)] hover:underline font-medium"
            >
              dpo@health.go.ke
            </a>{' '}
            or Afya House, Cathedral Road, P.O. Box 30016-00100, Nairobi.
          </p>
        </Card>
      </main>
    </div>
  );
}
