import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  ChevronDown,
  HelpCircle,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { WelcomeBrandMark } from '@/src/pages/welcome/WelcomeHeader';
import { apiClient } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { NAV_GROUPS, NAV_ITEMS } from '@/src/config/navigation';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { ErrorState, IconButton, useToast } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { useKeyboardShortcuts } from '@/src/hooks/useKeyboardShortcuts';
import { queryKeys, STALE_TIMES } from '@/src/lib/queryClient';
import { STANDARDS_IN_FORCE } from '@/src/lib/standards';
import type { StandardsRegistry } from '@/src/types/amr';
import { KeyboardShortcutsModal } from '@/src/components/Layout/KeyboardShortcutsModal';
import { OfflineIndicator } from '@/src/components/pwa/OfflineIndicator';
import { PWAInstallButton } from '@/src/components/pwa/PWAInstallButton';

interface AlertsStatsResponse {
  unread_count?: number;
  open_count?: number;
  critical_count?: number;
}

class RouteErrorBoundary extends React.Component<
  { children: React.ReactNode; routeKey: string },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode; routeKey: string }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prevProps: { routeKey: string }) {
    if (prevProps.routeKey !== this.props.routeKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <ErrorState
          title="Unable to render this surveillance view"
          message={this.state.error.message || 'An unexpected display error occurred.'}
          onRetry={() => this.setState({ error: null })}
        />
      );
    }
    return this.props.children;
  }
}

