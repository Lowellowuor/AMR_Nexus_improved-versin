import React, { useEffect, useState } from 'react';
import { AlertCircle, BookOpen, Globe2, SlidersHorizontal } from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

const SUMMARY_ICONS = [AlertCircle, Globe2, SlidersHorizontal];

interface AboutAmrSectionProps {
  externalTermId?: string;
}

export function AboutAmrSection({ externalTermId }: AboutAmrSectionProps) {
  const glossary = WELCOME_CONTENT.aboutAmr.glossary;
  const [activeTermId, setActiveTermId] = useState<string>(glossary[0].id);

  useEffect(() => {
    if (externalTermId && glossary.some((g) => g.id === externalTermId)) {
      setActiveTermId(externalTermId);
    }
  }, [externalTermId, glossary]);

  const activeTerm = glossary.find((item) => item.id === activeTermId) ?? glossary[0];

  return (
    <section
      id="about-amr"
      aria-labelledby="about-amr-heading"
      className="bg-[#FAF6F2] pb-14 lg:pb-18"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: Plain-language AMR & Kenya mandate lead */}
          <div className="lg:col-span-7 p-7 sm:p-9 rounded-[28px] bg-[#F4ECE4] flex flex-col justify-between gap-6">
            <div className="space-y-3.5">
              <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#6B5440]">
                Public health context · WHO GLASS &amp; One Health
              </p>
              <h2
                id="about-amr-heading"
                className="font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] text-[#241E1C] [text-wrap:balance]"
              >
                {WELCOME_CONTENT.aboutAmr.heading}
              </h2>
              <p className="font-editorial-body text-sm sm:text-[0.98rem] text-[#3F3630] leading-relaxed max-w-[65ch]">
                {WELCOME_CONTENT.aboutAmr.lead}
              </p>
              <p className="font-editorial-body text-sm text-[#4F443C] leading-relaxed max-w-[65ch]">
                {WELCOME_CONTENT.aboutAmr.mandate}
              </p>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-[#E0D6CA]">
              {WELCOME_CONTENT.aboutAmr.pillarsSummary.map((item, idx) => {
                const SummaryIcon = SUMMARY_ICONS[idx % SUMMARY_ICONS.length];
                return (
                  <div key={item.label} className="space-y-1">
                    <dt className="flex items-center gap-1.5 text-xs text-[#6B6159]">
                      <SummaryIcon className="h-3.5 w-3.5 text-[#CF572E] shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </dt>
                    <dd className="text-xs sm:text-sm font-semibold text-[#241E1C] leading-snug">
                      {item.value}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>

          {/* Right: Interactive plain-language micro-glossary */}
          <div className="lg:col-span-5 p-7 sm:p-9 rounded-[28px] bg-[#ECE8FC] flex flex-col justify-between gap-5">
            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4C456E]">
                <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Quick glossary</span>
              </p>
              <h3 className="font-editorial text-xl font-bold text-[#241E1C] leading-snug">
                {WELCOME_CONTENT.aboutAmr.glossaryHeading}
              </h3>
              <p className="font-editorial-body text-xs sm:text-sm text-[#4A4463]">
                {WELCOME_CONTENT.aboutAmr.glossarySubheading}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="AMR glossary terms"
              className="flex flex-wrap gap-2"
            >
              {glossary.map((entry) => {
                const selected = entry.id === activeTerm.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    id={`glossary-tab-${entry.id}`}
                    aria-selected={selected}
                    aria-controls={`glossary-panel-${entry.id}`}
                    onClick={() => setActiveTermId(entry.id)}
                    className={`min-h-[36px] px-3.5 py-1.5 text-xs font-mono font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#241E1C] text-[#FAF6F2]'
                        : 'bg-white/75 text-[#3F3A4D] hover:bg-white'
                    }`}
                  >
                    {entry.term}
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              id={`glossary-panel-${activeTerm.id}`}
              aria-labelledby={`glossary-tab-${activeTerm.id}`}
              className="pt-4 border-t border-[#D6CEF2] space-y-1.5 min-h-[116px]"
            >
              <p className="font-mono text-xs font-semibold text-[#4E693F]">
                {activeTerm.term}
              </p>
              <p className="font-editorial text-sm font-bold text-[#241E1C]">
                {activeTerm.fullForm}
              </p>
              <p className="font-editorial-body text-xs sm:text-sm text-[#3F3A4D] leading-relaxed">
                {activeTerm.definition}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
