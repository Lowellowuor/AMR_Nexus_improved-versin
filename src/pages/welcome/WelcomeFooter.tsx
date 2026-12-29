import React from 'react';
import { Link } from 'react-router-dom';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import { WelcomeBrandMark } from '@/src/pages/welcome/WelcomeHeader';

export function WelcomeFooter() {
  return (
    <footer className="border-t border-[#E6DDD3] bg-[#FAF6F2]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2 text-[#241E1C]">
              <WelcomeBrandMark size={26} />
              <span className="font-editorial text-base font-bold tracking-[-0.02em]">
                {WELCOME_CONTENT.brand.name}
              </span>
            </div>
            <p className="font-editorial-body text-sm text-[#4B413A] leading-relaxed max-w-sm">
              One Health antimicrobial resistance surveillance, laboratory quality monitoring, and
              stewardship reporting software designed for Kenyan health facilities.
            </p>
            <p className="text-xs text-[#6B6159]">
              Surveillance and decision support only. Confirm clinical prescribing with CLSI or
              EUCAST culture and susceptibility testing.
            </p>
          </div>

          <div className="md:col-span-3 space-y-3 text-sm">
            <h2 className="font-mono text-[11px] font-semibold tracking-[0.05em] text-[#6B6159]">
              Platform and documents
            </h2>
            <ul className="space-y-2 text-[#3F3630]">
              {WELCOME_CONTENT.footer.links.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className="hover:text-[#CF572E] hover:underline">
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <a
                  href="/downloads/AMR_Nexus_Executive_ML_Backend_Brief.pdf"
                  download
                  className="hover:text-[#CF572E] hover:underline"
                >
                  Executive Technical Brief (PDF)
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3 text-sm">
            <h2 className="font-mono text-[11px] font-semibold tracking-[0.05em] text-[#6B6159]">
              {WELCOME_CONTENT.footer.contactsHeading}
            </h2>
            <ul className="space-y-2 text-[#3F3630]">
              {WELCOME_CONTENT.footer.contacts.map((contact) => (
                <li key={contact.email} className="flex flex-wrap items-baseline gap-1.5">
                  <span className="text-[#6B6159]">{contact.label}:</span>
                  <a
                    href={`mailto:${contact.email}`}
                    className="font-mono text-xs text-[#4E693F] hover:text-[#CF572E] hover:underline"
                  >
                    {contact.email}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-[#DFD5CA] flex flex-wrap items-center justify-between gap-4 text-xs text-[#6B6159]">
          <p>{WELCOME_CONTENT.brand.copyrightLine}</p>
          <p>Boundaries: geoBoundaries (CC BY 4.0) · Kenya Digital Health Act 2023 · DPA 2019</p>
        </div>
      </div>
    </footer>
  );
}
