import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useTheme } from '@/src/design-system/ThemeProvider';
import { Button } from '@/src/design-system/primitives/Button';
import { Skeleton } from '@/src/design-system/primitives/Skeleton';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  widthClass?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  pageSize?: number;
  emptySlot?: React.ReactNode;
  caption?: string;
  enableDensityToggle?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  loading = false,
  pageSize = 15,
  emptySlot,
  caption,
  enableDensityToggle = false,
}: DataTableProps<T>) {
  const { density, toggleDensity } = useTheme();
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const column = columns.find((col) => col.key === sortKey);
    if (!column || !column.sortValue) return rows;
    const getter = column.sortValue;
    return [...rows].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (av === bv) return 0;
      const cmp = av < bv ? -1 : 1;
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const handleSort = (column: DataTableColumn<T>) => {
    if (!column.sortable || !column.sortValue) return;
    if (sortKey === column.key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(column.key);
      setSortDir('asc');
    }
    setPage(1);
  };

  const cellPadding = density === 'compact' ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-sm';

  if (loading) {
    return (
      <div className="bg-[var(--bg-secondary)] border border-[var(--border-primary)] rounded-[var(--radius-card)] p-4 space-y-2.5">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (rows.length === 0 && emptySlot) {
    return <>{emptySlot}</>;
  }

  return (
    <div className="bg-[var(--bg-secondary)] border border-[var(--border-primary)] rounded-[var(--radius-card)] overflow-hidden">
      {enableDensityToggle && (
        <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--border-primary)] bg-[var(--bg-primary)]">
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            Showing {visibleRows.length.toLocaleString()} of {rows.length.toLocaleString()} records
          </span>
          <Button variant="ghost" size="sm" onClick={toggleDensity}>
            Density: {density === 'compact' ? 'Compact' : 'Comfortable'}
          </Button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-[var(--border-primary)] bg-[var(--bg-tertiary)]">
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                const alignClass = col.align === 'right' ? 'text-right justify-end' : 'text-left';
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={`${cellPadding} font-medium text-xs text-[var(--text-muted)] whitespace-nowrap ${col.widthClass ?? ''}`}
                  >
                    {col.sortable && col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col)}
                        className={`inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] cursor-pointer ${alignClass}`}
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      <span className={col.align === 'right' ? 'block text-right' : ''}>
                        {col.header}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-primary)]">
            {visibleRows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
                className={
                  onRowClick
                    ? 'hover:bg-[var(--bg-tertiary)] cursor-pointer transition-colors duration-100'
                    : 'hover:bg-[var(--bg-tertiary)]/50 transition-colors duration-100'
                }
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`${cellPadding} text-[var(--text-primary)] ${
                      col.align === 'right' ? 'text-right tabular-nums' : ''
                    }`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-t border-[var(--border-primary)] bg-[var(--bg-primary)]">
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            Page {safePage} of {totalPages} (n={rows.length.toLocaleString()})
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              leftIcon={<ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              rightIcon={<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
