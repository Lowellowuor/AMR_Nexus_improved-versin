import React from 'react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

const CARD_TONES = [
  'bg-[#F4ECE4]',
  'bg-[#ECE8FC]',
  'bg-[#E5F0EA]',
  'bg-[#F7ECE2]',
];

export function TrustStripSection() {
  return (
    <section
      aria-label="Clinical and surveillance standards summary"
      className="bg-[#FAF6F2] border-t border-[#EAE1D8]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-14">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {WELCOME_CONTENT.benchmarks.map((item, idx) => (
            <div
              key={item.id}
              className={`p-6 rounded-[24px] ${CARD_TONES[idx % CARD_TONES.length]} flex flex-col justify-between gap-3`}
            >
              <div className="space-y-2">
                <p className="font-mono tabular-nums text-xs font-semibold text-[#4E693F]">
                  {item.figure}
                </p>
                <h2 className="font-editorial text-base font-bold text-[#241E1C] leading-snug">
                  {item.label}
                </h2>
              </div>
              <p className="font-editorial-body text-xs sm:text-[0.82rem] text-[#4B413A] leading-relaxed">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
