import React, { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import capabilitiesImg from '@/src/assets/images/subpage_capabilities_lab_1797951679920.jpg';
import oneHealthImg from '@/src/assets/images/subpage_onehealth_tricycle_1797951682417.jpg';
import safetyImg from '@/src/assets/images/subpage_safety_governance_1797951681628.jpg';
import accessImg from '@/src/assets/images/subpage_access_onboarding_1797951682887.jpg';
import { AboutAmrSection } from '@/src/pages/welcome/AboutAmrSection';
import type { RoleSummary } from '@/src/pages/welcome/content';
import { FinalCtaSection } from '@/src/pages/welcome/FinalCtaSection';
import { HowItWorksSection } from '@/src/pages/welcome/HowItWorksSection';
import { OnboardingFaqSection } from '@/src/pages/welcome/OnboardingFaqSection';
import { OneHealthSection } from '@/src/pages/welcome/OneHealthSection';
import { PublicSubpageHeader } from '@/src/pages/welcome/PublicSubpageHeader';
import { SafetyPrivacySection } from '@/src/pages/welcome/SafetyPrivacySection';
import { WelcomeFooter } from '@/src/pages/welcome/WelcomeFooter';
import { WelcomeHeader } from '@/src/pages/welcome/WelcomeHeader';
import { WhatItDoesSection } from '@/src/pages/welcome/WhatItDoesSection';
import { WhoUsesItSection } from '@/src/pages/welcome/WhoUsesItSection';

function usePageMeta(title: string) {
  const { hash } = useLocation();
  useEffect(() => {
    document.title = `${title} — AMR Nexus`;
    if (hash) {
      const target = document.querySelector(hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [title, hash]);
}

export function CapabilitiesPage() {
  const [params] = useSearchParams();
  const stdParam = params.get('std') ?? undefined;
  usePageMeta('Capabilities & Standards');

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6F2] text-[#241E1C] overflow-x-clip">
      <WelcomeHeader />
      <main id="main-content" className="flex-1">
        <PublicSubpageHeader
          kicker="Modules & Standards"
          title="Capabilities & clinical standards"
          description="Explore every core surveillance module alongside the automated CLSI M100, EUCAST v16.1, CLSI M39, WHO GLASS, and TRIPOD+AI rules enforced across the specimen lifecycle."
          accentTone="bg-[#ECE8FC]"
          imageSrc={capabilitiesImg}
          imageAlt="Kenyan clinical microbiologist examining culture plates beside a microscope."
        />
        <WhatItDoesSection />
        <div id="standards">
          <HowItWorksSection externalSpecId={stdParam} />
        </div>
        <FinalCtaSection />
      </main>
      <WelcomeFooter />
    </div>
  );
}

export function OneHealthOverviewPage() {
  const [params] = useSearchParams();
  const termParam = params.get('term') ?? undefined;
  usePageMeta('One Health & AMR Context');

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6F2] text-[#241E1C] overflow-x-clip">
      <WelcomeHeader />
      <main id="main-content" className="flex-1">
        <PublicSubpageHeader
          kicker="WHO ESBL Tricycle Protocol"
          title="One Health & AMR context"
          description="Why antimicrobial resistance matters for Kenya, plain-language definitions for key global standards, and how human, veterinary, and watershed sites are monitored together without mixing cut-offs."
          accentTone="bg-[#E5F0EA]"
          imageSrc={oneHealthImg}
          imageAlt="Kenyan nurse, veterinary officer with cow, and environmental water sampler connected under a One Health arc."
        />
        <AboutAmrSection externalTermId={termParam} />
        <OneHealthSection />
        <FinalCtaSection />
      </main>
      <WelcomeFooter />
    </div>
  );
}

export function SafetyRolesPage() {
  const [params] = useSearchParams();
  const roleParam = (params.get('role') ?? undefined) as RoleSummary['id'] | undefined;
  usePageMeta('Safety, Roles & Privacy');

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6F2] text-[#241E1C] overflow-x-clip">
      <WelcomeHeader />
      <main id="main-content" className="flex-1">
        <PublicSubpageHeader
          kicker="Governance & Boundaries"
          title="Clinical safety, roles & privacy"
          description="Inspect how access is strictly separated across clinicians, laboratories, epidemiologists, and administrators—plus our clinical decision-support boundaries and Kenya DPA 2019 protections."
          accentTone="bg-[#F4ECE4]"
          imageSrc={safetyImg}
          imageAlt="Kenyan clinical governance officer standing beside a protective shield with botanical leaf and padlock."
        />
        <WhoUsesItSection externalRoleId={roleParam} />
        <SafetyPrivacySection />
        <FinalCtaSection />
      </main>
      <WelcomeFooter />
    </div>
  );
}

export function AccessFaqPage() {
  const [params] = useSearchParams();
  const faqParam = params.get('faq') ?? undefined;
  usePageMeta('Access & FAQ');

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6F2] text-[#241E1C] overflow-x-clip">
      <WelcomeHeader />
      <main id="main-content" className="flex-1">
        <PublicSubpageHeader
          kicker="Onboarding"
          title="Getting started & FAQ"
          description="Request authorized Ministry of Health credentials, review offline PWA syncing and WHONET/FHIR interoperability, or read common onboarding answers."
          accentTone="bg-[#F7ECE2]"
          imageSrc={accessImg}
          imageAlt="Kenyan health coordinator welcoming a colleague at a sunlit clinic desk with laptop and ID card."
        />
        <OnboardingFaqSection externalFaqId={faqParam} />
        <FinalCtaSection showCatalogLink />
      </main>
      <WelcomeFooter />
    </div>
  );
}
