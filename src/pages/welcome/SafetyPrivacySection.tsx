import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, ArrowRight } from 'lucide-react';
import { Card } from '@/src/design-system/primitives';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function SafetyPrivacySection() {
  return (
    <section
      id="safety-privacy"
      aria-labelledby="safety-privacy-heading"
      className="border-t border-[var(--border-primary)] bg-[var(--bg-secondary)]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-6">
        <div className="max-w-2xl">
          <h2 id="safety-privacy-heading" className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            {WELCOME_CONTENT.safetyAndPrivacy.heading}
          </h2>
        </div>

        <div
          role="note"
          data-clinical-disclaimer="true"
          className="flex items-start gap-3 p-4 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)]"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-sm font-medium leading-relaxed">
            {WELCOME_CONTENT.safetyAndPrivacy.clinicalDisclaimer}
          </p>
        </div>

        <Card padding="lg" className="space-y-4">
          <ul className="space-y-3 text-sm text-[var(--text-secondary)]">
            {WELCOME_CONTENT.safetyAndPrivacy.points.map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <Check className="h-4 w-4 text-[var(--accent-teal-text)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <div className="pt-2 border-t border-[var(--border-primary)]">
            <Link
              to="/privacy"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent-teal-text)] hover:underline"
            >
              <span>{WELCOME_CONTENT.safetyAndPrivacy.privacyLinkLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </Card>
      </div>
    </section>
  );
}
