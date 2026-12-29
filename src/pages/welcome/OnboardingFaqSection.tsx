import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  HelpCircle,
  KeyRound,
  Mail,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

interface OnboardingFaqSectionProps {
  externalFaqId?: string;
}

const STEP_ICONS = [UserCheck, Mail, KeyRound];

export function OnboardingFaqSection({ externalFaqId }: OnboardingFaqSectionProps) {
  const faq = WELCOME_CONTENT.onboardingFaq;
  const [openId, setOpenId] = useState<string | null>(faq.items[0]?.id ?? null);

  useEffect(() => {
    if (externalFaqId && faq.items.some((i) => i.id === externalFaqId)) {
      setOpenId(externalFaqId);
    }
  }, [externalFaqId, faq.items]);

  return (
    <section
      id="getting-started"
      aria-labelledby="onboarding-faq-heading"
      className="border-t border-[#EAE1D8] bg-[#FAF6F2]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-18 space-y-8">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
            <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Access &amp; answers</span>
          </p>
          <h2
            id="onboarding-faq-heading"
            className="mt-2 font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] text-[#241E1C] [text-wrap:balance]"
          >
            {faq.heading}
          </h2>
          <p className="mt-2.5 font-editorial-body text-sm sm:text-base text-[#4B413A] leading-relaxed">
            {faq.subheading}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: 3-step access request path */}
          <div className="lg:col-span-5 p-7 rounded-[28px] bg-[#F4ECE4] space-y-5">
            <div className="space-y-1.5">
              <h3 className="font-editorial text-xl font-bold text-[#241E1C]">
                {faq.accessTitle}
              </h3>
              <p className="font-editorial-body text-xs sm:text-sm text-[#4B413A] leading-relaxed">
                {faq.accessDescription}
              </p>
            </div>

            <ol className="space-y-4 border-t border-[#E0D6CA] pt-4">
              {faq.accessSteps.map((s, idx) => {
                const StepIcon = STEP_ICONS[idx % STEP_ICONS.length];
                return (
                  <li key={s.step} className="flex items-start gap-3">
                    <div className="h-8 w-8 rounded-full bg-white text-[#CF572E] flex items-center justify-center shrink-0 mt-0.5">
                      <StepIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="font-editorial text-sm font-bold text-[#241E1C]">
                        <span className="font-mono tabular-nums text-xs text-[#CF572E] mr-1.5">
                          {s.step}.
                        </span>
                        {s.title}
                      </p>
                      <p className="font-editorial-body text-xs sm:text-sm text-[#4B413A] leading-relaxed">
                        {s.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>

            <div className="pt-4 border-t border-[#E0D6CA] flex flex-wrap items-center gap-4 text-xs sm:text-sm">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 font-semibold text-[#4E693F] hover:text-[#CF572E] hover:underline whitespace-nowrap transition-colors"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{faq.roleInspectorLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Right: Accessible FAQ Accordion */}
          <div className="lg:col-span-7 rounded-[28px] bg-white border border-[#E6DDD3] divide-y divide-[#EDE4DB] overflow-hidden">
            {faq.items.map((item) => {
              const isOpen = openId === item.id;
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${item.id}`}
                    id={`faq-trigger-${item.id}`}
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    className="w-full px-6 py-5 text-left flex items-center justify-between gap-4 hover:bg-[#FAF6F2] transition-colors cursor-pointer"
                  >
                    <span className="font-editorial text-sm sm:text-base font-bold text-[#241E1C]">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#6B6159] shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isOpen && (
                    <div
                      id={`faq-panel-${item.id}`}
                      role="region"
                      aria-labelledby={`faq-trigger-${item.id}`}
                      className="px-6 pb-5 space-y-2.5 font-editorial-body text-sm text-[#4B413A] leading-relaxed"
                    >
                      <p>{item.answer}</p>
                      {item.linkLabel && item.linkHref && (
                        item.linkHref.endsWith('.pdf') ? (
                          <a
                            href={item.linkHref}
                            download
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#4E693F] hover:text-[#CF572E] hover:underline whitespace-nowrap"
                          >
                            <span>{item.linkLabel}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        ) : (
                          <Link
                            to={item.linkHref}
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#4E693F] hover:text-[#CF572E] hover:underline whitespace-nowrap"
                          >
                            <span>{item.linkLabel}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
