import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BrainCircuit, ShieldCheck } from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

const CARD_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'clinical-ai': BrainCircuit,
  'legal-privacy': ShieldCheck,
};

const CARD_TONES: Record<string, string> = {
  'clinical-ai': 'bg-[#F4ECE4]',
  'legal-privacy': 'bg-[#E5F0EA]',
};

export function SafetyPrivacySection() {
  return (
    <section
      id="safety-privacy"
      aria-labelledby="safety-privacy-heading"
      className="border-t border-[#EAE1D8] bg-[#FAF6F2]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-18 space-y-6">
        <div className="max-w-3xl">
          <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
            Safety &amp; statutory compliance
          </p>
          <h2
            id="safety-privacy-heading"
            className="mt-2 font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] text-[#241E1C] [text-wrap:balance]"
          >
            {WELCOME_CONTENT.safetyAndPrivacy.heading}
          </h2>
          <p className="mt-2.5 font-editorial-body text-sm sm:text-base text-[#4B413A] leading-relaxed">
            {WELCOME_CONTENT.safetyAndPrivacy.subheading}
          </p>
        </div>

        <div
          role="note"
          data-clinical-disclaimer="true"
          className="flex items-start gap-3 p-6 rounded-[24px] bg-[#FCEBD6] text-[#6B3A14]"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-[#CF572E]" aria-hidden="true" />
          <p className="font-editorial-body text-sm font-medium leading-relaxed">
            {WELCOME_CONTENT.safetyAndPrivacy.clinicalDisclaimer}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {WELCOME_CONTENT.safetyAndPrivacy.governanceCards.map((card) => {
            const CardIcon = CARD_ICONS[card.id] ?? ShieldCheck;
            const tone = CARD_TONES[card.id] ?? 'bg-[#F4ECE4]';
            return (
              <div
                key={card.id}
                className={`p-7 rounded-[28px] ${tone} space-y-4`}
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-white text-[#241E1C] flex items-center justify-center shrink-0">
                    <CardIcon className="h-4.5 w-4.5" aria-hidden="true" />
                  </div>
                  <h3 className="font-editorial text-lg font-bold text-[#241E1C] leading-snug">
                    {card.title}
                  </h3>
                </div>
                <ul className="space-y-3 font-editorial-body text-sm text-[#3F3630] leading-relaxed">
                  {card.points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-2 w-2 rounded-full bg-[#D96B38] shrink-0"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="pt-2">
          <Link
            to="/privacy"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#4E693F] hover:text-[#CF572E] hover:underline whitespace-nowrap transition-colors"
          >
            <span>{WELCOME_CONTENT.safetyAndPrivacy.privacyLinkLabel}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
