import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

interface PublicSubpageHeaderProps {
  kicker: string;
  title: string;
  description: string;
  accentTone?: string;
  imageSrc?: string;
  imageAlt?: string;
}

export function PublicSubpageHeader({
  kicker,
  title,
  description,
  accentTone = 'bg-[#ECE8FC]',
  imageSrc,
  imageAlt = '',
}: PublicSubpageHeaderProps) {
  return (
    <section className="relative overflow-hidden bg-[#FAF6F2] pt-8 pb-6 sm:pt-10 sm:pb-8">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-5">
        <Link
          to="/welcome"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5F554E] hover:text-[#241E1C] hover:underline transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to overview</span>
        </Link>

        <div
          className={`rounded-[28px] ${accentTone} p-7 sm:p-10 ${
            imageSrc ? 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-center' : 'space-y-3'
          }`}
        >
          <div className={imageSrc ? 'lg:col-span-7 space-y-3' : 'space-y-3'}>
            <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
              {kicker}
            </p>
            <h1 className="font-editorial font-bold text-[#241E1C] tracking-[-0.02em] leading-[1.1] [text-wrap:balance] text-[clamp(2rem,3.6vw,3rem)] max-w-3xl">
              {title}
            </h1>
            <p className="font-editorial-body text-sm sm:text-base text-[#3F3630] leading-relaxed max-w-[60ch]">
              {description}
            </p>
          </div>

          {imageSrc && (
            <div className="lg:col-span-5 flex items-center justify-center">
              <div className="w-full max-w-[380px] aspect-[4/3] overflow-hidden rounded-[22px]">
                <img
                  src={imageSrc}
                  alt={imageAlt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain mix-blend-multiply"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
