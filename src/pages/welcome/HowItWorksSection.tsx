import React, { useEffect, useState } from 'react';
import {
  BrainCircuit,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FlaskConical,
  Globe2,
  Pill,
  Scale,
  UploadCloud,
} from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

interface HowItWorksSectionProps {
  externalSpecId?: string;
}

const STEP_TONES = [
  'bg-[#F4ECE4]',
  'bg-[#ECE8FC]',
  'bg-[#E5F0EA]',
  'bg-[#F7ECE2]',
];

const STEP_ICONS = [UploadCloud, BrainCircuit, ClipboardCheck, FileCheck2];

const STANDARD_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  ast: FlaskConical,
  'm39-aware': Pill,
  'bppl-glass': Globe2,
  'tripod-ai': BrainCircuit,
  'kenya-law': Scale,
};

export function HowItWorksSection({ externalSpecId }: HowItWorksSectionProps) {
  const specs = WELCOME_CONTENT.howItWorks.standardsSpecs;
  const [activeSpecId, setActiveSpecId] = useState<string>(specs[0].id);

  useEffect(() => {
    if (externalSpecId && specs.some((s) => s.id === externalSpecId)) {
      setActiveSpecId(externalSpecId);
    }
  }, [externalSpecId, specs]);

  const activeSpec = specs.find((s) => s.id === activeSpecId) ?? specs[0];
  const ActiveSpecIcon = STANDARD_ICONS[activeSpec.id] ?? FlaskConical;

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="border-t border-[#EAE1D8] bg-[#FAF6F2]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-18 space-y-10">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
            Specimen pipeline
          </p>
          <h2
            id="how-it-works-heading"
            className="mt-2 font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] text-[#241E1C] [text-wrap:balance]"
          >
            {WELCOME_CONTENT.howItWorks.heading}
          </h2>
          <p className="mt-2.5 font-editorial-body text-sm sm:text-base text-[#4B413A] leading-relaxed">
            {WELCOME_CONTENT.howItWorks.subheading}
          </p>
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {WELCOME_CONTENT.howItWorks.steps.map((step, idx) => {
            const StepIcon = STEP_ICONS[idx % STEP_ICONS.length];
            return (
              <li
                key={step.stepNumber}
                className={`p-6 rounded-[24px] ${STEP_TONES[idx % STEP_TONES.length]} flex flex-col gap-3`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="h-9 w-9 rounded-full bg-white text-[#4E693F] flex items-center justify-center shrink-0">
                    <StepIcon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="flex items-baseline gap-1.5 text-xs">
                    <span className="font-mono tabular-nums font-bold text-[#CF572E]">
                      {step.stepNumber}.
                    </span>
                    <span className="text-[#5F554E]">{step.meta}</span>
                  </div>
                </div>
                <h3 className="font-editorial text-lg font-bold text-[#241E1C]">
                  {step.title}
                </h3>
                <p className="font-editorial-body text-sm text-[#433B36] leading-relaxed">
                  {step.description}
                </p>
              </li>
            );
          })}
        </ol>

        <div className="p-7 sm:p-9 rounded-[28px] bg-white border border-[#E6DDD3] space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#EAE1D8] pb-5">
            <div>
              <h3 className="font-editorial text-xl font-bold text-[#241E1C]">
                {WELCOME_CONTENT.howItWorks.standardsTabsHeading}
              </h3>
              <p className="mt-1 font-editorial-body text-xs sm:text-sm text-[#6B6159]">
                Select a clinical, analytical, or statutory standard to inspect enforced rules.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Clinical and regulatory standards"
              className="flex flex-wrap items-center gap-1.5"
            >
              {specs.map((spec) => {
                const isSelected = spec.id === activeSpec.id;
                const SpecIcon = STANDARD_ICONS[spec.id] ?? FlaskConical;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    role="tab"
                    id={`std-tab-${spec.id}`}
                    aria-selected={isSelected}
                    aria-controls={`std-panel-${spec.id}`}
                    onClick={() => setActiveSpecId(spec.id)}
                    className={`min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#4E693F] text-white'
                        : 'bg-[#F4ECE4] text-[#3F3630] hover:bg-[#ECE8FC]'
                    }`}
                  >
                    <SpecIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{spec.tabLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="tabpanel"
            id={`std-panel-${activeSpec.id}`}
            aria-labelledby={`std-tab-${activeSpec.id}`}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
            <div className="lg:col-span-5 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-full bg-[#F4ECE4] text-[#4E693F] flex items-center justify-center shrink-0">
                  <ActiveSpecIcon className="h-4 w-4" aria-hidden="true" />
                </div>
                <p className="font-mono text-xs font-semibold text-[#4E693F]">
                  {activeSpec.edition}
                </p>
              </div>
              <h4 className="font-editorial text-xl font-bold text-[#241E1C]">
                {activeSpec.title}
              </h4>
              <p className="font-editorial-body text-sm text-[#433B36] leading-relaxed">
                {activeSpec.summary}
              </p>
            </div>

            <ul className="lg:col-span-7 space-y-3 border-t lg:border-t-0 lg:border-l border-[#EAE1D8] pt-4 lg:pt-0 lg:pl-6">
              {activeSpec.criteria.map((criterion) => (
                <li
                  key={criterion}
                  className="flex items-start gap-2.5 font-editorial-body text-sm text-[#3F3630] leading-relaxed"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 text-[#4E693F] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{criterion}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
