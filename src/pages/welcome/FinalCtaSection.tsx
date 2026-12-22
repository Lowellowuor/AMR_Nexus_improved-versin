import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileDown } from 'lucide-react';
import { useAuth } from '@/src/hooks/useAuth';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

interface FinalCtaSectionProps {
  showCatalogLink?: boolean;
}

export function FinalCtaSection({ showCatalogLink = false }: FinalCtaSectionProps) {
  const { isAuthenticated } = useAuth();
  const authHref = isAuthenticated ? '/dashboard' : '/login';
  const authLabel = isAuthenticated
    ? WELCOME_CONTENT.finalCta.signedInButtonLabel
    : WELCOME_CONTENT.finalCta.buttonLabel;

  return (
    <section
      aria-labelledby="final-cta-heading"
      className="bg-[#FAF6F2] pb-14 lg:pb-20 pt-2"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="p-8 sm:p-11 rounded-[32px] bg-[#4E693F] text-[#FAF6F2] flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-xl space-y-2.5">
            <h2
              id="final-cta-heading"
              className="font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] [text-wrap:balance]"
            >
              {WELCOME_CONTENT.finalCta.heading}
            </h2>
            <p className="font-editorial-body text-sm sm:text-base text-[#E6EEE0] leading-relaxed">
              {WELCOME_CONTENT.finalCta.subhead}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {showCatalogLink && (
              <a
                href={WELCOME_CONTENT.finalCta.secondaryHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] px-5 py-2.5 inline-flex items-center gap-2 rounded-full border border-white/35 text-sm font-semibold text-[#FAF6F2] hover:bg-white/10 whitespace-nowrap shrink-0 transition-colors"
              >
                <FileDown className="h-4 w-4" aria-hidden="true" />
                <span>{WELCOME_CONTENT.finalCta.secondaryLabel}</span>
              </a>
            )}
            <Link
              to={authHref}
              className="min-h-[46px] px-6 py-2.5 inline-flex items-center gap-2 rounded-full bg-[#CF572E] hover:bg-[#B84A24] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <span>{authLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
