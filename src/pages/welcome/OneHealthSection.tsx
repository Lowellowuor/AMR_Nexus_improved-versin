import React from 'react';
import { Droplets, HeartPulse, PawPrint } from 'lucide-react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import { WelcomePicture } from '@/src/pages/welcome/WelcomePicture';

const PILLAR_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  human: HeartPulse,
  animal: PawPrint,
  environment: Droplets,
};

const PILLAR_TONES: Record<string, string> = {
  human: 'bg-[#F4ECE4]',
  animal: 'bg-[#ECE8FC]',
  environment: 'bg-[#E5F0EA]',
};

export function OneHealthSection() {
  return (
    <section
      id="one-health"
      aria-labelledby="one-health-heading"
      className="border-t border-[#EAE1D8] bg-[#FAF6F2]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-18">
        <div className="max-w-3xl">
          <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
            WHO ESBL Tricycle Protocol
          </p>
          <h2
            id="one-health-heading"
            className="mt-2 font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] text-[#241E1C] [text-wrap:balance]"
          >
            {WELCOME_CONTENT.oneHealth.heading}
          </h2>
          <p className="mt-2.5 font-editorial-body text-sm sm:text-base text-[#4B413A] leading-relaxed">
            {WELCOME_CONTENT.oneHealth.sharedStatement}
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-5">
          {WELCOME_CONTENT.oneHealth.pillars.map((pillar) => {
            const PillarIcon = PILLAR_ICONS[pillar.id] ?? HeartPulse;
            const tone = PILLAR_TONES[pillar.id] ?? 'bg-[#F4ECE4]';
            return (
              <article
                key={pillar.id}
                className={`overflow-hidden rounded-[28px] ${tone} flex flex-col`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#241E1C]">
                  <WelcomePicture image={pillar.image} className="absolute inset-0 w-full h-full" />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#241E1C]/88 via-[#241E1C]/45 to-transparent"
                  />
                  <div className="absolute bottom-3.5 left-4 right-4 flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-full bg-white/90 text-[#241E1C] flex items-center justify-center shrink-0">
                      <PillarIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <h3 className="font-editorial text-lg font-bold text-white">
                      {pillar.title}
                    </h3>
                  </div>
                </div>
                <div className="p-6 flex-1 flex flex-col justify-between gap-2.5">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[#4E693F]">
                      {pillar.standardNote}
                    </p>
                    <p className="mt-2 font-editorial-body text-sm text-[#3F3630] leading-relaxed">
                      {pillar.description}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
