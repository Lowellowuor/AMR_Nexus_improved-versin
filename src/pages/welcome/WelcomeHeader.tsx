import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Globe2,
  HelpCircle,
  Home,
  LogIn,
  Menu,
  Microscope,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '@/src/hooks/useAuth';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import {
  buildWelcomeSearchIndex,
  filterWelcomeSearch,
  type WelcomeSearchItem,
} from '@/src/pages/welcome/searchIndex';

const NAV_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  '/welcome/capabilities': Microscope,
  '/welcome/one-health': Globe2,
  '/welcome/safety': ShieldCheck,
  '/welcome/access': HelpCircle,
};

export function WelcomeBrandMark() {
  return (
    <svg
      width="28"
      height="28"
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

export function WelcomeHeader({ hideSignInButton = false }: WelcomeHeaderProps) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const searchRef = useRef<HTMLDivElement | null>(null);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);

  const searchIndex = useMemo(() => buildWelcomeSearchIndex(), []);
  const results = useMemo(
    () => filterWelcomeSearch(searchQuery, searchIndex),
    [searchQuery, searchIndex]
  );

  const authHref = isAuthenticated ? '/dashboard' : '/login';
  const authLabel = isAuthenticated ? 'Open Dashboard' : 'Sign in';

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchFocused(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const handleResultClick = (item: WelcomeSearchItem) => {
    setSearchFocused(false);
    setMenuOpen(false);
    setSearchQuery('');

    if (item.external) {
      window.open(item.route, '_blank', 'noopener,noreferrer');
      return;
    }
    navigate(item.route);
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (results.length > 0) {
      handleResultClick(results[0]);
    }
  };

  const showDropdownResults = searchFocused && searchQuery.trim().length > 0;

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-full focus:bg-[#4E693F] focus:text-white focus:text-sm focus:font-medium"
      >
        {WELCOME_CONTENT.header.skipLinkLabel}
      </a>

      <header className="sticky top-0 z-40 bg-[#FAF6F2] border-b border-[#EAE1D8]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-[74px] flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/welcome"
            className="flex items-center gap-2.5 text-[#241E1C] whitespace-nowrap shrink-0"
          >
            <span className="font-editorial text-[1.15rem] font-bold leading-none tracking-[-0.02em]">
              {WELCOME_CONTENT.brand.name}
            </span>
            <WelcomeBrandMark />
          </Link>

          {/* Zone 2: Clean single-line sub-page nav links with content-matched icons */}
          <nav
            aria-label="Primary pages"
            className="hidden lg:flex items-center gap-5 text-sm font-medium text-[#4B413A]"
          >
            {WELCOME_CONTENT.header.navLinks.map((item) => {
              const isActive = location.pathname === item.href;
              const NavIcon = NAV_ICONS[item.href];
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-[#241E1C] ${
                    isActive
                      ? 'text-[#241E1C] underline decoration-[#CF572E] decoration-2 underline-offset-8'
                      : 'hover:underline underline-offset-8'
                  }`}
                >
                  {NavIcon && (
                    <NavIcon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-[#CF572E]' : 'text-[#6B6159]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Live pill search + Terracotta CTA + Drawer toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <div ref={searchRef} className="relative hidden sm:block w-[210px] xl:w-[250px]">
              <form onSubmit={handleSearchSubmit} role="search" aria-label="Search AMR Nexus">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F554E]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search anything..."
                  aria-label="Search capabilities, standards, glossary, roles, or FAQ"
                  className="w-full h-10 pl-10 pr-8 rounded-full border border-[#CFC5BB] bg-[#FAF6F2] text-sm text-[#241E1C] placeholder:text-[#6E635B] focus:bg-white focus:border-[#4E693F] focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 inline-flex items-center justify-center rounded-full text-[#6E635B] hover:text-[#241E1C] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </form>

              {showDropdownResults && (
                <div
                  role="listbox"
                  aria-label="Search results"
                  className="absolute right-0 top-full mt-2 w-[340px] sm:w-[390px] max-h-[380px] overflow-y-auto rounded-[22px] bg-white border border-[#E5DCD2] shadow-xl p-2 z-50"
                >
                  {results.length === 0 ? (
                    <p className="px-4 py-5 text-sm text-[#6E635B] text-center">
                      No matches for &ldquo;{searchQuery}&rdquo;. Try CLSI, One Health, offline, or
                      privacy.
                    </p>
                  ) : (
                    <ul className="space-y-0.5">
                      {results.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleResultClick(item)}
                            className="w-full text-left px-3.5 py-2.5 rounded-[14px] hover:bg-[#F4ECE4] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-editorial text-sm font-semibold text-[#241E1C] truncate">
                                {item.title}
                              </span>
                              <span className="text-[11px] font-medium text-[#4E693F] shrink-0">
                                {item.category}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-[#645A53] line-clamp-2">
                              {item.summary}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {!hideSignInButton && (
              <Link
                to={authHref}
                className="hidden md:inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#CF572E] hover:bg-[#B84A24] text-white px-5 py-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{authLabel}</span>
              </Link>
            )}

            <button
              type="button"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              aria-controls="welcome-nav-drawer"
              onClick={() => {
                setMenuOpen((prev) => !prev);
                setTimeout(() => mobileInputRef.current?.focus(), 60);
              }}
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full text-[#241E1C] hover:bg-[#EFE7DE] transition-colors cursor-pointer shrink-0"
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile / tablet drawer */}
        {menuOpen && (
          <nav
            id="welcome-nav-drawer"
            aria-label="Mobile navigation"
            className="lg:hidden border-t border-[#EAE1D8] bg-[#FAF6F2] px-4 sm:px-6 py-5"
          >
            <div className="max-w-[1200px] mx-auto space-y-4">
              <div className="sm:hidden relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F554E]"
                  aria-hidden="true"
                />
                <input
                  ref={mobileInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search standards, roles, FAQ..."
                  className="w-full h-11 pl-10 pr-4 rounded-full border border-[#CFC5BB] bg-white text-sm text-[#241E1C] placeholder:text-[#6E635B] focus:border-[#4E693F] focus:outline-none"
                />
                {searchQuery.trim().length > 0 && (
                  <div className="mt-2 rounded-[18px] bg-white border border-[#E5DCD2] p-2 space-y-0.5">
                    {results.length === 0 ? (
                      <p className="px-3 py-3 text-xs text-[#6E635B]">No matching topics found.</p>
                    ) : (
                      results.slice(0, 5).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleResultClick(item)}
                          className="w-full text-left px-3 py-2 rounded-[12px] hover:bg-[#F4ECE4] text-sm text-[#241E1C]"
                        >
                          <span className="font-semibold">{item.title}</span>
                          <span className="ml-2 text-xs text-[#4E693F]">{item.category}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <Link
                  to="/welcome"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full text-sm font-medium text-[#241E1C] hover:bg-[#F4ECE4] transition-colors"
                >
                  <Home className="h-4 w-4 text-[#4E693F] shrink-0" aria-hidden="true" />
                  <span>Overview</span>
                </Link>
                {WELCOME_CONTENT.header.navLinks.map((item) => {
                  const NavIcon = NAV_ICONS[item.href];
                  return (
                    <Link
                      key={item.href}
                      to={item.href}
                      onClick={() => setMenuOpen(false)}
                      className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full text-sm font-medium text-[#241E1C] hover:bg-[#ECE8FC] transition-colors"
                    >
                      {NavIcon && (
                        <NavIcon className="h-4 w-4 text-[#4E693F] shrink-0" aria-hidden="true" />
                      )}
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
                <Link
                  to="/privacy"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full text-sm font-medium text-[#241E1C] hover:bg-[#E5F0EA] transition-colors"
                >
                  <ShieldCheck className="h-4 w-4 text-[#4E693F] shrink-0" aria-hidden="true" />
                  <span>Privacy &amp; DPIA</span>
                </Link>
              </div>

              {!hideSignInButton && (
                <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-[#E5DCD2]">
                  <Link
                    to={authHref}
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#CF572E] hover:bg-[#B84A24] text-white px-6 py-2 text-sm font-semibold whitespace-nowrap transition-colors"
                  >
                    <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{authLabel}</span>
                  </Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