export function AppShell() {
  const { user, logout, logoutAll, isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const rqClient = useQueryClient();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const visibleNavItems = useMemo(() => {
    if (!user) return [];
    return NAV_ITEMS.filter((item) => item.allowedRoles.includes(user.role));
  }, [user]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return visibleNavItems.slice(0, 6);
    return visibleNavItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.path.toLowerCase().includes(q)
    );
  }, [searchQuery, visibleNavItems]);

  const alertsStatsQuery = useQuery({
    queryKey: queryKeys.alerts.stats(),
    queryFn: () => apiClient.get<AlertsStatsResponse>(API_ENDPOINTS.alerts.stats),
    enabled: isAuthenticated,
    staleTime: STALE_TIMES.alerts,
  });

  const standardsQuery = useQuery({
    queryKey: ['system', 'standards'],
    queryFn: () => apiClient.get<StandardsRegistry>(API_ENDPOINTS.system.standards),
    enabled: isAuthenticated,
    staleTime: STALE_TIMES.analytics,
  });

  const standards = standardsQuery.data ?? STANDARDS_IN_FORCE;
  const unreadAlertsCount =
    alertsStatsQuery.data?.unread_count ?? alertsStatsQuery.data?.open_count ?? 0;

  useEffect(() => {
    setMobileNavOpen(false);
    setUserMenuOpen(false);
    setSearchOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useKeyboardShortcuts({
    onFocusSearch: () => {
      searchInputRef.current?.focus();
      setSearchOpen(true);
    },
    onNavigate: (path) => {
      const target = visibleNavItems.find((item) => item.path === path);
      if (target) {
        navigate(target.path);
      }
    },
    onRefresh: () => {
      void rqClient.invalidateQueries();
      pushToast({ title: 'Data refreshed', tone: 'info', durationMs: 2500 });
    },
    onCopyLink: () => {
      void navigator.clipboard?.writeText(window.location.href).then(() => {
        pushToast({ title: 'Page link copied to clipboard', tone: 'success', durationMs: 2500 });
      });
    },
    onToggleHelp: () => {
      setShortcutsOpen((prev) => !prev);
    },
  });

  const handleLogoutAll = async () => {
    setUserMenuOpen(false);
    await logoutAll();
    pushToast({ title: 'Signed out from all devices', tone: 'info' });
  };

  const renderSidebarLinks = (compact: boolean) => (
    <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
      {NAV_GROUPS.map((group) => {
        const items = visibleNavItems.filter((item) => item.group === group);
        if (items.length === 0) return null;

        return (
          <div key={group}>
            {!compact && (
              <p className="px-2.5 mb-1.5 text-xs font-medium text-[var(--text-muted)]">
                {group}
              </p>
            )}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      title={compact ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-3 py-2 rounded-full text-sm transition-colors duration-150 ${
                          isActive
                            ? 'bg-[var(--accent-teal-surface)] text-[var(--accent-teal-text)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]'
                        } ${compact ? 'justify-center' : ''}`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                      {!compact && <span className="truncate flex-1">{item.label}</span>}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Sticky Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen overflow-hidden border-r border-[var(--border-primary)] bg-[var(--bg-secondary)] transition-[width] duration-150 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[256px]'
        }`}
      >
        <div className="h-[68px] shrink-0 px-4 flex items-center justify-between border-b border-[var(--border-primary)]">
          {!sidebarCollapsed && (
            <NavLink
              to="/dashboard"
              className="flex items-center gap-2 font-editorial text-lg font-bold tracking-[-0.02em] text-[var(--text-primary)] whitespace-nowrap"
            >
              <span>AMR Nexus</span>
              <WelcomeBrandMark />
            </NavLink>
          )}
          <IconButton
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((prev) => !prev)}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </IconButton>
        </div>

        {renderSidebarLinks(sidebarCollapsed)}

        {!sidebarCollapsed && user && (
          <div className="shrink-0 p-3 border-t border-[var(--border-primary)] text-xs text-[var(--text-muted)]">
            <p className="font-medium text-[var(--text-secondary)] truncate">
              {user.county ? `${user.county} County Scope` : 'National Surveillance Scope'}
            </p>
            <p className="mt-0.5 capitalize">Role: {user.role}</p>
          </div>
        )}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full flex flex-col bg-[var(--bg-secondary)] border-r border-[var(--border-primary)]">
            <div className="h-[68px] shrink-0 px-4 flex items-center justify-between border-b border-[var(--border-primary)]">
              <span className="flex items-center gap-2 font-editorial text-lg font-bold tracking-[-0.02em]">
                <span>AMR Nexus</span>
                <WelcomeBrandMark />
              </span>
              <IconButton aria-label="Close navigation menu" onClick={() => setMobileNavOpen(false)}>
                <X className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </div>
            {renderSidebarLinks(false)}
          </aside>
        </div>
      )}

      {/* Main Content Column — scrolls natively with the window */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header
          data-app-topbar="true"
          className="h-[68px] shrink-0 px-4 lg:px-6 flex items-center justify-between gap-4 border-b border-[var(--border-primary)] bg-[var(--bg-primary)] sticky top-0 z-30"
        >
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <IconButton
              aria-label="Open navigation menu"
              className="lg:hidden"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </IconButton>

            {/* Global Search (/) */}
            <div ref={searchBoxRef} className="relative flex-1 max-w-md">
              <Search
                className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSearchOpen(false);
                    searchInputRef.current?.blur();
                  } else if (e.key === 'Enter' && searchResults.length > 0) {
                    navigate(searchResults[0].path);
                    setSearchOpen(false);
                    setSearchQuery('');
                  }
                }}
                placeholder="Jump to page or module (press /)"
                aria-label="Global search"
                className="w-full min-h-[40px] pl-10 pr-4 py-1.5 text-sm bg-[var(--bg-secondary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border border-[var(--border-secondary)] rounded-full focus:border-[var(--accent-teal)] focus:outline-none transition-colors"
              />

              {searchOpen && (
                <div className="absolute left-0 right-0 mt-1.5 bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded-[var(--radius-card)] overflow-hidden z-40">
                  <div className="px-3 py-1.5 text-xs text-[var(--text-muted)] border-b border-[var(--border-primary)]">
                    Quick navigation
                  </div>
                  <ul className="max-h-64 overflow-y-auto py-1">
                    {searchResults.length === 0 ? (
                      <li className="px-3 py-2 text-xs text-[var(--text-muted)]">
                        No matching pages available for your role.
                      </li>
                    ) : (
                      searchResults.map((item) => {
                        const Icon = item.icon;
                        return (
                          <li key={item.path}>
                            <button
                              type="button"
                              onClick={() => {
                                navigate(item.path);
                                setSearchOpen(false);
                                setSearchQuery('');
                              }}
                              className="w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-[var(--bg-tertiary)] text-[var(--text-primary)] cursor-pointer"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <Icon className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" aria-hidden={true} />
                                <span className="truncate font-medium">{item.label}</span>
                                <span className="text-[var(--text-muted)]">· {item.group}</span>
                              </span>
                              {item.shortcut && (
                                <kbd className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                                  {item.shortcut}
                                </kbd>
                              )}
                            </button>
                          </li>
                        );
                      })
                    )}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton compact />

            <IconButton
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              onClick={() => setShortcutsOpen(true)}
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </IconButton>

            <IconButton
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </IconButton>

            <IconButton
              aria-label={`Alerts (${unreadAlertsCount} unread)`}
              onClick={() => navigate('/alerts')}
              className="relative"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadAlertsCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--status-critical-text)] text-[var(--bg-primary)] text-[10px] font-mono font-semibold tabular-nums flex items-center justify-center">
                  {unreadAlertsCount > 99 ? '99+' : unreadAlertsCount}
                </span>
              )}
            </IconButton>

            {/* User Menu */}
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                onClick={() => setUserMenuOpen((prev) => !prev)}
                className="min-h-[38px] px-2.5 py-1.5 flex items-center gap-2 rounded-[var(--radius-btn)] border border-[var(--border-primary)] bg-[var(--bg-primary)] hover:bg-[var(--bg-tertiary)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
              >
                <span className="max-w-[130px] truncate">
                  {user?.full_name || user?.email || 'Account'}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-60 bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded-[var(--radius-card)] py-1 z-40"
                >
                  <div className="px-3 py-2 border-b border-[var(--border-primary)]">
                    <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {user?.full_name || user?.email}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {user?.email} · {user?.role}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigate('/settings')}
                    className="w-full px-3 py-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Profile & preferences</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigate('/settings?tab=security')}
                    className="w-full px-3 py-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Change password</span>
                  </button>

                  <div className="my-1 border-t border-[var(--border-primary)]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={logout}
                    className="w-full px-3 py-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogoutAll()}
                    className="w-full px-3 py-2 text-left text-xs text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)] flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign out everywhere</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <OfflineIndicator />

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          <RouteErrorBoundary routeKey={location.pathname}>
            <Outlet />
          </RouteErrorBoundary>
        </main>

        <footer className="border-t border-[var(--border-primary)] bg-[var(--bg-secondary)] px-4 lg:px-6 py-2.5 text-[11px] text-[var(--text-muted)]">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-medium text-[var(--text-secondary)]">Standards in force:</span>
              <span>{standards.clsi_m100}</span>
              <span>· {standards.eucast}</span>
              <span>· {standards.clsi_m39}</span>
              <span>· {standards.who_bppl}</span>
              <span>· {standards.who_aware}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              {standards.data_as_of && (
                <span>Data as of {standards.data_as_of.slice(0, 16).replace('T', ' ')} UTC</span>
              )}
              {typeof standards.facilities_reporting === 'number' && (
                <span>· {standards.facilities_reporting} reporting sites</span>
              )}
              <button
                type="button"
                onClick={() => navigate('/modelling')}
                className="text-[var(--accent-teal-text)] hover:underline cursor-pointer"
              >
                Model Card
              </button>
              <button
                type="button"
                onClick={() => navigate('/privacy')}
                className="text-[var(--accent-teal-text)] hover:underline cursor-pointer"
              >
                Privacy &amp; DPA
              </button>
            </div>
          </div>
        </footer>
      </div>

      <KeyboardShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
