import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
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
    <section
      aria-labelledby="hero-heading"
      className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8 pb-8 lg:pt-14 lg:pb-10"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-8 lg:gap-10">
        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs sm:text-sm font-medium text-[var(--accent-teal-text)]">
            {WELCOME_CONTENT.brand.supervisionLine}
          </p>

          <h1
            id="hero-heading"
            className="mt-3 font-display font-bold tracking-tight leading-[1.08] text-[var(--text-primary)] [text-wrap:balance] text-[clamp(2.25rem,4vw,3.5rem)]"
          >
            {WELCOME_CONTENT.hero.headline}
          </h1>

          <p className="mt-4 text-base text-[var(--text-secondary)] leading-relaxed max-w-[60ch]">
            {WELCOME_CONTENT.hero.subhead}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <Link to={authHref} className="shrink-0">
              <Button
                variant="primary"
                size="lg"
                className="whitespace-nowrap shrink-0"
                rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
              >
                {authLabel}
              </Button>
            </Link>
            <a
              href="#safety-privacy"
              className="min-h-[44px] px-4 py-2 inline-flex items-center text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent-teal-text)] hover:underline whitespace-nowrap shrink-0 transition-colors"
            >
              {WELCOME_CONTENT.hero.secondaryCta}
            </a>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="relative aspect-[16/9] lg:aspect-auto lg:h-full lg:min-h-[440px] rounded-[var(--radius-card)] overflow-hidden border border-[var(--border-primary)] bg-[#070d18]">
            <WelcomePicture
              image={WELCOME_CONTENT.hero.image}
              priority
              className="absolute inset-0 w-full h-full"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#070d18]/90 via-[#070d18]/50 to-transparent"
            />
            <p className="absolute bottom-4 left-4 right-4 text-xs sm:text-sm font-medium text-[#f1f5f9]">
              {WELCOME_CONTENT.hero.imageCaption}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
