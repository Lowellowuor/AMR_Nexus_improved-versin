import React from 'react';

export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = 'h-4 w-full' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-[var(--bg-tertiary)] ${className}`}
    />
  );
}

export interface LoadingSkeletonProps {
  variant?: 'kpi' | 'card' | 'table';
  count?: number;
  className?: string;
}

export function LoadingSkeleton({
  variant = 'card',
  count = 3,
  className = '',
}: LoadingSkeletonProps) {
  const items = Array.from({ length: count }, (_, idx) => idx);

  if (variant === 'kpi') {
    return (
      <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 ${className}`}>
        {items.map((idx) => (
          <Skeleton key={idx} className="h-28 w-full" />
        ))}
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div className={`space-y-3 ${className}`}>
        <Skeleton className="h-10 w-full" />
        {items.map((idx) => (
          <Skeleton key={idx} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${className}`}>
      {items.map((idx) => (
        <Skeleton key={idx} className="h-40 w-full" />
      ))}
    </div>
  );
}
