import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowRight, BookOpen, Bug, Building2, Clock, MapPin } from 'lucide-react';
import { apiClient } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import heroIllustration from '@/src/assets/images/hero_scientist_window_1797950709666.jpg';
import { useAuth } from '@/src/hooks/useAuth';
import { STALE_TIMES } from '@/src/lib/queryClient';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import type { StandardsRegistry } from '@/src/types/amr';

export function HeroSection() {
  const { isAuthenticated } = useAuth();
  const authHref = isAuthenticated ? '/dashboard' : '/login';

  const publicStandardsQuery = useQuery({
    queryKey: ['public', 'standards-snapshot'] as const,
    queryFn: () => apiClient.get<StandardsRegistry>(API_ENDPOINTS.system.standards),
    staleTime: STALE_TIMES.reference,
    retry: false,
  });

  const liveData = publicStandardsQuery.data;
  const reportingCount =
    typeof liveData?.facilities_reporting === 'number' && liveData.facilities_reporting > 0
      ? liveData.facilities_reporting
      : null;
  const updatedLabel = liveData?.data_as_of ? liveData.data_as_of.slice(0, 10) : null;
  const snapshot = WELCOME_CONTENT.hero.snapshotLabels;

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden bg-[#FAF6F2]"
    >
      {/* Subtle organic editorial corner shapes matching reference screenshot */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden sm:block absolute top-0 left-0 w-24 h-28 bg-[#CFE2D3]/80 rounded-br-[48px] -translate-x-8 -translate-y-4 rotate-[-14deg]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none hidden sm:block absolute bottom-10 right-0 w-24 h-28 bg-[#F9DCAD]/85 rounded-tl-[44px] translate-x-10 rotate-[18deg]"
      />

      <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 pt-5 pb-12 lg:pt-7 lg:pb-16">
        {/* Subtle right-aligned supervision endorsement line under header */}
        <div className="flex justify-end mb-6 lg:mb-4">
          <div className="inline-flex items-center gap-2 text-xs text-[#6B6159]">
            <span>Supervised by</span>
            <span className="inline-flex items-center gap-1.5 font-editorial font-bold text-[#1E3A5F] tracking-tight border border-[#1E3A5F]/25 bg-white/80 px-2.5 py-0.5 rounded-sm">
              <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>MoH Kenya</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-8 lg:gap-10">
          {/* Left column: Slab-serif headline, warm prose, olive pill CTA */}
          <div className="lg:col-span-5 flex flex-col justify-center space-y-5">
            <h1
              id="hero-heading"
              className="font-editorial font-bold text-[#241E1C] tracking-[-0.025em] leading-[1.08] [text-wrap:balance] text-[clamp(2.4rem,4.5vw,3.75rem)]"
            >
              Antimicrobial Resistance in Kenya
            </h1>

            <p className="font-editorial-body text-base sm:text-[1.06rem] text-[#3F3630] leading-[1.65] max-w-[46ch]">
              AMR Nexus supports Kenyan clinicians, microbiology laboratories, and county teams with
              One Health isolate surveillance, automated CLSI/EUCAST breakpoint validation, and
              calibrated pre-AST risk guidance across 47 counties.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <a
                href="#highlights"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#4E693F] hover:bg-[#3F5732] text-[#FAF6F2] px-7 py-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Read more</span>
              </a>

              <Link
                to={authHref}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#241E1C] hover:text-[#CF572E] hover:underline transition-colors whitespace-nowrap shrink-0"
              >
                <span>{isAuthenticated ? 'Go to dashboard' : 'Authorized sign in'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="pt-4 border-t border-[#E8DFD6] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#6B6159] font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#4E693F] shrink-0" aria-hidden="true" />
                <span>{snapshot.counties}</span>
              </span>
              {reportingCount !== null ? (
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-[#4E693F] shrink-0" aria-hidden="true" />
                  <span>
                    {reportingCount} {snapshot.reportingSites.toLowerCase()}
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-[#4E693F] shrink-0" aria-hidden="true" />
                  <span>{snapshot.unavailable}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Bug className="h-3.5 w-3.5 text-[#CF572E] shrink-0" aria-hidden="true" />
                <span>{snapshot.priorityPathogens}</span>
              </span>
              {updatedLabel && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#6B6159] shrink-0" aria-hidden="true" />
                  <span>
                    {snapshot.updated} {updatedLabel}
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Right column: Seamless flat-gouache Nairobi researcher illustration */}
          <div className="lg:col-span-7 flex items-center justify-center">
            <div className="w-full max-w-[650px] aspect-[4/3] overflow-hidden bg-[#FAF6F2]">
              <img
                src={heroIllustration}
                alt="Editorial illustration of a Kenyan public health researcher reviewing AMR charts on a tablet beside a window overlooking Nairobi."
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain mix-blend-multiply"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
