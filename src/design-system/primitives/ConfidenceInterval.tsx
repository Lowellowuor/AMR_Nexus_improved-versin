import React from 'react';
import { formatPercent } from '@/src/lib/stats';

export interface ConfidenceIntervalProps {
  rate: number;
  low: number;
  high: number;
  n: number;
  minSample?: number;
  isLowSample?: boolean;
  decimals?: number;
  className?: string;
}

export function ConfidenceInterval({
  rate,
  low,
  high,
  n,
  minSample,
  isLowSample,
  decimals = 1,
  className = '',
}: ConfidenceIntervalProps) {
  if (n <= 0) {
    return (
      <span className={`text-xs text-[var(--text-muted)] tabular-nums ${className}`}>
        not recorded (n=0)
      </span>
    );
  }

  const belowMinimum =
    isLowSample === true || (typeof minSample === 'number' && n < minSample);

  return (
    <span
      className={`inline-flex flex-wrap items-baseline gap-1.5 font-mono tabular-nums text-xs ${
        belowMinimum ? 'text-[var(--text-muted)] opacity-85' : 'text-[var(--text-primary)]'
      } ${className}`}
    >
      <span className="font-semibold">{formatPercent(rate, decimals)}</span>
      <span className="text-[var(--text-muted)]">
        [{formatPercent(low, decimals)}–{formatPercent(high, decimals)}]
      </span>
      <span className="text-[var(--text-muted)]">n={n.toLocaleString()}</span>
      {belowMinimum && (
        <span className="font-sans text-[11px] font-medium text-[var(--status-warning-text)]">
          (low sample)
        </span>
      )}
    </span>
  );
}
