import React, { useEffect } from 'react';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import { FinalCtaSection } from '@/src/pages/welcome/FinalCtaSection';
import { HeroSection } from '@/src/pages/welcome/HeroSection';
import { HowItWorksSection } from '@/src/pages/welcome/HowItWorksSection';
import { OneHealthSection } from '@/src/pages/welcome/OneHealthSection';
import { SafetyPrivacySection } from '@/src/pages/welcome/SafetyPrivacySection';
import { TrustStripSection } from '@/src/pages/welcome/TrustStripSection';
import { WelcomeFooter } from '@/src/pages/welcome/WelcomeFooter';
import { WelcomeHeader } from '@/src/pages/welcome/WelcomeHeader';
import { WhatItDoesSection } from '@/src/pages/welcome/WhatItDoesSection';
import { WhoUsesItSection } from '@/src/pages/welcome/WhoUsesItSection';

function setMetaTag(selector: string, attrs: Record<string, string>, content: string) {
  let el = document.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    for (const [key, value] of Object.entries(attrs)) {
      el.setAttribute(key, value);
    }
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function WelcomePage() {
  useEffect(() => {
    document.title = WELCOME_CONTENT.seo.title;

    const canonicalUrl = `${window.location.origin}/welcome`;
    const ogImageUrl = `${window.location.origin}${WELCOME_CONTENT.seo.ogImagePath}`;

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

    setMetaTag('meta[name="description"]', { name: 'description' }, WELCOME_CONTENT.seo.description);
    setMetaTag(
      'meta[name="robots"]',
      { name: 'robots' },
      WELCOME_CONTENT.seo.allowSearchIndexing ? 'index, follow' : 'noindex, nofollow'
    );
    setMetaTag('meta[property="og:url"]', { property: 'og:url' }, canonicalUrl);
    setMetaTag('meta[property="og:title"]', { property: 'og:title' }, WELCOME_CONTENT.seo.title);
    setMetaTag(
      'meta[property="og:description"]',
      { property: 'og:description' },
      WELCOME_CONTENT.seo.description
    );
    setMetaTag('meta[property="og:image"]', { property: 'og:image' }, ogImageUrl);
    setMetaTag(
      'meta[property="og:image:alt"]',
      { property: 'og:image:alt' },
      WELCOME_CONTENT.seo.ogImageAlt
    );
    setMetaTag('meta[name="twitter:title"]', { name: 'twitter:title' }, WELCOME_CONTENT.seo.title);
    setMetaTag(
      'meta[name="twitter:description"]',
      { name: 'twitter:description' },
      WELCOME_CONTENT.seo.description
    );
    setMetaTag('meta[name="twitter:image"]', { name: 'twitter:image' }, ogImageUrl);

    const ldId = 'amr-nexus-welcome-jsonld';
    let script = document.getElementById(ldId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = ldId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: WELCOME_CONTENT.brand.name,
      url: canonicalUrl,
      applicationCategory: 'HealthApplication',
      operatingSystem: 'All',
      description: WELCOME_CONTENT.seo.description,
      publisher: {
        '@type': 'GovernmentOrganization',
        name: 'Ministry of Health, Republic of Kenya',
      },
    });
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-x-clip">
      <WelcomeHeader />

      <main id="main-content" className="flex-1">
        <HeroSection />
        <TrustStripSection />
        <WhatItDoesSection />
        <HowItWorksSection />
        <OneHealthSection />
        <WhoUsesItSection />
        <SafetyPrivacySection />
        <FinalCtaSection />
      </main>

      <WelcomeFooter />
    </div>
  );
}
