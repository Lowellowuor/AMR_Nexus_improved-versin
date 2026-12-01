import React from 'react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function TrustStripSection() {
  return (
    <section
      aria-label="Clinical and surveillance standards summary"
      className="max-w-[1200px] mx-auto px-4 sm:px-6 pb-10 lg:pb-12"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {WELCOME_CONTENT.benchmarks.map((item) => (
          <div
            key={item.id}
            className="p-4 sm:p-5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] flex flex-col justify-between"
          >
            <div>
              <p className="font-mono tabular-nums text-sm font-semibold text-[var(--accent-teal-text)]">
                {item.figure}
              </p>
              <h2 className="mt-1.5 font-display text-sm font-semibold text-[var(--text-primary)]">
                {item.label}
              </h2>
            </div>
            <p className="mt-2 text-xs text-[var(--text-secondary)] leading-relaxed">
              {item.detail}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
