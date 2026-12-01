import React from 'react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import { WelcomePicture } from '@/src/pages/welcome/WelcomePicture';

export function OneHealthSection() {
  return (
    <section
      id="one-health"
      aria-labelledby="one-health-heading"
      className="border-t border-[var(--border-primary)] bg-[var(--bg-secondary)]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="max-w-3xl">
          <h2
            id="one-health-heading"
            className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
          >
            {WELCOME_CONTENT.oneHealth.heading}
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {WELCOME_CONTENT.oneHealth.sharedStatement}
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          {WELCOME_CONTENT.oneHealth.pillars.map((pillar) => (
            <article
              key={pillar.id}
              className="overflow-hidden rounded-[var(--radius-card)] bg-[var(--bg-primary)] border border-[var(--border-primary)] flex flex-col"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#070d18]">
                <WelcomePicture image={pillar.image} className="absolute inset-0 w-full h-full" />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#070d18]/90 via-[#070d18]/55 to-transparent"
                />
                <h3 className="absolute bottom-3 left-4 right-4 font-display text-lg font-semibold text-white">
                  {pillar.title}
                </h3>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <p className="font-mono text-xs text-[var(--accent-teal-text)]">
                    {pillar.standardNote}
                  </p>
                  <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                    {pillar.description}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
