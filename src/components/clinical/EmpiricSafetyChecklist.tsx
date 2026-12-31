import React, { useEffect, useState } from 'react';
import { ClipboardCheck, RotateCcw } from 'lucide-react';
import { Badge, Card } from '@/src/design-system/primitives';

export interface EmpiricSafetyChecklistProps {
  storageKey: string;
  contextLabel?: string;
}

interface ChecklistItem {
  key: 'indication_site' | 'renal_weight_dose' | 'allergy_screen' | 'cultures_and_review';
  label: string;
  detail: string;
}

const SAFETY_ITEMS: ChecklistItem[] = [
  {
    key: 'indication_site',
    label: 'Documented indication & infection site',
    detail: 'Confirm syndrome matches Kenya STG / WHO AWaRe guidance before choosing an agent.',
  },
  {
    key: 'renal_weight_dose',
    label: 'Renal function & weight-based dosing verified',
    detail: 'Check eGFR/CrCl, hepatic function, pregnancy status, and pediatric/adult weight dosing.',
  },
  {
    key: 'allergy_screen',
    label: 'Drug allergies & cross-reactivity screened',
    detail: 'Verify beta-lactam, fluoroquinolone, aminoglycoside, and sulfonamide allergy history.',
  },
  {
    key: 'cultures_and_review',
    label: 'Cultures drawn & 48–72h review scheduled',
    detail: 'Obtain paired cultures prior to first dose and book an antibiotic time-out on AST return.',
  },
];

type ChecklistState = Record<ChecklistItem['key'], boolean>;

const EMPTY_STATE: ChecklistState = {
  indication_site: false,
  renal_weight_dose: false,
  allergy_screen: false,
  cultures_and_review: false,
};

function readInitialState(key: string): ChecklistState {
  try {
    const raw = window.localStorage.getItem(`amr_empiric_safety:${key}`);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<ChecklistState>;
    return {
      indication_site: Boolean(parsed.indication_site),
      renal_weight_dose: Boolean(parsed.renal_weight_dose),
      allergy_screen: Boolean(parsed.allergy_screen),
      cultures_and_review: Boolean(parsed.cultures_and_review),
    };
  } catch {
    return EMPTY_STATE;
  }
}

export function EmpiricSafetyChecklist({ storageKey, contextLabel }: EmpiricSafetyChecklistProps) {
  const [checks, setChecks] = useState<ChecklistState>(() => readInitialState(storageKey));

  useEffect(() => {
    setChecks(readInitialState(storageKey));
  }, [storageKey]);

  const persist = (next: ChecklistState) => {
    setChecks(next);
    try {
      window.localStorage.setItem(`amr_empiric_safety:${storageKey}`, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts.
    }
  };

  const completed = SAFETY_ITEMS.filter((item) => checks[item.key]).length;
  const allComplete = completed === SAFETY_ITEMS.length;

  return (
    <Card padding="md" className="space-y-3 border-[var(--border-primary)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-[var(--accent-teal-text)]" aria-hidden="true" />
          <div>
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Pre-Empiric Safety Checklist
            </h3>
            {contextLabel && (
              <p className="text-[11px] text-[var(--text-muted)]">{contextLabel}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            tone={allComplete ? 'success' : 'warning'}
            label={`${completed}/${SAFETY_ITEMS.length} verified`}
          />
          {completed > 0 && (
            <button
              type="button"
              onClick={() => persist(EMPTY_STATE)}
              aria-label="Reset safety checklist"
              className="inline-flex items-center gap-1 rounded-[var(--radius-btn)] border border-[var(--border-primary)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        {SAFETY_ITEMS.map((item) => {
          const checked = checks[item.key];
          return (
            <label
              key={item.key}
              className="flex items-start gap-2.5 rounded-[var(--radius-btn)] border border-[var(--border-primary)] bg-[var(--bg-primary)] p-2.5 text-xs cursor-pointer hover:border-[var(--accent-teal-border)]"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => persist({ ...checks, [item.key]: !checked })}
                className="mt-0.5 accent-[var(--accent-teal)]"
              />
              <div className="min-w-0">
                <p
                  className={`font-medium ${
                    checked ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">{item.detail}</p>
              </div>
            </label>
          );
        })}
      </div>

      <p className="text-[11px] text-[var(--text-muted)]">
        Decision support only — AMR Nexus does not prescribe or calculate doses. Confirm final regimen with Kenya STG and your clinical pharmacist.
      </p>
    </Card>
  );
}
