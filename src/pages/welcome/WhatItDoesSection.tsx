import React from 'react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function WhatItDoesSection() {
  return (
    <section
      id="what-it-does"
      aria-labelledby="what-it-does-heading"
      className="border-t border-[var(--border-primary)] bg-[var(--bg-secondary)]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="max-w-2xl">
          <h2
            id="what-it-does-heading"
            className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
          >
            {WELCOME_CONTENT.whatItDoes.heading}
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
            {WELCOME_CONTENT.whatItDoes.subheading}
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-3 gap-5">
          {WELCOME_CONTENT.whatItDoes.items.map((item) => (
            <article
              key={item.id}
              className={`p-6 rounded-[var(--radius-card)] bg-[var(--bg-primary)] border border-[var(--border-primary)] flex flex-col justify-between ${
                item.spanWide ? 'lg:col-span-2' : 'lg:col-span-1'
              }`}
            >
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  <span className="font-mono tabular-nums text-[var(--accent-teal-text)] mr-2">
                    {item.index}.
                  </span>
                  <span>{item.meta}</span>
                </p>
                <h3 className="mt-2.5 font-display text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                  {item.title}
                </h3>
                <p className="mt-2.5 text-sm text-[var(--text-secondary)] leading-relaxed max-w-[68ch]">
                  {item.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
