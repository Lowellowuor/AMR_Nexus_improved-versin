import React from 'react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

function HowItWorksIllustration() {
  return (
    <div className="hidden md:block mt-8 mb-6">
      <svg
        viewBox="0 0 900 300"
        width="900"
        height="300"
        role="img"
        aria-label={WELCOME_CONTENT.howItWorks.illustrationAlt}
        className="w-full h-auto rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-secondary)]"
      >
        {/* Connecting pipeline baseline */}
        <line
          x1="130"
          y1="132"
          x2="770"
          y2="132"
          stroke="var(--border-secondary)"
          strokeWidth="3"
          strokeDasharray="8 6"
        />

        {/* Step 1: Submit */}
        <g transform="translate(50, 52)">
          <rect
            width="160"
            height="160"
            rx="14"
            fill="var(--bg-primary)"
            stroke="var(--border-secondary)"
            strokeWidth="2"
          />
          <circle cx="80" cy="64" r="24" fill="var(--accent-teal-surface)" stroke="var(--accent-teal)" strokeWidth="2.5" />
          <path d="M80 76V52M71 60L80 51L89 60" stroke="var(--accent-teal-text)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <text x="80" y="118" textAnchor="middle" fill="var(--text-primary)" fontSize="14" fontWeight="600">
            1. Submit
          </text>
          <text x="80" y="138" textAnchor="middle" fill="var(--text-muted)" fontSize="12">
            Isolate record
          </text>
        </g>

        {/* Step 2: Predict & Explain */}
        <g transform="translate(263, 52)">
          <rect
            width="160"
            height="160"
            rx="14"
            fill="var(--bg-primary)"
            stroke="var(--border-secondary)"
            strokeWidth="2"
          />
          <circle cx="80" cy="64" r="24" fill="var(--accent-teal-surface)" stroke="var(--accent-teal)" strokeWidth="2.5" />
          <path d="M68 70L76 62L83 68L92 56" stroke="var(--accent-teal-text)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <text x="80" y="118" textAnchor="middle" fill="var(--text-primary)" fontSize="14" fontWeight="600">
            2. Predict &amp; explain
          </text>
          <text x="80" y="138" textAnchor="middle" fill="var(--text-muted)" fontSize="12">
            Risk + reasons
          </text>
        </g>

        {/* Step 3: Alert & Confirm */}
        <g transform="translate(476, 52)">
          <rect
            width="160"
            height="160"
            rx="14"
            fill="var(--bg-primary)"
            stroke="var(--border-secondary)"
            strokeWidth="2"
          />
          <circle cx="80" cy="64" r="24" fill="var(--accent-teal-surface)" stroke="var(--accent-teal)" strokeWidth="2.5" />
          <path d="M70 64L77 71L91 57" stroke="var(--accent-teal-text)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <text x="80" y="118" textAnchor="middle" fill="var(--text-primary)" fontSize="14" fontWeight="600">
            3. Alert &amp; confirm
          </text>
          <text x="80" y="138" textAnchor="middle" fill="var(--text-muted)" fontSize="12">
            Lab verification
          </text>
        </g>

        {/* Step 4: Report */}
        <g transform="translate(690, 52)">
          <rect
            width="160"
            height="160"
            rx="14"
            fill="var(--bg-primary)"
            stroke="var(--border-secondary)"
            strokeWidth="2"
          />
          <circle cx="80" cy="64" r="24" fill="var(--accent-teal-surface)" stroke="var(--accent-teal)" strokeWidth="2.5" />
          <rect x="70" y="53" width="20" height="22" rx="3" stroke="var(--accent-teal-text)" strokeWidth="2.2" fill="none" />
          <line x1="74" y1="61" x2="86" y2="61" stroke="var(--accent-teal-text)" strokeWidth="2" />
          <line x1="74" y1="67" x2="83" y2="67" stroke="var(--accent-teal-text)" strokeWidth="2" />
          <text x="80" y="118" textAnchor="middle" fill="var(--text-primary)" fontSize="14" fontWeight="600">
            4. Report
          </text>
          <text x="80" y="138" textAnchor="middle" fill="var(--text-muted)" fontSize="12">
            County &amp; GLASS
          </text>
        </g>
      </svg>
    </div>
  );
}

export function HowItWorksSection() {
  return (
    <section id="how-it-works" aria-labelledby="how-it-works-heading" className="border-t border-[var(--border-primary)]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="max-w-2xl">
          <h2 id="how-it-works-heading" className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            {WELCOME_CONTENT.howItWorks.heading}
          </h2>
          <p className="mt-2 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {WELCOME_CONTENT.howItWorks.subheading}
          </p>
        </div>

        <HowItWorksIllustration />

        <ol className="mt-8 md:mt-0 grid grid-cols-1 md:grid-cols-4 gap-4">
          {WELCOME_CONTENT.howItWorks.steps.map((step) => (
            <li
              key={step.stepNumber}
              className="p-5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] flex flex-col"
            >
              <span className="font-mono tabular-nums text-xs font-semibold text-[var(--accent-teal-text)]">
                Step {step.stepNumber}
              </span>
              <h3 className="mt-2 font-display text-base font-semibold text-[var(--text-primary)]">
                {step.title}
              </h3>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)] leading-relaxed">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
