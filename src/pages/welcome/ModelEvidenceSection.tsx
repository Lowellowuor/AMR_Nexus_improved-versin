import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download } from 'lucide-react';

type EvidenceTab = 'mdr' | 'wisca' | 'limits';

const MDR_ROWS = [
  {
    split: '5-fold CV (with country)',
    n: '13,345',
    mdrPct: '30.7%',
    auroc: '0.855 ± 0.007',
    brier: '0.1283',
    ece: '0.0231',
  },
  {
    split: '5-fold CV (portable, no country)',
    n: '13,345',
    mdrPct: '30.7%',
    auroc: '0.842 ± 0.007',
    brier: '0.1339',
    ece: '0.0243',
  },
  {
    split: 'Temporal holdout (portable)',
    n: '2,671',
    mdrPct: 'Train 28.7% / Test 38.6%',
    auroc: '0.705',
    brier: '0.2442',
    ece: '0.1881',
  },
] as const;

const WISCA_ROWS = [
  {
    drug: 'Meropenem',
    n: '7,192',
    pctS: '87.7%',
    pooled: '0.968',
    withinRange: '0.621 to 0.946',
    ece: '0.0114',
  },
  {
    drug: 'Amikacin',
    n: '5,033',
    pctS: '87.4%',
    pooled: '0.916',
    withinRange: '0.658 to 0.816',
    ece: '0.0079',
  },
  {
    drug: 'Piperacillin-Tazobactam',
    n: '2,541',
    pctS: '65.7%',
    pooled: '0.910',
    withinRange: '0.457 to 0.825',
    ece: '0.0161',
  },
  {
    drug: 'Ciprofloxacin',
    n: '11,232',
    pctS: '75.7%',
    pooled: '0.903',
    withinRange: '0.622 to 0.875',
    ece: '0.0192',
  },
  {
    drug: 'Ceftriaxone',
    n: '9,579',
    pctS: '74.4%',
    pooled: '0.875',
    withinRange: '0.559 to 0.896',
    ece: '0.0169',
  },
  {
    drug: 'Gentamicin',
    n: '11,640',
    pctS: '78.1%',
    pooled: '0.781',
    withinRange: '0.643 to 0.724',
    ece: '0.0111',
  },
] as const;

const LIMITATIONS = [
  {
    title: 'Missing bedside covariates',
    body: 'Public NCBI metadata excludes patient age, prior antibiotic exposure, ICU ward, comorbidities, and hospital-onset (>48h) status. Local recalibration must incorporate bedside variables before clinician-facing use.',
  },
  {
    title: 'African submission selection bias',
    body: 'The African subset (n = 369) carries 90.0% MDR prevalence compared with 30.7% globally. Uncalibrated probability outputs cannot be applied directly to routine Kenyan hospital prescribing.',
  },
  {
    title: 'Provisional MDR definition',
    body: 'Labels currently apply a threshold of at least 3 non-susceptible antibiotic classes and require verification against formal organism-specific Magiorakos tables prior to clinical evaluation.',
  },
  {
    title: 'Retrospective validation only',
    body: 'The platform keeps clinical_ready set to false until a 12-week prospective shadow study measures local calibration, drift, latency, and abstention against finalized AST results.',
  },
] as const;

