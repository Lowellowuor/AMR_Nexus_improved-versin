import React from 'react';
import { Link } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import { WelcomeBrandMark } from '@/src/pages/welcome/WelcomeHeader';

export function WelcomeFooter() {
  const { theme, toggleTheme } = useTheme();

  return (
    <footer className="border-t border-[var(--border-primary)] bg-[var(--bg-secondary)]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5 font-display text-base font-bold text-[var(--text-primary)]">
              <WelcomeBrandMark />
              <span>{WELCOME_CONTENT.brand.name}</span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-sm">
              {WELCOME_CONTENT.brand.shortDescription}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Decision support only · Confirm with CLSI/EUCAST culture and AST.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-xs sm:text-sm">
            <h2 className="font-display text-xs font-semibold text-[var(--text-muted)]">
              Governance links
            </h2>
            <ul className="space-y-2">
              {WELCOME_CONTENT.footer.links.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline whitespace-nowrap"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="pt-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="min-h-[40px] px-3 py-1.5 inline-flex items-center gap-2 rounded-[var(--radius-btn)] border border-[var(--border-secondary)] bg-[var(--bg-primary)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Light theme</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Dark theme</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="md:col-span-4 space-y-2.5 text-xs sm:text-sm">
            <h2 className="font-display text-xs font-semibold text-[var(--text-muted)]">
              {WELCOME_CONTENT.footer.contactsHeading}
            </h2>
            <ul className="space-y-2">
              {WELCOME_CONTENT.footer.contacts.map((contact) => (
                <li key={contact.email} className="flex flex-wrap items-baseline gap-1.5">
                  <span className="text-[var(--text-muted)]">{contact.label}:</span>
                  <a
                    href={`mailto:${contact.email}`}
                    className="font-mono text-xs text-[var(--accent-teal-text)] hover:underline"
                  >
                    {contact.email}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <p>{WELCOME_CONTENT.brand.copyrightLine}</p>
          <p>Kenya Digital Health Act 2023 · DPA 2019 · No third-party trackers</p>
        </div>
      </div>
    </footer>
  );
}
