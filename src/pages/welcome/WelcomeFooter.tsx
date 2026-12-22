import React from 'react';
import { Link } from 'react-router-dom';
import { WELCOME_CONTENT } from '@/src/pages/welcome/content';
import { WelcomeBrandMark } from '@/src/pages/welcome/WelcomeHeader';

export function WelcomeFooter() {
  return (
    <footer className="border-t border-[#E6DDD3] bg-[#F4ECE4]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5 text-[#241E1C]">
              <span className="font-editorial text-lg font-bold tracking-[-0.02em]">
                {WELCOME_CONTENT.brand.name}
              </span>
              <WelcomeBrandMark />
            </div>
            <p className="font-editorial-body text-xs sm:text-sm text-[#544A43] leading-relaxed max-w-sm">
              {WELCOME_CONTENT.brand.shortDescription}
            </p>
            <p className="text-xs text-[#6B6159]">
              Decision support only · Confirm with CLSI/EUCAST culture and AST.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-xs sm:text-sm">
            <h2 className="font-mono text-[11px] font-semibold tracking-[0.05em] text-[#6B6159]">
              Governance links
            </h2>
            <ul className="space-y-2">
              {WELCOME_CONTENT.footer.links.map((link) => (
                <li key={link.to}>
                  {link.external ? (
                    <a
                      href={link.to}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#3F3630] hover:text-[#CF572E] hover:underline whitespace-nowrap"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link
                      to={link.to}
                      className="text-[#3F3630] hover:text-[#CF572E] hover:underline whitespace-nowrap"
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2.5 text-xs sm:text-sm">
            <h2 className="font-mono text-[11px] font-semibold tracking-[0.05em] text-[#6B6159]">
              {WELCOME_CONTENT.footer.contactsHeading}
            </h2>
            <ul className="space-y-2">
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
          <p>Kenya Digital Health Act 2023 · DPA 2019 · No third-party trackers</p>
        </div>
      </div>
    </footer>
  );
}
