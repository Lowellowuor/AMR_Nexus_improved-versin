import { QueryClient } from '@tanstack/react-query';
import { isApiError } from '@/src/api/client';

export const STALE_TIMES = {
  reference: 15 * 60 * 1000, // 15 min: model cards, pathogens, reference mappings
  analytics: 2 * 60 * 1000, // 2 min: summaries, dashboards, county trends
  clinical: 30 * 1000, // 30 sec: predictions, lab queue, cases
  predictions: 30 * 1000,
  cases: 30 * 1000,
  labQueue: 30 * 1000,
  alerts: 10 * 1000, // 10 sec: live alerts, stats, notifications
  auth: 5 * 60 * 1000, // 5 min: /me
} as const;

export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  predictions: {
    all: ['predictions'] as const,
    list: (filters?: Record<string, unknown>) => ['predictions', 'list', filters ?? {}] as const,
    detail: (id: string) => ['predictions', 'detail', id] as const,
    stats: (filters?: Record<string, unknown>) => ['predictions', 'stats', filters ?? {}] as const,
    confirmedStats: (filters?: Record<string, unknown>) =>
      ['predictions', 'confirmed-stats', filters ?? {}] as const,
  },
  cases: {
    all: ['cases'] as const,
    list: (filters?: Record<string, unknown>) => ['cases', 'list', filters ?? {}] as const,
    detail: (id: string) => ['cases', 'detail', id] as const,
    byId: (id: string) => ['cases', 'detail', id] as const,
  },
  labQueue: {
    all: ['lab-queue'] as const,
    list: (filters?: Record<string, unknown>) => ['lab-queue', 'list', filters ?? {}] as const,
  },
  analytics: {
    all: ['analytics'] as const,
    dashboard: (filters?: Record<string, unknown>) => ['analytics', 'dashboard', filters ?? {}] as const,
    summary: (filters?: Record<string, unknown>) => ['analytics', 'summary', filters ?? {}] as const,
    countyDetail: (county: string, filters?: Record<string, unknown>) =>
      ['analytics', 'county-detail', county, filters ?? {}] as const,
    pathogens: (filters?: Record<string, unknown>) => ['analytics', 'pathogens', filters ?? {}] as const,
    pathogen: (code: string, filters?: Record<string, unknown>) =>
      ['analytics', 'pathogen', code, filters ?? {}] as const,
    comparePeriods: (params?: Record<string, unknown>) =>
      ['analytics', 'compare-periods', params ?? {}] as const,
    glassIndicators: (filters?: Record<string, unknown>) =>
      ['analytics', 'glass-indicators', filters ?? {}] as const,
  },
  alerts: {
    all: ['alerts'] as const,
    list: (filters?: Record<string, unknown>) => ['alerts', 'list', filters ?? {}] as const,
    stats: (filters?: Record<string, unknown>) => ['alerts', 'stats', filters ?? {}] as const,
  },
  actions: {
    all: ['actions'] as const,
    list: (filters?: Record<string, unknown>) => ['actions', 'list', filters ?? {}] as const,
  },
  ml: {
    modelCard: ['ml', 'model-card'] as const,
    registry: ['ml', 'registry'] as const,
    active: ['ml', 'active'] as const,
    performance: ['ml', 'performance'] as const,
    calibration: ['ml', 'calibration'] as const,
    drift: ['ml', 'drift'] as const,
  },
  admin: {
    users: (filters?: Record<string, unknown>) => ['admin', 'users', filters ?? {}] as const,
    auditEvents: (filters?: Record<string, unknown>) => ['admin', 'audit-events', filters ?? {}] as const,
    auditStats: (filters?: Record<string, unknown>) => ['admin', 'audit-stats', filters ?? {}] as const,
    breakGlass: ['admin', 'break-glass'] as const,
  },
  notifications: {
    preferences: ['notifications', 'preferences'] as const,
    status: ['notifications', 'status'] as const,
    log: (filters?: Record<string, unknown>) => ['notifications', 'log', filters ?? {}] as const,
  },
} as const;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: STALE_TIMES.analytics,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (isApiError(error) && error.status >= 400 && error.status < 500) {
          return false;
        }
        return failureCount < 1;
      },
    },
    mutations: {
      retry: false,
    },
  },
});
