import React from 'react';
import { Globe2, Landmark, ShieldCheck } from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

const TRUST_ICONS = {
  landmark: Landmark,
  globe: Globe2,
  shield: ShieldCheck,
} as const;

export function TrustStripSection() {
  return (
    <section aria-label="Institutional supervision and standards" className="max-w-[1200px] mx-auto px-4 sm:px-6 pb-10">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {WELCOME_CONTENT.trustStrip.map((item) => {
          const Icon = TRUST_ICONS[item.iconKey];
          return (
            <div
              key={item.id}
              className="flex items-center gap-3 px-4 py-3.5 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-sm font-medium text-[var(--text-primary)]"
            >
              <Icon className="h-4 w-4 text-[var(--accent-teal-text)] shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
