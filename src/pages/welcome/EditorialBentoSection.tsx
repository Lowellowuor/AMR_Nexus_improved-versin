import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  FlaskConical,
  Globe2,
  KeyRound,
  MapPin,
  Microscope,
  ShieldCheck,
  UserX,
} from 'lucide-react';
import collabIllustration from '@/src/assets/images/bento_clinical_collab_1797950710322.jpg';
import astIllustration from '@/src/assets/images/bento_ast_stewardship_1797950709932.jpg';
import oneHealthMapIllustration from '@/src/assets/images/bento_onehealth_map_1797950711973.jpg';
import kenyaNetworkIllustration from '@/src/assets/images/kenya_counties_network_1798043140021.jpg';
import { useAuth } from '@/src/hooks/useAuth';

export function EditorialBentoSection() {
  const { isAuthenticated } = useAuth();
  const authHref = isAuthenticated ? '/dashboard' : '/login';
  const authLabel = isAuthenticated ? 'Open dashboard' : 'Sign in';

  return (
    <section
      id="highlights"
      aria-labelledby="editorial-bento-heading"
      className="bg-[#FAF6F2] pb-12 lg:pb-16"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3 pb-1">
          <div>
            <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
              Explore AMR Nexus
            </p>
            <h2
              id="editorial-bento-heading"
              className="mt-1 font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] text-[#241E1C]"
            >
              Key pillars at a glance
            </h2>
          </div>
          <Link
            to="/welcome/capabilities"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4E693F] hover:text-[#CF572E] hover:underline whitespace-nowrap transition-colors"
          >
            <span>See all modules</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Row 1: Wide lavender collaboration card + Warm cream checklist card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <Link
            to="/welcome/capabilities"
            className="group lg:col-span-8 rounded-[28px] bg-[#ECE8FC] hover:bg-[#E5E0FA] transition-colors overflow-hidden p-7 sm:p-9 grid grid-cols-1 md:grid-cols-12 gap-6 items-center"
          >
            <div className="md:col-span-6 order-2 md:order-1">
              <div className="aspect-[16/10] w-full overflow-hidden rounded-[20px]">
                <img
                  src={collabIllustration}
                  alt="Kenyan clinician and microbiology laboratory scientist collaborating beside a clinic desk."
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain mix-blend-multiply"
                />
              </div>
            </div>

            <div className="md:col-span-6 order-1 md:order-2 flex flex-col justify-center space-y-3">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4C456E]">
                <Microscope className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Capabilities &amp; Workflow</span>
              </p>
              <h3 className="font-editorial text-2xl sm:text-[1.85rem] font-bold tracking-[-0.015em] leading-[1.15] text-[#241E1C] [text-wrap:balance]">
                Clinicians &amp; Laboratories
              </h3>
              <p className="font-editorial-body text-sm text-[#3F3A4D] leading-relaxed">
                Automated AST validation, deduplicated antibiograms, and outbreak dossiers in one
                closed-loop workflow.
              </p>
              <span className="pt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#241E1C] group-hover:text-[#CF572E] transition-colors whitespace-nowrap">
                <span>View capabilities</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
          </Link>

          <Link
            to="/welcome/safety"
            className="group lg:col-span-4 rounded-[28px] bg-[#F4ECE4] hover:bg-[#EDE3D8] transition-colors p-7 sm:p-8 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="h-10 w-10 rounded-full bg-white text-[#4E693F] flex items-center justify-center">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="font-editorial text-2xl font-bold tracking-[-0.015em] leading-[1.18] text-[#241E1C] [text-wrap:balance]">
                Safety, roles &amp; privacy first
              </h3>
              <ul className="space-y-2.5 text-sm text-[#433B36] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <UserX className="mt-0.5 h-4 w-4 text-[#CF572E] shrink-0" aria-hidden="true" />
                  <span>Zero direct patient names stored</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <KeyRound className="mt-0.5 h-4 w-4 text-[#CF572E] shrink-0" aria-hidden="true" />
                  <span>4-role RBAC &amp; immutable audit log</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 text-[#CF572E] shrink-0" aria-hidden="true" />
                  <span>Kenya DPA 2019 &amp; 0.05&deg; geomasking</span>
                </li>
              </ul>
            </div>

            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4E693F] group-hover:text-[#CF572E] transition-colors whitespace-nowrap">
              <span>Inspect safety &amp; roles</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </Link>
        </div>

        {/* Row 2: Three balanced pastel bento tiles */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
          <Link
            to="/welcome/capabilities?std=ast#standards"
            className="group rounded-[28px] bg-[#ECC9FA] hover:bg-[#E5BDF7] transition-colors p-7 flex flex-col justify-between gap-4 overflow-hidden"
          >
            <div className="space-y-2">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E375C]">
                <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>CLSI M100 · EUCAST v16.1</span>
              </p>
              <h3 className="font-editorial text-2xl font-bold tracking-[-0.015em] text-[#241E1C]">
                Breakpoints
              </h3>
              <p className="font-editorial-body text-sm text-[#3F2E49] leading-relaxed">
                MIC and disk-zone rules with intrinsic resistance alerts routed to Lab Queue.
              </p>
            </div>
            <div className="aspect-[4/3] w-full overflow-hidden rounded-[20px]">
              <img
                src={astIllustration}
                alt="Kenyan laboratory scientist inspecting a petri dish beside a terracotta sphere."
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain mix-blend-multiply"
              />
            </div>
          </Link>

          <Link
            to="/welcome/one-health"
            className="group rounded-[28px] bg-[#E5F0EA] hover:bg-[#DBEAE2] transition-colors p-7 flex flex-col justify-between gap-4 overflow-hidden"
          >
            <div className="space-y-2">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.06em] text-[#355244]">
                <Globe2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>WHO ESBL Tricycle</span>
              </p>
              <h3 className="font-editorial text-2xl font-bold tracking-[-0.015em] text-[#241E1C]">
                One Health
              </h3>
              <p className="font-editorial-body text-sm text-[#304439] leading-relaxed">
                Connected human, veterinary, and watershed monitoring with separate cut-offs.
              </p>
            </div>
            <div className="aspect-[4/3] w-full overflow-hidden rounded-[20px]">
              <img
                src={oneHealthMapIllustration}
                alt="Two Kenyan field officers consulting a surveillance map overlooking the landscape."
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain mix-blend-multiply"
              />
            </div>
          </Link>

          <div className="rounded-[28px] bg-[#4E693F] text-[#FAF6F2] p-7 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.06em] text-[#DDE8D5]">
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>National Grid</span>
              </p>
              <h3 className="font-editorial text-2xl sm:text-[1.95rem] font-bold tracking-[-0.02em] leading-[1.12] [text-wrap:balance]">
                47 Counties connected
              </h3>
              <p className="font-editorial-body text-sm text-[#EDF2E9] leading-relaxed">
                Early resistance risk scoring, deduplicated CLSI M39 antibiograms, and offline sync
                when clinic internet drops.
              </p>
            </div>

            <div className="space-y-4">
              <div className="aspect-[16/9] w-full overflow-hidden rounded-[18px] bg-[#E5F0EA]">
                <img
                  src={kenyaNetworkIllustration}
                  alt="Stylized map of Kenya showing connected county surveillance sites linked across the national network."
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to={authHref}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#FAF6F2] text-[#2B3B22] hover:bg-white px-5 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{authLabel}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Row 3: Quick link strip to Access & FAQ */}
        <div className="rounded-[24px] bg-[#F7ECE2] px-6 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-full bg-white text-[#4E693F] flex items-center justify-center shrink-0">
              <KeyRound className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <h3 className="font-editorial text-lg font-bold text-[#241E1C]">
                Need an authorized MoH account or answers?
              </h3>
              <p className="font-editorial-body text-xs sm:text-sm text-[#544A43]">
                Follow the 3-step onboarding guide, inspect role permissions, or browse common FAQs.
              </p>
            </div>
          </div>
          <Link
            to="/welcome/access"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#241E1C] hover:bg-[#3A312D] text-[#FAF6F2] px-5 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <span>Access &amp; FAQ</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
