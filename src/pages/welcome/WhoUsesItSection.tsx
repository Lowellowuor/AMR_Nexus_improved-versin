import React from 'react';
import { Card } from '@/src/design-system/primitives';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function WhoUsesItSection() {
  return (
    <section aria-labelledby="who-uses-it-heading" className="border-t border-[var(--border-primary)]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="max-w-2xl">
          <h2 id="who-uses-it-heading" className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
            {WELCOME_CONTENT.whoUsesIt.heading}
          </h2>
          <p className="mt-2 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {WELCOME_CONTENT.whoUsesIt.subheading}
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {WELCOME_CONTENT.whoUsesIt.roles.map((role) => (
            <Card key={role.id} padding="md" className="flex flex-col justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {role.title}
                </h3>
                <p className="mt-2 text-sm text-[var(--text-secondary)] leading-relaxed">
                  {role.description}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
