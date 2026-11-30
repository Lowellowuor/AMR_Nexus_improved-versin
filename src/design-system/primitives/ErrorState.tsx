import React, { useState } from 'react';
import { AlertCircle, Check, Copy, RefreshCw } from 'lucide-react';
import { Card } from '@/src/design-system/primitives/Card';
import { Button } from '@/src/design-system/primitives/Button';

export interface ErrorStateProps {
  title?: string;
  message: string;
  requestId?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  requestId,
  onRetry,
  className = '',
}: ErrorStateProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyRequestId = async () => {
    if (!requestId) return;
    try {
      await navigator.clipboard.writeText(requestId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <Card
      padding="lg"
      role="alert"
      className={`flex flex-col items-start gap-3 border-[var(--status-critical-border)] ${className}`}
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          className="h-5 w-5 text-[var(--status-critical-text)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div>
          <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
            {title}
          </h3>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{message}</p>
          {requestId && (
            <div className="mt-2 inline-flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>Request ID:</span>
              <code className="font-mono bg-[var(--bg-tertiary)] px-1.5 py-0.5 rounded border border-[var(--border-primary)]">
                {requestId}
              </code>
              <button
                type="button"
                onClick={handleCopyRequestId}
                className="inline-flex items-center gap-1 text-[var(--accent-teal-text)] hover:underline cursor-pointer"
                aria-label="Copy request ID"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {onRetry && (
        <div className="pl-8">
          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Try again
          </Button>
        </div>
      )}
    </Card>
  );
}
