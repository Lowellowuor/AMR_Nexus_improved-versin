import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  ShieldAlert,
} from 'lucide-react';

export type BadgeTone = 'critical' | 'warning' | 'success' | 'info' | 'neutral';

export type BadgePreset =
  | 'severity'
  | 'sla'
  | 'validation'
  | 'hotspot'
  | 'aware'
  | 'custom';

export interface BadgeProps {
  tone?: BadgeTone;
  preset?: BadgePreset;
  label: string;
  icon?: React.ReactNode;
  className?: string;
  title?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  critical:
    'bg-[var(--status-critical-bg)] text-[var(--status-critical-text)] border-[var(--status-critical-border)]',
  warning:
    'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
  success:
    'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
  info: 'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]',
  neutral:
    'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-secondary)]',
};

function defaultIconForTone(tone: BadgeTone): React.ReactNode {
  switch (tone) {
    case 'critical':
      return <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'success':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'info':
      return <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    case 'neutral':
    default:
      return <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
}

export function resolveSemanticTone(preset: BadgePreset, value: string): BadgeTone {
  const normalized = value.trim().toLowerCase();
  if (preset === 'severity') {
    if (normalized === 'critical') return 'critical';
    if (normalized === 'high') return 'warning';
    if (normalized === 'medium') return 'info';
    return 'neutral';
  }
  if (preset === 'sla') {
    if (normalized === 'breached' || normalized === 'missed') return 'critical';
    if (normalized === 'at_risk') return 'warning';
    if (normalized === 'met' || normalized === 'on_track') return 'success';
    return 'neutral';
  }
  if (preset === 'validation') {
    if (normalized === 'confirmed' || normalized === 'validated') return 'success';
    if (normalized === 'discrepancy' || normalized === 'rejected') return 'critical';
    if (normalized === 'pending') return 'warning';
    return 'neutral';
  }
  if (preset === 'hotspot') {
    if (normalized === 'persistent') return 'critical';
    if (normalized === 'emerging') return 'warning';
    if (normalized === 'episodic') return 'info';
    return 'neutral';
  }
  if (preset === 'aware') {
    if (normalized === 'reserve') return 'critical';
    if (normalized === 'watch') return 'warning';
    if (normalized === 'access') return 'success';
    return 'neutral';
  }
  return 'neutral';
}

export function Badge({
  tone,
  preset = 'custom',
  label,
  icon,
  className = '',
  title,
}: BadgeProps) {
  const resolvedTone = tone ?? resolveSemanticTone(preset, label);
  const renderedIcon =
    icon ??
    (preset === 'aware' && resolvedTone === 'critical' ? (
      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    ) : (
      defaultIconForTone(resolvedTone)
    ));

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${TONE_CLASSES[resolvedTone]} ${className}`}
    >
      {renderedIcon}
      <span>{label}</span>
    </span>
  );
}
