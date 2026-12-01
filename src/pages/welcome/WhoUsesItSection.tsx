import React, { useState } from 'react';
import { WELCOME_CONTENT, type RoleSummary } from '@/src/pages/welcome/content';

export function WhoUsesItSection() {
  const roles = WELCOME_CONTENT.whoUsesIt.roles;
  const [selectedRoleId, setSelectedRoleId] = useState<RoleSummary['id']>(roles[0].id);
  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? roles[0];

  return (
    <section aria-labelledby="who-uses-it-heading" className="border-t border-[var(--border-primary)]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="max-w-2xl">
            <h2
              id="who-uses-it-heading"
              className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]"
            >
              {WELCOME_CONTENT.whoUsesIt.heading}
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
              {WELCOME_CONTENT.whoUsesIt.subheading}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Platform user roles"
            className="flex flex-wrap items-center gap-1.5 p-1 rounded-[var(--radius-btn)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] shrink-0"
          >
            {roles.map((role) => {
              const active = role.id === selectedRole.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  role="tab"
                  id={`role-tab-${role.id}`}
                  aria-selected={active}
                  aria-controls={`role-panel-${role.id}`}
                  onClick={() => setSelectedRoleId(role.id)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-[calc(var(--radius-btn)-2px)] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-teal-btn)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {role.title}
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="tabpanel"
          id={`role-panel-${selectedRole.id}`}
          aria-labelledby={`role-tab-${selectedRole.id}`}
          className="p-6 sm:p-8 rounded-[var(--radius-card)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          <div className="lg:col-span-5 space-y-2">
            <p className="text-xs font-medium text-[var(--accent-teal-text)]">
              {selectedRole.scope}
            </p>
            <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
              {selectedRole.title}
            </h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {selectedRole.description}
            </p>
          </div>

          <div className="lg:col-span-7 border-t lg:border-t-0 lg:border-l border-[var(--border-primary)] pt-4 lg:pt-0 lg:pl-6 space-y-3">
            <h4 className="font-display text-xs font-semibold text-[var(--text-muted)]">
              Clinical & governance guardrails
            </h4>
            <ul className="space-y-2.5">
              {selectedRole.guardrails.map((item, idx) => (
                <li
                  key={item}
                  className="flex items-start gap-3 text-sm text-[var(--text-secondary)] leading-relaxed"
                >
                  <span className="font-mono tabular-nums text-xs font-semibold text-[var(--accent-teal-text)] mt-0.5 shrink-0">
                    0{idx + 1}.
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