export function ModelEvidenceSection() {
  const [tab, setTab] = useState<EvidenceTab>('mdr');

  return (
    <section
      id="evidence"
      aria-labelledby="evidence-heading"
      className="bg-[#F4ECE4] border-b border-[#E6DDD3]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-16 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
              Model card · amr-ncbi-xgb-portable-v1 · Surveillance baseline
            </p>
            <h2
              id="evidence-heading"
              className="font-editorial text-2xl sm:text-3xl font-bold text-[#241E1C] tracking-[-0.015em] [text-wrap:balance]"
            >
              Verified performance and known limitations
            </h2>
            <p className="font-editorial-body text-sm text-[#4B413A] leading-relaxed">
              Following TRIPOD+AI reporting principles, both internal cross-validation scores and
              weaker temporal holdout results are published side by side alongside documented bias.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Model evidence views"
            className="inline-flex items-center p-1 rounded-md border border-[#DFD5CA] bg-[#FAF6F2] self-start"
          >
            {(
              [
                { id: 'mdr', label: 'MDR baseline' },
                { id: 'wisca', label: 'WISCA drugs' },
                { id: 'limits', label: 'Limitations' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#241E1C] text-[#FAF6F2]'
                    : 'text-[#4B413A] hover:text-[#241E1C]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Summary metric ribbon (unboxed hairline dividers) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#DFD5CA] rounded-md bg-[#FAF6F2] divide-y lg:divide-y-0 lg:divide-x divide-[#EAE1D8]">
          <div className="p-4 sm:p-5">
            <p className="text-xs text-[#6B6159]">NCBI training cohort</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#241E1C]">
              13,345
            </p>
            <p className="mt-0.5 text-xs text-[#6B6159]">30.7% MDR · 369 Africa subset</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-[#6B6159]">Portable 5-fold CV AUROC</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#241E1C]">
              0.842
            </p>
            <p className="mt-0.5 text-xs text-[#6B6159]">± 0.007 · ECE 0.0243</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-[#6B6159]">Temporal holdout AUROC</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#241E1C]">
              0.705
            </p>
            <p className="mt-0.5 text-xs text-[#6B6159]">n = 2,671 · ECE 0.1881</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-[#6B6159]">Conformal abstention (90%)</p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#241E1C]">
              22.8%
            </p>
            <p className="mt-0.5 text-xs text-[#6B6159]">q_90 = 0.759 · 9/9 SHA-256</p>
          </div>
        </div>

        {/* Active detail panel */}
        {tab === 'mdr' && (
          <div className="overflow-x-auto rounded-md border border-[#DFD5CA] bg-[#FAF6F2]">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#EFE7DE] border-b border-[#DFD5CA] text-xs text-[#4B413A]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Validation split</th>
                  <th className="py-3 px-4 font-semibold text-right">Isolates (n)</th>
                  <th className="py-3 px-4 font-semibold text-right">MDR prevalence</th>
                  <th className="py-3 px-4 font-semibold text-right">AUROC</th>
                  <th className="py-3 px-4 font-semibold text-right">Brier</th>
                  <th className="py-3 px-4 font-semibold text-right">ECE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1D8] text-[#3F3630]">
                {MDR_ROWS.map((row) => (
                  <tr key={row.split} className="hover:bg-[#F4ECE4]/70">
                    <td className="py-3 px-4 font-medium text-[#241E1C]">{row.split}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.n}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.mdrPct}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#241E1C]">
                      {row.auroc}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.brier}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.ece}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'wisca' && (
          <div className="overflow-x-auto rounded-md border border-[#DFD5CA] bg-[#FAF6F2]">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#EFE7DE] border-b border-[#DFD5CA] text-xs text-[#4B413A]">
                <tr>
                  <th className="py-3 px-4 font-semibold">Antibiotic</th>
                  <th className="py-3 px-4 font-semibold text-right">Isolates (n)</th>
                  <th className="py-3 px-4 font-semibold text-right">% Susceptible</th>
                  <th className="py-3 px-4 font-semibold text-right">Pooled AUROC</th>
                  <th className="py-3 px-4 font-semibold text-right">Within-species range</th>
                  <th className="py-3 px-4 font-semibold text-right">ECE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE1D8] text-[#3F3630]">
                {WISCA_ROWS.map((row) => (
                  <tr key={row.drug} className="hover:bg-[#F4ECE4]/70">
                    <td className="py-3 px-4 font-medium text-[#241E1C]">{row.drug}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.n}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.pctS}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#241E1C]">
                      {row.pooled}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6B6159]">
                      {row.withinRange}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.ece}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'limits' && (
          <div className="grid grid-cols-1 md:grid-cols-2 border border-[#DFD5CA] rounded-md bg-[#FAF6F2] divide-y md:divide-y-0 md:divide-x divide-[#EAE1D8]">
            {LIMITATIONS.map((item, idx) => (
              <div
                key={item.title}
                className={`p-5 space-y-1.5 ${idx >= 2 ? 'md:border-t md:border-[#EAE1D8]' : ''}`}
              >
                <h3 className="font-editorial text-sm font-bold text-[#241E1C]">{item.title}</h3>
                <p className="font-editorial-body text-sm text-[#4B413A] leading-relaxed">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-xs text-[#6B6159]">
          <p>
            Source: Google BigQuery ncbi-pathogen-detect.pdbrowser.isolates · Trained 2026-12-27 ·
            Post-AST fields excluded.
          </p>
          <div className="flex flex-wrap items-center gap-5 text-sm">
            <a
              href="/downloads/AMR_Nexus_Executive_ML_Backend_Brief.pdf"
              download
              className="inline-flex items-center gap-1.5 font-semibold text-[#4E693F] hover:text-[#CF572E] hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Executive Brief (PDF)</span>
            </a>
            <Link
              to="/welcome/safety"
              className="inline-flex items-center gap-1.5 font-medium text-[#4B413A] hover:text-[#CF572E] hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Safety and governance</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
