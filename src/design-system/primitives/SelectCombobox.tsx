import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface ComboboxOption {
  value: string;
  label: string;
}

export interface SelectComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export function SelectCombobox({
  options,
  value,
  onChange,
  placeholder = 'Select option...',
  label,
  disabled = false,
  className = '',
}: SelectComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selectedOption = options.find((opt) => opt.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q)
    );
  }, [options, query]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label && (
        <span className="block mb-1 text-xs font-medium text-[var(--text-secondary)]">{label}</span>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full min-h-[38px] px-3 py-1.5 flex items-center justify-between gap-2 text-sm bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)] disabled:opacity-50 cursor-pointer"
      >
        <span className={`truncate ${selectedOption ? '' : 'text-[var(--text-muted)]'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
      </button>

      {isOpen && (
        <div className="absolute z-40 mt-1 w-full min-w-[220px] bg-[var(--bg-secondary)] border border-[var(--border-secondary)] rounded-[var(--radius-card)] overflow-hidden">
          <div className="p-2 border-b border-[var(--border-primary)]">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter options..."
              aria-label="Filter options"
              autoFocus
              className="w-full px-2.5 py-1.5 text-xs bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)] rounded-[var(--radius-input)]"
            />
          </div>
          <ul
            id={listboxId}
            role="listbox"
            className="max-h-56 overflow-y-auto py-1"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-xs text-[var(--text-muted)]">No matching options</li>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <li key={opt.value} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setIsOpen(false);
                        setQuery('');
                      }}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-[var(--bg-tertiary)] cursor-pointer ${
                        isSelected
                          ? 'text-[var(--accent-teal-text)] font-medium'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
