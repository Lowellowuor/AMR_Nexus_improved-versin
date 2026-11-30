import React from 'react';

export interface DateRangeValue {
  startDate: string;
  endDate: string;
}

export interface DateRangePickerProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  startLabel?: string;
  endLabel?: string;
  className?: string;
}

export function DateRangePicker({
  value,
  onChange,
  startLabel = 'From date',
  endLabel = 'To date',
  className = '',
}: DateRangePickerProps) {
  return (
    <div className={`inline-flex flex-wrap items-center gap-2 ${className}`}>
      <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
        <span>{startLabel}</span>
        <input
          type="date"
          value={value.startDate}
          max={value.endDate || undefined}
          onChange={(e) => onChange({ ...value, startDate: e.target.value })}
          className="min-h-[38px] px-2.5 py-1 text-xs font-mono bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        />
      </label>
      <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
        <span>{endLabel}</span>
        <input
          type="date"
          value={value.endDate}
          min={value.startDate || undefined}
          onChange={(e) => onChange({ ...value, endDate: e.target.value })}
          className="min-h-[38px] px-2.5 py-1 text-xs font-mono bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
        />
      </label>
    </div>
  );
}
