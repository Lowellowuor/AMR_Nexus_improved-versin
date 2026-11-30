import React, { useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { Button } from '@/src/design-system/primitives/Button';

export interface CopyLinkButtonProps {
  url?: string;
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function CopyLinkButton({
  url,
  label = 'Copy link',
  size = 'sm',
  className = '',
}: CopyLinkButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const target = url ?? window.location.href;
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <Button
      variant="secondary"
      size={size}
      onClick={handleCopy}
      className={className}
      leftIcon={
        copied ? (
          <Check className="h-3.5 w-3.5 text-[var(--status-success-text)]" aria-hidden="true" />
        ) : (
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        )
      }
    >
      {copied ? 'Link copied' : label}
    </Button>
  );
}
