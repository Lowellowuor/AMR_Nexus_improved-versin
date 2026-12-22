import React, { useEffect, useState } from 'react';
import { LineChart, Microscope, Shield, Stethoscope } from 'lucide-react';
import { WELCOME_CONTENT, type RoleSummary } from '@/src/pages/welcome/content';

const ROLE_ICONS: Record<RoleSummary['id'], React.ComponentType<{ className?: string }>> = {
  clinician: Stethoscope,
  laboratory: Microscope,
  analyst: LineChart,
  admin: Shield,
};

interface WhoUsesItSectionProps {
  externalRoleId?: RoleSummary['id'];
}

export function WhoUsesItSection({ externalRoleId }: WhoUsesItSectionProps) {
  const roles = WELCOME_CONTENT.whoUsesIt.roles;
  const [selectedRoleId, setSelectedRoleId] = useState<RoleSummary['id']>(roles[0].id);

  useEffect(() => {
    if (externalRoleId && roles.some((r) => r.id === externalRoleId)) {
      setSelectedRoleId(externalRoleId);
    }
  }, [externalRoleId, roles]);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? roles[0];
  const ActiveRoleIcon = ROLE_ICONS[selectedRole.id];

  return (
    <section
      id="who-uses-it"
      aria-labelledby="who-uses-it-heading"
      className="border-t border-[#EAE1D8] bg-[#FAF6F2]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-14 lg:py-18 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[#4E693F]">
              Role-separated access
            </p>
            <h2
              id="who-uses-it-heading"
              className="mt-2 font-editorial text-2xl sm:text-3xl font-bold tracking-[-0.015em] text-[#241E1C] [text-wrap:balance]"
            >
              {WELCOME_CONTENT.whoUsesIt.heading}
            </h2>
            <p className="mt-2.5 font-editorial-body text-sm sm:text-base text-[#4B413A] leading-relaxed">
              {WELCOME_CONTENT.whoUsesIt.subheading}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Platform user roles"
            className="flex flex-wrap items-center gap-1.5 shrink-0"
          >
            {roles.map((role) => {
              const active = role.id === selectedRole.id;
              const RoleIcon = ROLE_ICONS[role.id];
              return (
                <button
                  key={role.id}
                  type="button"
                  role="tab"
                  id={`role-tab-${role.id}`}
                  aria-selected={active}
                  aria-controls={`role-panel-${role.id}`}
                  onClick={() => setSelectedRoleId(role.id)}
                  className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#241E1C] text-[#FAF6F2]'
                      : 'bg-[#F4ECE4] text-[#3F3630] hover:bg-[#ECE8FC]'
                  }`}
                >
                  <RoleIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{role.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="tabpanel"
          id={`role-panel-${selectedRole.id}`}
          aria-labelledby={`role-tab-${selectedRole.id}`}
          className="p-7 sm:p-9 rounded-[28px] bg-[#ECE8FC] grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-full bg-white text-[#241E1C] flex items-center justify-center shrink-0">
                <ActiveRoleIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="font-mono text-[11px] font-semibold text-[#4C456E]">
                  {selectedRole.scope}
                </p>
                <h3 className="font-editorial text-xl font-bold text-[#241E1C]">
                  {selectedRole.title}
                </h3>
              </div>
            </div>
            <p className="font-editorial-body text-sm text-[#3F3A4D] leading-relaxed">
              {selectedRole.description}
            </p>
          </div>

          <div className="lg:col-span-7 border-t lg:border-t-0 lg:border-l border-[#D5CCF0] pt-5 lg:pt-0 lg:pl-7 space-y-3">
            <h4 className="font-mono text-[11px] font-semibold tracking-[0.05em] text-[#4C456E]">
              Clinical &amp; governance guardrails
            </h4>
            <ul className="space-y-3">
              {selectedRole.guardrails.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 font-editorial-body text-sm text-[#2E2940] leading-relaxed"
                >
                  <span
                    aria-hidden="true"
                    className="mt-2 h-2 w-2 rounded-full bg-[#CF572E] shrink-0"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
