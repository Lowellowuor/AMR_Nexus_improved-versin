import React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { Button } from '@/src/design-system/primitives/Button';

export interface FilterBarProps {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  onReset?: () => void;
  hasActiveFilters?: boolean;
  children?: React.ReactNode;
  className?: string;
}

export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  onReset,
  hasActiveFilters = false,
  children,
  className = '',
}: FilterBarProps) {
  return (
    <div
      className={`flex flex-wrap items-center gap-3 p-3 bg-[var(--bg-secondary)] border border-[var(--border-primary)] rounded-[var(--radius-card)] ${className}`}
    >
      {onSearchChange && (
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchValue ?? ''}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
          />
        </div>
      )}

      {children}

      {onReset && hasActiveFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onReset}
          leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Clear filters
        </Button>
      )}
    </div>
  );
}
