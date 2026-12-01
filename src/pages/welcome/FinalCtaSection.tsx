import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function FinalCtaSection() {
  const { isAuthenticated } = useAuth();
  const authHref = isAuthenticated ? '/dashboard' : '/login';
  const authLabel = isAuthenticated
    ? WELCOME_CONTENT.finalCta.signedInButtonLabel
    : WELCOME_CONTENT.finalCta.buttonLabel;

  return (
    <section aria-labelledby="final-cta-heading" className="border-t border-[var(--border-primary)]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="p-6 sm:p-8 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <div className="max-w-xl">
            <h2
              id="final-cta-heading"
              className="font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
            >
              {WELCOME_CONTENT.finalCta.heading}
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
              {WELCOME_CONTENT.finalCta.subhead}
            </p>
          </div>
          <Link to={authHref} className="shrink-0">
            <Button
              variant="primary"
              size="lg"
              className="whitespace-nowrap shrink-0"
              rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            >
              {authLabel}
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}
