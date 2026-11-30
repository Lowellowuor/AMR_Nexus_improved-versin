import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { Button } from '@/src/design-system/primitives';
import { useAuth } from '@/src/hooks/useAuth';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import { WelcomePicture } from '@/src/pages/welcome/WelcomePicture';

export function HeroSection() {
  const { isAuthenticated } = useAuth();
  const authHref = isAuthenticated ? '/dashboard' : '/login';
  const authLabel = isAuthenticated
    ? WELCOME_CONTENT.hero.signedInCta
    : WELCOME_CONTENT.hero.primaryCta;

  return (
    <section aria-labelledby="hero-heading" className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-6 pb-8 lg:pt-10 lg:pb-12">
      <div className="relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[#070d18]">
        {/* Hero Media (H1) */}
        <div className="relative aspect-[16/9] w-full md:aspect-auto md:min-h-[460px] lg:min-h-[520px]">
          <WelcomePicture
            image={WELCOME_CONTENT.hero.image}
            priority
            className="w-full h-full md:absolute md:inset-0"
          />
          {/* Scrim ensures >= 10:1 text contrast over image in both light and dark themes */}
          <div
            aria-hidden="true"
            className="hidden md:block absolute inset-0 bg-gradient-to-r from-[#070d18]/95 via-[#070d18]/82 to-[#070d18]/30"
          />
          <div
            aria-hidden="true"
            className="md:hidden absolute inset-0 bg-gradient-to-t from-[#070d18] via-transparent to-transparent"
          />
        </div>

        {/* Hero Copy (Overlay on tablet/desktop; solid dark slate panel below image on 375px mobile for zero clipping) */}
        <div className="relative z-10 p-5 sm:p-8 md:p-12 md:absolute md:inset-y-0 md:left-0 md:flex md:flex-col md:justify-center md:max-w-2xl bg-[#070d18] md:bg-transparent">
          <p className="text-xs font-medium text-[#5eead4]">
            {WELCOME_CONTENT.brand.supervisionLine}
          </p>

          <h1
            id="hero-heading"
            className="mt-2.5 font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-white [text-wrap:balance]"
          >
            {WELCOME_CONTENT.hero.headline}
          </h1>

          <p className="mt-4 text-sm sm:text-base text-[#e2e8f0] leading-relaxed max-w-xl">
            {WELCOME_CONTENT.hero.subhead}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link to={authHref}>
              <Button
                variant="primary"
                size="lg"
                rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
              >
                {authLabel}
              </Button>
            </Link>
            <a
              href="#how-it-works"
              className="min-h-[44px] px-5 py-2.5 inline-flex items-center gap-2 rounded-[var(--radius-btn)] border border-[#94a3b8]/50 bg-[#0d1626]/90 hover:bg-[#142238] text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors"
            >
              <span>{WELCOME_CONTENT.hero.secondaryCta}</span>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
