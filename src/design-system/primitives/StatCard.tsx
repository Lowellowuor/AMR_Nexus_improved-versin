import React from 'react';
import { Card } from '@/src/design-system/primitives/Card';
import { DeltaPill } from '@/src/design-system/primitives/DeltaPill';
import { Skeleton } from '@/src/design-system/primitives/Skeleton';

export interface StatCardProps {
  label: string;
  value: string | number;
  n?: number;
  subtitle?: string;
  delta?: {
    value: number;
    label: string;
    higherIsWorse?: boolean;
  };
  loading?: boolean;
  className?: string;
}

export function StatCard({
  label,
  value,
  n,
  subtitle,
  delta,
  loading = false,
  className = '',
}: StatCardProps) {
  if (loading) {
    return (
      <Card padding="md" className={className}>
        <Skeleton className="h-4 w-28 mb-3" />
        <Skeleton className="h-8 w-24 mb-2" />
        <Skeleton className="h-3.5 w-36" />
      </Card>
    );
  }

  return (
    <Card padding="md" className={className}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-[var(--text-muted)]">{label}</p>
        {typeof n === 'number' && (
          <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
            n={n.toLocaleString()}
          </span>
        )}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-3">
        <p className="font-display text-2xl font-semibold tracking-tight tabular-nums text-[var(--text-primary)]">
          {value}
        </p>
        {delta && (
          <DeltaPill
            deltaPp={delta.value}
            contextLabel={delta.label}
            higherIsWorse={delta.higherIsWorse}
          />
        )}
      </div>
      {subtitle && (
        <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
      )}
    </Card>
  );
}
