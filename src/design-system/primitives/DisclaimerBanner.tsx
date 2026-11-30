import React from 'react';
import { ShieldAlert } from 'lucide-react';

export const CLINICAL_DISCLAIMER_TEXT =
  'Decision support only. Not a diagnosis. Confirm with laboratory culture and susceptibility results before changing treatment.';

export interface DisclaimerBannerProps {
  className?: string;
  extraNote?: string;
}

export function DisclaimerBanner({ className = '', extraNote }: DisclaimerBannerProps) {
  return (
    <div
      role="note"
      data-clinical-disclaimer="true"
      className={`flex items-start gap-3 px-4 py-3 rounded-[var(--radius-card)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] ${className}`}
    >
      <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="text-xs leading-relaxed">
        <p className="font-semibold">{CLINICAL_DISCLAIMER_TEXT}</p>
        {extraNote && <p className="mt-1 opacity-90">{extraNote}</p>}
      </div>
    </div>
  );
}
