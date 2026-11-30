import React from 'react';
import { Card, DisclaimerBanner } from '@/src/design-system/primitives';

export function ModellingPage() {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <p className="text-xs font-medium text-[var(--accent-teal-text)]">Transparency & Methodology</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          Modelling Approach & Limitations
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Plain-language overview of how AMR Nexus estimates multidrug resistance risk.
        </p>
      </div>

      <DisclaimerBanner />

      <Card padding="lg" className="space-y-4 text-sm text-[var(--text-secondary)] leading-relaxed">
        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          1. How predictions are computed
        </h2>
        <p>
          When an isolate is submitted with its mandatory S/I/R susceptibility phenotype, specimen
          source, clinical or sector context, and resistance flags (ESBL, carbapenemase), the
          gradient-boosted classifier outputs a calibrated MDR probability between 0.00 and 1.00
          along with per-feature SHAP contributions.
        </p>

        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          2. Borderline uncertainty & fallback transparency
        </h2>
        <p>
          Probabilities between 0.35 and 0.65 are explicitly flagged as <strong>Borderline</strong>,
          advising clinicians to await full phenotypic culture confirmation. If the ML inference
          service is temporarily unavailable, a deterministic rule-based fallback activates and is
          visibly labelled as a <strong>Rule-based estimate (fallback)</strong>.
        </p>

        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
          3. Known operational limits
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>Predictions reflect historical Kenyan surveillance patterns and cannot replace laboratory AST panels.</li>
          <li>Missing clinical covariates (recorded explicitly as <code className="font-mono">unknown</code>) widen uncertainty.</li>
          <li>Novel resistance mechanisms not yet represented in confirmed training cohorts trigger elevated anomaly scores.</li>
        </ul>
      </Card>
    </div>
  );
}
