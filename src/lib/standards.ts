import type { StandardsRegistry } from '@/src/types/amr';

export const STANDARDS_IN_FORCE: StandardsRegistry = {
  clsi_m100: 'CLSI M100 36th Ed. (2026)',
  eucast: 'EUCAST v16.1 (2026)',
  clsi_m39: 'CLSI M39 5th Ed. (2022)',
  who_aware: 'WHO AWaRe 2025 (UNGA 2030 >= 70% Access target)',
  who_bppl: 'WHO Bacterial Priority Pathogens List 2024',
  who_glass: 'WHO GLASS 2025',
  who_tricycle: 'WHO ESBL E. coli Tricycle Protocol',
  ai_reporting: 'TRIPOD+AI (BMJ 2024) & PROBAST+AI',
  legal_framework: 'Kenya Digital Health Act 2023 (2025 Regs) & Kenya DPA 2019',
  aware_access_target_pct: 70.0,
};

/**
 * Lightweight client-side PII detector for clinical/case notes to warn authors
 * before submitting potential phone numbers, national IDs, emails, or patient names.
 */
export function detectPotentialPii(text: string): string[] {
  const warnings: string[] = [];
  if (!text || !text.trim()) return warnings;
  if (/(?:\+?254|0)(?:7\d{8}|1\d{8})\b/.test(text)) {
    warnings.push('Kenyan phone number detected (+254 / 07xx)');
  }
  if (/\b\d{7,9}\b/.test(text) && !/\b202\d\b/.test(text)) {
    warnings.push('7–9 digit numeric identifier (possible National ID / IP number)');
  }
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text)) {
    warnings.push('Email address detected');
  }
  if (/\b(?:Mr|Mrs|Ms|Dr|Patient)\.\s+[A-Z][a-z]{2,}/.test(text)) {
    warnings.push('Named individual title detected');
  }
  return warnings;
}
