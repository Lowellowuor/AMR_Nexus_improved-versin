import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import { WelcomeBrandMark } from '@/src/pages/welcome/WelcomeHeader';

export function WelcomeFooter() {
  const [operational, setOperational] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);

    // ASSUMED CONTRACT: optional unauthenticated GET /health returning 2xx JSON
    fetch('/health', {
      method: 'GET',
      credentials: 'omit',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
      .then((res) => {
        const contentType = res.headers.get('content-type') || '';
        if (!cancelled && res.ok && contentType.includes('application/json')) {
          setOperational(true);
        }
      })
      .catch(() => {
        // Hide status indicator silently when /health is absent or unreachable
      })
      .finally(() => {
        window.clearTimeout(timer);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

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
            {operational && (
              <p className="text-xs font-medium text-[var(--status-success-text)]">
                System status: operational
              </p>
            )}
          </div>

          <div className="md:col-span-3 space-y-2.5 text-xs sm:text-sm">
            <h2 className="font-display text-xs font-semibold text-[var(--text-muted)]">
              Navigation
            </h2>
            <ul className="space-y-2">
              {WELCOME_CONTENT.footer.links.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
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
          <p>Self-hosted public-health deployment · No third-party trackers</p>
        </div>
      </div>
    </footer>
  );
}
