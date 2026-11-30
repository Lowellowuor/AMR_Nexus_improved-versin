import React from 'react';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  variant?: 'ghost' | 'secondary';
  size?: 'sm' | 'md';
}

export function IconButton({
  variant = 'ghost',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}: IconButtonProps) {
  const sizeClass = size === 'sm' ? 'h-9 w-9' : 'h-10 w-10';
  const variantClass =
    variant === 'secondary'
      ? 'bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]'
      : 'bg-transparent border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]';

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center shrink-0 rounded-[var(--radius-btn)] transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${sizeClass} ${variantClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
