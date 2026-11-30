import { useEffect, useRef } from 'react';

interface ShortcutHandlers {
  onFocusSearch?: () => void;
  onNavigate?: (path: string) => void;
  onRefresh?: () => void;
  onExport?: () => void;
  onCopyLink?: () => void;
  onToggleHelp?: () => void;
  enabled?: boolean;
}

const GO_ROUTE_MAP: Record<string, string> = {
  d: '/dashboard',
  p: '/predict',
  h: '/history',
  a: '/alerts',
  c: '/cases',
  l: '/lab-queue',
  n: '/analytics',
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers): void {
  const pendingGRef = useRef<number | null>(null);

  useEffect(() => {
    if (handlers.enabled === false) return;

    const clearPendingG = () => {
      if (pendingGRef.current !== null) {
        window.clearTimeout(pendingGRef.current);
        pendingGRef.current = null;
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      const key = event.key.toLowerCase();

      if (pendingGRef.current !== null) {
        clearPendingG();
        const destination = GO_ROUTE_MAP[key];
        if (destination && handlers.onNavigate) {
          event.preventDefault();
          handlers.onNavigate(destination);
          return;
        }
      }

      if (key === 'g') {
        pendingGRef.current = window.setTimeout(() => {
          pendingGRef.current = null;
        }, 800);
        return;
      }

      if (event.key === '/') {
        if (handlers.onFocusSearch) {
          event.preventDefault();
          handlers.onFocusSearch();
        }
        return;
      }

      if (event.key === '?') {
        if (handlers.onToggleHelp) {
          event.preventDefault();
          handlers.onToggleHelp();
        }
        return;
      }

      if (key === 'r' && handlers.onRefresh) {
        event.preventDefault();
        handlers.onRefresh();
        return;
      }

      if (key === 'e' && handlers.onExport) {
        event.preventDefault();
        handlers.onExport();
        return;
      }

      if (key === 'c' && handlers.onCopyLink) {
        event.preventDefault();
        handlers.onCopyLink();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearPendingG();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handlers]);
}
