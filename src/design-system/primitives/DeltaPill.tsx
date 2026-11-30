import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

export interface DeltaPillProps {
  deltaPp: number;
  contextLabel?: string;
  higherIsWorse?: boolean;
  className?: string;
}

export function DeltaPill({
  deltaPp,
  contextLabel = 'vs national',
  higherIsWorse = true,
  className = '',
}: DeltaPillProps) {
  const isZero = Math.abs(deltaPp) < 0.05;
  const isPositive = deltaPp > 0;

  let toneClasses =
    'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-secondary)]';
  let Icon = Minus;
  let directionText = 'at baseline';

  if (!isZero) {
    const isAdverse = higherIsWorse ? isPositive : !isPositive;
    toneClasses = isAdverse
      ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]'
      : 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]';
    Icon = isPositive ? ArrowUpRight : ArrowDownRight;
    directionText = isPositive ? 'above' : 'below';
  }

  const formattedDelta = isZero
    ? `0.0 pp ${contextLabel}`
    : `${isPositive ? '+' : '-'}${Math.abs(deltaPp).toFixed(1)} pp ${directionText} ${contextLabel.replace(/^vs\s+/i, '')}`;

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap tabular-nums ${toneClasses} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{isZero ? `0.0 pp ${contextLabel}` : formattedDelta}</span>
    </span>
  );
}
