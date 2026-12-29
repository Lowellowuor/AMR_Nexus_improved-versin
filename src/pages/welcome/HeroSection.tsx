import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Download } from 'lucide-react';
import { apiClient } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { useAuth } from '@/src/hooks/useAuth';
import { STALE_TIMES } from '@/src/lib/queryClient';
import { KenyaGeoPreview } from '@/src/pages/welcome/KenyaGeoPreview';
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

  return (
    <section
      aria-labelledby="hero-heading"
      className="bg-[#FAF6F2] border-b border-[#EAE1D8]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-10 lg:gap-12">
          {/* Left column: Clear institutional headline, exact function, real CTAs */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium text-[#4E693F] leading-relaxed">
              Aligned with CLSI M100 · EUCAST · WHO GLASS · Kenya DPA 2019
            </p>

            <h1
              id="hero-heading"
              className="font-editorial font-bold text-[#241E1C] tracking-[-0.025em] leading-[1.08] [text-wrap:balance] text-[clamp(2.25rem,4vw,3.4rem)]"
            >
              Kenya One Health AMR Surveillance &amp; Laboratory Quality Platform
            </h1>

            <p className="font-editorial-body text-base text-[#4B413A] leading-[1.65] max-w-[54ch]">
              Structured intake for WHONET and HL7 FHIR isolates, deterministic CLSI and EUCAST
              breakpoint validation, M39 antibiograms, reagent stockout tracking, and audited
              shadow-mode resistance modeling across 47 Kenyan counties.
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <Link
                to={authHref}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#4E693F] hover:bg-[#3F5732] text-[#FAF6F2] px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>{isAuthenticated ? 'Open workspace' : 'Authorized sign in'}</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </Link>

              <a
                href="/downloads/AMR_Nexus_Executive_ML_Backend_Brief.pdf"
                download
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#CFC5BB] bg-white hover:bg-[#F4ECE4] text-[#241E1C] px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4 shrink-0 text-[#4B413A]" aria-hidden="true" />
                <span>Download brief (PDF)</span>
              </a>
            </div>

            <div className="pt-5 border-t border-[#EAE1D8] grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 text-xs">
              <div>
                <p className="text-[#6B6159]">Coverage grid</p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#241E1C]">
                  47 counties (12 seeded)
                </p>
              </div>
              <div>
                <p className="text-[#6B6159]">Reporting sites</p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#241E1C]">
                  {reportingCount !== null ? `${reportingCount} active` : 'Pre-pilot baseline'}
                </p>
              </div>
              <div>
                <p className="text-[#6B6159]">Standards snapshot</p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#241E1C]">
                  {updatedLabel ?? 'CLSI M100 / EUCAST'}
                </p>
              </div>
            </div>
          </div>

          {/* Right column: Real interactive 47-county Kenya choropleth SVG */}
          <div className="lg:col-span-6 flex items-center">
            <KenyaGeoPreview />
          </div>
        </div>
      </div>
    </section>
  );
}
