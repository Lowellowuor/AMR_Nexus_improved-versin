import React from 'react';
import { AlertTriangle, Cpu } from 'lucide-react';

export interface SourceBadgeProps {
  source?: 'ml' | 'fallback' | string;
  fallbackUsed?: boolean;
  className?: string;
}

export function SourceBadge({ source, fallbackUsed, className = '' }: SourceBadgeProps) {
  const isFallback = fallbackUsed === true || source?.toLowerCase() === 'fallback';

  if (isFallback) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)] ${className}`}
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Rule-based estimate (fallback)</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)] ${className}`}
    >
      <Cpu className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>ML model output</span>
    </span>
  );
}
