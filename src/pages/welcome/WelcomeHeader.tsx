import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth } from '@/src/hooks/useAuth';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export function WelcomeBrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M18 31V14M18 22L10 15M18 19L26 13M18 14L13 8M18 14L23 8"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="14.5" r="2.6" fill="#4E693F" />
      <circle cx="26" cy="12.5" r="2.6" fill="#CF572E" />
      <circle cx="12.5" cy="7.5" r="2.3" fill="#8B72BE" />
      <circle cx="23.5" cy="7.5" r="2.3" fill="#3B82A6" />
      <circle cx="18" cy="13.5" r="2.4" fill="#D99B38" />
    </svg>
  );
}

interface WelcomeHeaderProps {
  hideSignInButton?: boolean;
}

const TOP_NAV_LINKS = [
  { href: '/welcome/capabilities', label: 'Capabilities' },
  { href: '/welcome/one-health', label: 'One Health' },
  { href: '/welcome/safety', label: 'Safety' },
  { href: '/welcome/access', label: 'Access' },
] as const;

export function WelcomeHeader({ hideSignInButton = false }: WelcomeHeaderProps) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const authHref = isAuthenticated ? '/dashboard' : '/login';
  const authLabel = isAuthenticated ? 'Open dashboard' : 'Sign in';

  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-md focus:bg-[#4E693F] focus:text-[#FAF6F2] focus:text-sm focus:font-medium"
      >
        {WELCOME_CONTENT.header.skipLinkLabel}
      </a>

      <header className="sticky top-0 z-40 bg-[#FAF6F2]/95 backdrop-blur-sm border-b border-[#EAE1D8]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark + original phylogenetic node logo */}
          <Link
            to="/welcome"
            className="inline-flex items-center gap-2 font-editorial text-[1.125rem] font-bold tracking-[-0.02em] text-[#241E1C] whitespace-nowrap shrink-0"
          >
            <WelcomeBrandMark size={26} />
            <span>{WELCOME_CONTENT.brand.name}</span>
          </Link>

          {/* Zone 2: Clean single-line text nav links */}
          <nav
            aria-label="Primary pages"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4B413A]"
          >
            {TOP_NAV_LINKS.map((item) => {
              const isActive = location.pathname === item.href;
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#241E1C] ${
                    isActive
                      ? 'text-[#241E1C] underline decoration-[#CF572E] decoration-2 underline-offset-8'
                      : 'hover:underline underline-offset-8'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action + mobile menu trigger */}
          <div className="flex items-center gap-3 shrink-0">
            {!hideSignInButton && (
              <Link
                to={authHref}
                className="hidden md:inline-flex min-h-[38px] items-center justify-center rounded-md bg-[#4E693F] hover:bg-[#3F5732] text-[#FAF6F2] px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {authLabel}
              </Link>
            )}

            <button
              type="button"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              aria-controls="welcome-nav-drawer"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md text-[#241E1C] hover:bg-[#F4ECE4] transition-colors cursor-pointer shrink-0"
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {menuOpen && (
          <nav
            id="welcome-nav-drawer"
            aria-label="Mobile navigation"
            className="md:hidden border-t border-[#EAE1D8] bg-[#FAF6F2] px-4 py-4"
          >
            <div className="flex flex-col gap-1">
              <Link
                to="/welcome"
                onClick={() => setMenuOpen(false)}
                className="px-3 py-2.5 rounded-md text-sm font-medium text-[#241E1C] hover:bg-[#F4ECE4]"
              >
                Overview
              </Link>
              {TOP_NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  to={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="px-3 py-2.5 rounded-md text-sm font-medium text-[#241E1C] hover:bg-[#F4ECE4]"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                to="/privacy"
                onClick={() => setMenuOpen(false)}
                className="px-3 py-2.5 rounded-md text-sm font-medium text-[#241E1C] hover:bg-[#F4ECE4]"
              >
                Privacy and DPIA
              </Link>
              {!hideSignInButton && (
                <Link
                  to={authHref}
                  onClick={() => setMenuOpen(false)}
                  className="mt-2 inline-flex min-h-[42px] items-center justify-center rounded-md bg-[#4E693F] text-[#FAF6F2] px-4 py-2 text-sm font-semibold"
                >
                  {authLabel}
                </Link>
              )}
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
