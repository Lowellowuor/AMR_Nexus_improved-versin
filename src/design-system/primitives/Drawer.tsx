import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from '@/src/hooks/useFocusTrap';
import { IconButton } from '@/src/design-system/primitives/IconButton';

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Drawer({
  isOpen,
  onClose,
  title,
  subtitle,
  widthClass = 'max-w-xl',
  children,
  footer,
}: DrawerProps) {
  const containerRef = useFocusTrap(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
    >
      <div
        className="fixed inset-0 bg-[var(--bg-overlay)] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={containerRef}
        tabIndex={-1}
        className={`relative z-10 flex flex-col w-full ${widthClass} h-full bg-[var(--bg-secondary)] text-[var(--text-primary)] border-l border-[var(--border-primary)] focus:outline-none`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[var(--border-primary)]">
          <div className="min-w-0">
            <h2 id="drawer-title" className="font-display text-lg font-semibold truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">{subtitle}</p>
            )}
          </div>
          <IconButton aria-label="Close panel" onClick={onClose}>
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="px-5 py-3 border-t border-[var(--border-primary)] bg-[var(--bg-primary)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
