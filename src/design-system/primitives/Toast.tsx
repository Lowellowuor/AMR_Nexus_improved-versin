import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { IconButton } from '@/src/design-system/primitives/IconButton';

export type ToastTone = 'info' | 'success' | 'warning' | 'critical' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const TONE_STYLES: Record<ToastTone, string> = {
  info: 'bg-[var(--bg-secondary)] border-[var(--status-info-border)] text-[var(--text-primary)]',
  success: 'bg-[var(--bg-secondary)] border-[var(--status-success-border)] text-[var(--text-primary)]',
  warning: 'bg-[var(--bg-secondary)] border-[var(--status-warning-border)] text-[var(--text-primary)]',
  critical: 'bg-[var(--bg-secondary)] border-[var(--status-critical-border)] text-[var(--text-primary)]',
  error: 'bg-[var(--bg-secondary)] border-[var(--status-critical-border)] text-[var(--text-primary)]',
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  switch (tone) {
    case 'critical':
    case 'error':
      return <AlertOctagon className="h-4 w-4 text-[var(--status-critical-text)] shrink-0 mt-0.5" aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 text-[var(--status-warning-text)] shrink-0 mt-0.5" aria-hidden="true" />;
    case 'success':
      return <CheckCircle2 className="h-4 w-4 text-[var(--status-success-text)] shrink-0 mt-0.5" aria-hidden="true" />;
    case 'info':
    default:
      return <Info className="h-4 w-4 text-[var(--status-info-text)] shrink-0 mt-0.5" aria-hidden="true" />;
  }
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const item: ToastItem = { tone: 'info', durationMs: 5000, ...toast, id };
      setToasts((prev) => [...prev.slice(-4), item]);

      if (item.durationMs && item.durationMs > 0) {
        window.setTimeout(() => {
          dismissToast(id);
        }, item.durationMs);
      }
    },
    [dismissToast]
  );

  const value = useMemo(() => ({ pushToast, dismissToast }), [pushToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0 no-print"
      >
        {toasts.map((toast) => {
          const tone = toast.tone ?? 'info';
          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-[var(--radius-card)] border ${TONE_STYLES[tone]}`}
            >
              <ToastIcon tone={tone} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--text-primary)]">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{toast.description}</p>
                )}
              </div>
              <IconButton
                size="sm"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </IconButton>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
