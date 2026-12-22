import React, { useEffect } from 'react';
import { PublicSubpageHeader } from '@/src/pages/welcome/PublicSubpageHeader';
import { WelcomeFooter } from '@/src/pages/welcome/WelcomeFooter';
import { WelcomeHeader } from '@/src/pages/welcome/WelcomeHeader';

export function PrivacyPage() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    document.title = 'Privacy & Data Protection Notice — AMR Nexus';
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6F2] text-[#241E1C] overflow-x-clip">
      <WelcomeHeader />

      <main id="main-content" className="flex-1 pb-16">
        <PublicSubpageHeader
          kicker="Ministry of Health, Republic of Kenya"
          title="Privacy & Data Protection Notice"
          description="Issued in accordance with the Kenya Data Protection Act, 2019 (No. 24 of 2019) and the Kenya Digital Health Act, 2023 (2025 Regulations)."
          accentTone="bg-[#E5F0EA]"
        />

        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-4">
          <article className="max-w-3xl rounded-[28px] bg-white border border-[#E6DDD3] p-7 sm:p-10 space-y-5">
            <h2 className="font-editorial text-xl font-bold text-[#241E1C]">
              1. Purpose, lawful basis &amp; ODPC/DPIA governance
            </h2>
            <p className="font-editorial-body text-sm text-[#3F3630] leading-relaxed">
              AMR Nexus supports national public-health surveillance, antimicrobial stewardship, and
              WHO GLASS reporting under the supervision of the Ministry of Health. Processing is
              governed by a Data Protection Impact Assessment (DPIA) aligned with Office of the Data
              Protection Commissioner (ODPC) guidelines and Kenya Digital Health Agency interoperability
              safeguards.
            </p>

            <h2 className="font-editorial text-xl font-bold text-[#241E1C] pt-2">
              2. Keyed HMAC-SHA256 pseudonymisation &amp; minimisation
            </h2>
            <p className="font-editorial-body text-sm text-[#3F3630] leading-relaxed">
              The platform does not collect or display patient names, national identification numbers,
              or contact details. Human clinical episodes are linked strictly using a server-keyed
              HMAC-SHA256 pseudonymous <code className="font-mono text-xs bg-[#F4ECE4] px-1.5 py-0.5 rounded">patient_id_hash</code>, and free-text
              notes run automated PII checks prior to submission. Offline IndexedDB queues are cleared
              automatically upon sign-out.
            </p>

            <h2 className="font-editorial text-xl font-bold text-[#241E1C] pt-2">
              3. Spatial geomasking &amp; small-cell suppression
            </h2>
            <p className="font-editorial-body text-sm text-[#3F3630] leading-relaxed">
              To prevent re-identification of small clinics, households, or private livestock farms,
              public/viewer displays suppress county or sub-group cells with fewer than 5 isolates
              (<code className="font-mono text-xs bg-[#F4ECE4] px-1.5 py-0.5 rounded">n &lt; 5</code>) and round human household and livestock farm
              coordinates to a <code className="font-mono text-xs bg-[#F4ECE4] px-1.5 py-0.5 rounded">0.05&deg;</code> (~5.5 km) spatial grid.
            </p>

            <h2 className="font-editorial text-xl font-bold text-[#241E1C] pt-2">
              4. Data subject and user rights
            </h2>
            <ul className="space-y-2.5 font-editorial-body text-sm text-[#3F3630]">
              <li className="flex items-start gap-2.5">
                <span aria-hidden="true" className="mt-2 h-2 w-2 rounded-full bg-[#D96B38] shrink-0" />
                <span>Right to be informed of how personal or operational user account data is processed.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span aria-hidden="true" className="mt-2 h-2 w-2 rounded-full bg-[#D96B38] shrink-0" />
                <span>Right of access to your account profile and activity data (available in Settings).</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span aria-hidden="true" className="mt-2 h-2 w-2 rounded-full bg-[#D96B38] shrink-0" />
                <span>Right to correction of inaccurate user account information via your administrator.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span aria-hidden="true" className="mt-2 h-2 w-2 rounded-full bg-[#D96B38] shrink-0" />
                <span>Right to request erasure or restriction where no overriding statutory public-health retention obligation applies.</span>
              </li>
            </ul>

            <h2 className="font-editorial text-xl font-bold text-[#241E1C] pt-2">
              5. Data Protection Officer contact
            </h2>
            <p className="font-editorial-body text-sm text-[#3F3630] leading-relaxed">
              For data protection inquiries, access requests, or incident reports under the Kenya Data
              Protection Act 2019, contact the Ministry of Health Data Protection Officer at{' '}
              <a
                href="mailto:dpo@health.go.ke"
                className="font-semibold text-[#4E693F] hover:text-[#CF572E] hover:underline"
              >
                dpo@health.go.ke
              </a>{' '}
              or Afya House, Cathedral Road, P.O. Box 30016-00100, Nairobi.
            </p>
          </article>
        </div>
      </main>

      <WelcomeFooter />
    </div>
  );
}
