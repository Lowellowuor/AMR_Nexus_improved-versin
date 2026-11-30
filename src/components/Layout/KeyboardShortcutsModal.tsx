import React from 'react';
import { Modal } from '@/src/design-system/primitives';

interface ShortcutRow {
  keys: string[];
  description: string;
}

const SHORTCUTS: ShortcutRow[] = [
  { keys: ['/'], description: 'Focus global navigation search' },
  { keys: ['g', 'd'], description: 'Go to Dashboard' },
  { keys: ['g', 'p'], description: 'Go to Predict MDR' },
  { keys: ['g', 'h'], description: 'Go to Prediction History' },
  { keys: ['g', 'a'], description: 'Go to Alerts' },
  { keys: ['g', 'c'], description: 'Go to Cases' },
  { keys: ['g', 'l'], description: 'Go to Lab Queue' },
  { keys: ['g', 'n'], description: 'Go to Analytics' },
  { keys: ['r'], description: 'Refresh active data' },
  { keys: ['e'], description: 'Trigger export on supported views' },
  { keys: ['c'], description: 'Copy current page link' },
  { keys: ['?'], description: 'Open or close this keyboard shortcuts guide' },
  { keys: ['Esc'], description: 'Close open dialog, drawer, or search results' },
];

export interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function KeyboardShortcutsModal({ isOpen, onClose }: KeyboardShortcutsModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Keyboard shortcuts"
      description="Quick navigation and workflow actions across AMR Nexus."
      size="md"
    >
      <ul className="divide-y divide-[var(--border-primary)]">
        {SHORTCUTS.map((item) => (
          <li key={item.description} className="py-2.5 flex items-center justify-between gap-4">
            <span className="text-sm text-[var(--text-secondary)]">{item.description}</span>
            <span className="inline-flex items-center gap-1 shrink-0">
              {item.keys.map((key, idx) => (
                <React.Fragment key={`${key}-${idx}`}>
                  {idx > 0 && (
                    <span className="text-xs text-[var(--text-muted)]" aria-hidden="true">
                      then
                    </span>
                  )}
                  <kbd className="px-2 py-0.5 text-xs font-mono rounded border border-[var(--border-secondary)] bg-[var(--bg-tertiary)] text-[var(--text-primary)]">
                    {key}
                  </kbd>
                </React.Fragment>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
