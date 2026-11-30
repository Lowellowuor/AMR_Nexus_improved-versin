import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { Button, IconButton } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function WelcomeBrandMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="14" fill="var(--accent-teal)" />
      <path
        d="M32 12L17 18.5V31.5C17 41.2 23.4 49.9 32 52.5C40.6 49.9 47 41.2 47 31.5V18.5L32 12Z"
        stroke="#ffffff"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path
        d="M25 32.5L30 37.5L40 26.5"
        stroke="#ffffff"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function WelcomeHeader() {
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const firstMobileLinkRef = useRef<HTMLAnchorElement | null>(null);

  const authHref = isAuthenticated ? '/dashboard' : '/login';
  const authLabel = isAuthenticated
    ? WELCOME_CONTENT.header.dashboardLabel
    : WELCOME_CONTENT.header.signInLabel;

  useEffect(() => {
    if (!mobileMenuOpen) return;
    firstMobileLinkRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-[var(--radius-btn)] focus:bg-[var(--accent-teal-btn)] focus:text-white focus:text-sm focus:font-medium"
      >
        {WELCOME_CONTENT.header.skipLinkLabel}
      </a>

      <header className="sticky top-0 z-40 border-b border-[var(--border-primary)] bg-[var(--bg-secondary)]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 md:gap-8">
          <Link
            to="/welcome"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            <WelcomeBrandMark />
            <span>{WELCOME_CONTENT.brand.name}</span>
          </Link>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--text-secondary)]"
          >
            {WELCOME_CONTENT.header.navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="hover:text-[var(--text-primary)] hover:underline whitespace-nowrap shrink-0"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <IconButton
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </IconButton>

            <Link to={authHref} className="hidden sm:inline-flex">
              <Button
                variant="primary"
                size="md"
                rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
              >
                {authLabel}
              </Button>
            </Link>

            <button
              ref={menuButtonRef}
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="welcome-mobile-nav"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-[var(--radius-btn)] border border-[var(--border-secondary)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            id="welcome-mobile-nav"
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[var(--border-primary)] bg-[var(--bg-secondary)] px-4 py-4 space-y-2"
          >
            {WELCOME_CONTENT.header.navLinks.map((item, idx) => (
              <a
                key={item.href}
                ref={idx === 0 ? firstMobileLinkRef : undefined}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 px-3 rounded-[var(--radius-btn)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
              >
                {item.label}
              </a>
            ))}
            <div className="pt-2 border-t border-[var(--border-primary)]">
              <Link
                to={authHref}
                onClick={() => setMobileMenuOpen(false)}
                className="w-full min-h-[44px] px-4 py-2 rounded-[var(--radius-btn)] bg-[var(--accent-teal-btn)] text-white text-sm font-medium inline-flex items-center justify-center gap-2"
              >
                <span>{authLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
