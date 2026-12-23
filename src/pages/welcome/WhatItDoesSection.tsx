import React from 'react';
import {
  Activity,
  BrainCircuit,
  Database,
  Microscope,
  Pill,
  ShieldCheck,
} from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

const CAPABILITY_TONES = [
  'bg-[#ECE8FC]',
  'bg-[#F4ECE4]',
  'bg-[#E5F0EA]',
  'bg-[#F7ECE2]',
  'bg-[#ECC9FA]/65',
  'bg-[#E5F0EA]',
];

const CAPABILITY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  breakpoints: Microscope,
  'dual-scoring': BrainCircuit,
  antibiograms: Pill,
  'ipc-ews': Activity,
  'interop-readiness': Database,
  governance: ShieldCheck,
};

export function WhatItDoesSection() {
  return (
    <section
      id="what-it-does"
      aria-labelledby="what-it-does-heading"
      className="border-t border-[#EAE1D8] bg-[#FAF6F2]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-18">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
            All modules
          </p>
          <h2
            id="what-it-does-heading"
            className="mt-2 font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] text-[#241E1C] [text-wrap:balance]"
          >
            {WELCOME_CONTENT.whatItDoes.heading}
          </h2>
          <p className="mt-2.5 font-editorial-body text-sm sm:text-base text-[#4B413A] leading-relaxed">
            {WELCOME_CONTENT.whatItDoes.subheading}
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-3 gap-5">
          {WELCOME_CONTENT.whatItDoes.items.map((item, idx) => {
            const Icon = CAPABILITY_ICONS[item.id] ?? Microscope;
            return (
              <article
                key={item.id}
                className={`p-7 rounded-[28px] ${CAPABILITY_TONES[idx % CAPABILITY_TONES.length]} flex flex-col justify-between ${
                  item.spanWide ? 'lg:col-span-2' : 'lg:col-span-1'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="h-10 w-10 rounded-full bg-white text-[#4E693F] flex items-center justify-center shrink-0">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </div>
                    <p className="text-xs font-medium text-[#544A43] text-right">
                      <span className="font-mono tabular-nums font-semibold text-[#CF572E] mr-1.5">
                        {item.index}.
                      </span>
                      <span>{item.meta}</span>
                    </p>
                  </div>
                  <h3 className="mt-4 font-editorial text-xl font-bold tracking-[-0.01em] text-[#241E1C] leading-snug">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 font-editorial-body text-sm text-[#3F3630] leading-relaxed max-w-[68ch]">
                    {item.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
