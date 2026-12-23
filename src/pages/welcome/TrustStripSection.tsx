import React from 'react';
import { BrainCircuit, MapPin, Microscope, Pill } from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

const CARD_TONES = [
  'bg-[#F4ECE4]',
  'bg-[#ECE8FC]',
  'bg-[#E5F0EA]',
  'bg-[#F7ECE2]',
];

const BENCHMARK_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  coverage: MapPin,
  breakpoints: Microscope,
  stewardship: Pill,
  'ai-audit': BrainCircuit,
};

export function TrustStripSection() {
  return (
    <section
      aria-label="Clinical and surveillance standards summary"
      className="bg-[#FAF6F2] border-t border-[#EAE1D8]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-14">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {WELCOME_CONTENT.benchmarks.map((item, idx) => {
            const Icon = BENCHMARK_ICONS[item.id] ?? MapPin;
            return (
              <div
                key={item.id}
                className={`p-6 rounded-[24px] ${CARD_TONES[idx % CARD_TONES.length]} flex flex-col justify-between gap-3`}
              >
                <div className="space-y-3">
                  <div className="h-9 w-9 rounded-full bg-white text-[#4E693F] flex items-center justify-center">
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-mono tabular-nums text-xs font-semibold text-[#4E693F]">
                      {item.figure}
                    </p>
                    <h2 className="font-editorial text-base font-bold text-[#241E1C] leading-snug">
                      {item.label}
                    </h2>
                  </div>
                </div>
                <p className="font-editorial-body text-xs sm:text-[0.82rem] text-[#4B413A] leading-relaxed">
                  {item.detail}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
