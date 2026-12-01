import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function SafetyPrivacySection() {
  return (
    <section
      id="safety-privacy"
      aria-labelledby="safety-privacy-heading"
      className="border-t border-[var(--border-primary)] bg-[var(--bg-secondary)]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-6">
        <div className="max-w-3xl">
          <h2
            id="safety-privacy-heading"
            className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
          >
            {WELCOME_CONTENT.safetyAndPrivacy.heading}
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {WELCOME_CONTENT.safetyAndPrivacy.subheading}
          </p>
        </div>

        <div
          role="note"
          data-clinical-disclaimer="true"
          className="flex items-start gap-3 p-5 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)]"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-sm font-medium leading-relaxed">
            {WELCOME_CONTENT.safetyAndPrivacy.clinicalDisclaimer}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {WELCOME_CONTENT.safetyAndPrivacy.governanceCards.map((card) => (
            <div
              key={card.id}
              className="p-6 rounded-[var(--radius-card)] bg-[var(--bg-primary)] border border-[var(--border-primary)] space-y-4"
            >
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {card.title}
              </h3>
              <ul className="space-y-3 text-sm text-[var(--text-secondary)] leading-relaxed">
                {card.points.map((point, idx) => (
                  <li key={point} className="flex items-start gap-3">
                    <span className="font-mono tabular-nums text-xs font-semibold text-[var(--accent-teal-text)] mt-0.5 shrink-0">
                      0{idx + 1}.
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="pt-2">
          <Link
            to="/privacy"
            className="inline-flex items-center gap-2 text-sm font-medium text-[var(--accent-teal-text)] hover:underline whitespace-nowrap"
          >
            <span>{WELCOME_CONTENT.safetyAndPrivacy.privacyLinkLabel}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
