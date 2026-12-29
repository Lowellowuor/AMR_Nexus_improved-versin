import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const WORKFLOW_STEPS = [
  {
    index: '01',
    title: 'Data intake and validation',
    summary:
      'Accepts WHONET exports and HL7 FHIR DiagnosticReport payloads with strict county and subject identity checks, plus a live Kenya DPA 2019 PII detector on free-text notes.',
    detail: 'WHONET · HL7 FHIR · HMAC-SHA256 pseudonymization',
  },
  {
    index: '02',
    title: 'Deterministic rules and antibiograms',
    summary:
      'Runs CLSI M100 and EUCAST intrinsic resistance checks before any statistical scoring, builds M39 cumulative antibiograms, and flags reagent stockout blind spots.',
    detail: 'CLSI M100 · EUCAST · M39 · AWaRe tracking',
  },
  {
    index: '03',
    title: 'Model transparency and uncertainty',
    summary:
      'Loads the NCBI surveillance shadow baseline through a zero-pickle JSON encoder and SHA-256 checksum gate, wrapping predictions in 90% split-conformal abstention.',
    detail: '9/9 verified artifacts · Zero pickle · Shadow only',
  },
  {
    index: '04',
    title: 'Clinical security and offline entry',
    summary:
      'Protects facility data with TOTP MFA and single-use recovery codes, 2-hour break-glass access with 24-hour admin review, append-only audit logs, and encrypted offline queuing.',
    detail: 'TOTP MFA · Break-glass · AES-GCM IndexedDB',
  },
] as const;

export function WorkflowStripSection() {
  return (
    <section
      id="workflow"
      aria-labelledby="workflow-heading"
      className="bg-[#FAF6F2] border-b border-[#EAE1D8]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-8 border-b border-[#EAE1D8]">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
              System architecture
            </p>
            <h2
              id="workflow-heading"
              className="font-editorial text-2xl sm:text-3xl font-bold text-[#241E1C] tracking-[-0.015em] [text-wrap:balance]"
            >
              What the platform does end to end
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-sm">
            <Link
              to="/welcome/capabilities"
              className="inline-flex items-center gap-1.5 font-semibold text-[#4E693F] hover:text-[#CF572E] hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Full capabilities</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/welcome/one-health"
              className="inline-flex items-center gap-1.5 font-medium text-[#4B413A] hover:text-[#CF572E] hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              <span>One Health scope</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#EAE1D8]">
          {WORKFLOW_STEPS.map((step) => (
            <div
              key={step.index}
              className="py-6 md:py-8 md:px-6 first:md:pl-0 last:md:pr-0 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <span className="font-mono text-xs tabular-nums text-[#CF572E] font-semibold">
                  {step.index}
                </span>
                <h3 className="font-editorial text-base font-bold text-[#241E1C] leading-snug">
                  {step.title}
                </h3>
                <p className="font-editorial-body text-sm text-[#4B413A] leading-relaxed">
                  {step.summary}
                </p>
              </div>
              <p className="text-xs text-[#6B6159] pt-3 border-t border-[#EAE1D8]">{step.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
