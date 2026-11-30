import React from 'react';
import { BellRing, BrainCircuit, FileSpreadsheet, Map, Microscope, ShieldCheck } from 'lucide-react';
import { Card } from '@/src/design-system/primitives';
import { WELCOME_CONTENT, type CapabilityItem } from '@/src/pages/welcome/content';

const CAPABILITY_ICONS: Record<CapabilityItem['iconKey'], React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>> = {
  map: Map,
  brain: BrainCircuit,
  bell: BellRing,
  microscope: Microscope,
  file: FileSpreadsheet,
  shield: ShieldCheck,
};

export function WhatItDoesSection() {
  return (
    <section
      id="what-it-does"
      aria-labelledby="what-it-does-heading"
      className="border-t border-[var(--border-primary)] bg-[var(--bg-secondary)]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="max-w-2xl">
          <h2 id="what-it-does-heading" className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            {WELCOME_CONTENT.whatItDoes.heading}
          </h2>
          <p className="mt-2 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {WELCOME_CONTENT.whatItDoes.subheading}
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {WELCOME_CONTENT.whatItDoes.items.map((item) => {
            const Icon = CAPABILITY_ICONS[item.iconKey];
            return (
              <Card key={item.id} padding="lg" className="flex flex-col">
                <Icon className="h-5 w-5 text-[var(--accent-teal-text)] shrink-0" aria-hidden />
                <h3 className="mt-3.5 font-display text-base font-semibold text-[var(--text-primary)]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                  {item.description}
                </p>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
