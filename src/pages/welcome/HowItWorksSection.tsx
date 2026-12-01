import React, { useState } from 'react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function HowItWorksSection() {
  const specs = WELCOME_CONTENT.howItWorks.standardsSpecs;
  const [activeSpecId, setActiveSpecId] = useState<string>(specs[0].id);
  const activeSpec = specs.find((s) => s.id === activeSpecId) ?? specs[0];

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="border-t border-[var(--border-primary)]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-10">
        <div className="max-w-2xl">
          <h2
            id="how-it-works-heading"
            className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
          >
            {WELCOME_CONTENT.howItWorks.heading}
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {WELCOME_CONTENT.howItWorks.subheading}
          </p>
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {WELCOME_CONTENT.howItWorks.steps.map((step) => (
            <li
              key={step.stepNumber}
              className="p-5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] flex flex-col"
            >
              <div className="flex items-baseline gap-2 text-xs">
                <span className="font-mono tabular-nums font-semibold text-[var(--accent-teal-text)]">
                  {step.stepNumber}.
                </span>
                <span className="text-[var(--text-muted)]">{step.meta}</span>
              </div>
              <h3 className="mt-2.5 font-display text-base font-semibold text-[var(--text-primary)]">
                {step.title}
              </h3>
              <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                {step.description}
              </p>
            </li>
          ))}
        </ol>

        <div className="p-6 sm:p-8 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[var(--border-primary)] pb-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {WELCOME_CONTENT.howItWorks.standardsTabsHeading}
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)]">
                Select a clinical, analytical, or statutory standard to inspect enforced rules.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Clinical and regulatory standards"
              className="flex flex-wrap items-center gap-1.5 p-1 rounded-[var(--radius-btn)] bg-[var(--bg-tertiary)] border border-[var(--border-primary)]"
            >
              {specs.map((spec) => {
                const isSelected = spec.id === activeSpec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    role="tab"
                    id={`std-tab-${spec.id}`}
                    aria-selected={isSelected}
                    aria-controls={`std-panel-${spec.id}`}
                    onClick={() => setActiveSpecId(spec.id)}
                    className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-[calc(var(--radius-btn)-2px)] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-secondary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                    }`}
                  >
                    {spec.tabLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="tabpanel"
            id={`std-panel-${activeSpec.id}`}
            aria-labelledby={`std-tab-${activeSpec.id}`}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            <div className="lg:col-span-5 space-y-2">
              <p className="font-mono text-xs text-[var(--accent-teal-text)]">
                {activeSpec.edition}
              </p>
              <h4 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                {activeSpec.title}
              </h4>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {activeSpec.summary}
              </p>
            </div>

            <ul className="lg:col-span-7 space-y-3 border-t lg:border-t-0 lg:border-l border-[var(--border-primary)] pt-4 lg:pt-0 lg:pl-6">
              {activeSpec.criteria.map((criterion, index) => (
                <li
                  key={criterion}
                  className="flex items-start gap-3 text-sm text-[var(--text-secondary)] leading-relaxed"
                >
                  <span className="font-mono tabular-nums text-xs font-semibold text-[var(--accent-teal-text)] mt-0.5 shrink-0">
                    0{index + 1}.
                  </span>
                  <span>{criterion}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
