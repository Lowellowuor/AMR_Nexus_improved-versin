import { NAV_GROUPS, NAV_ITEMS, type NavGroupKey } from '@/src/config/navigation';
import type { UserRole } from '@/src/types/auth';

export type CapabilityAccessLevel = 'View' | 'Read + Write' | 'Read-only' | 'Full' | 'Export' | 'Restricted';

export interface CapabilityAccessRow {
  capability: string;
  admin: CapabilityAccessLevel;
  analyst: CapabilityAccessLevel;
  clinician: CapabilityAccessLevel;
  viewer: CapabilityAccessLevel;
}

export const CAPABILITY_ACCESS_MATRIX: CapabilityAccessRow[] = [
  {
    capability: 'Surveillance & Maps (10 views)',
    admin: 'View',
    analyst: 'View',
    clinician: 'View',
    viewer: 'View',
  },
  {
    capability: 'Prediction History & Alerts',
    admin: 'Read + Write',
    analyst: 'Read + Write',
    clinician: 'Read + Write',
    viewer: 'Read-only',
  },
  {
    capability: 'Predict MDR, Cases, Lab Queue',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Full',
    viewer: 'Restricted',
  },
  {
    capability: 'Clinical Guidance & Bulk Import',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Full',
    viewer: 'Restricted',
  },
  {
    capability: 'Action Tracker',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Full',
    viewer: 'Restricted',
  },
  {
    capability: 'Data Quality Audits',
    admin: 'Full',
    analyst: 'Full',
    clinician: 'Restricted',
    viewer: 'Restricted',
  },
  {
    capability: 'Reports & WHO GLASS Exports',
    admin: 'Export',
    analyst: 'Export',
    clinician: 'Export',
    viewer: 'Export',
  },
  {
    capability: 'Notification Routing & Admin',
    admin: 'Full',
    analyst: 'Restricted',
    clinician: 'Restricted',
    viewer: 'Restricted',
  },
];

export interface RoleAccessSpec {
  role: UserRole;
  title: string;
  scopeLabel: string;
  accessLevel: string;
  summary: string;
  canDo: string[];
  restrictedFrom: string[];
}

export const ROLE_ACCESS_SPECS: RoleAccessSpec[] = [
  {
    role: 'admin',
    title: 'Administrator',
    scopeLabel: 'National (All 47 Counties)',
    accessLevel: 'Full read, write & governance',
    summary:
      'Ministry of Health national administrator with unrestricted access across surveillance, clinical workflows, notification routing, user accounts, audit logs, and WHO GLASS mapping.',
    canDo: [
      'View all Surveillance, Clinical, Operations, Governance, and Admin modules',
      'Run MDR predictions, manage cases, confirm lab outcomes, and resolve alerts',
      'Manage users, assign roles/counties, inspect security audit logs, and edit GLASS mappings',
    ],
    restrictedFrom: ['No module restrictions'],
  },
  {
    role: 'analyst',
    title: 'Analyst',
    scopeLabel: 'National or County Surveillance Scope',
    accessLevel: 'Full surveillance, clinical & data quality',
    summary:
      'Epidemiology and surveillance data analyst with access to all surveillance analytics, data quality audits, forecasting, clinical queues, and official GLASS exports.',
    canDo: [
      'View all 10 Surveillance modules plus EWS Forecast, AMU, and Contributing Factors',
      'Access Data Quality audits, Bulk Import, Cases, Lab Queue, Predict MDR, and Action Tracker',
      'Annotate root-cause drivers, acknowledge/resolve alerts, and export CSV/PDF reports',
    ],
    restrictedFrom: [
      'User Management (/admin/users)',
      'Audit Log (/admin/audit)',
      'GLASS Mapping (/admin/glass)',
      'Notification Routing (/role-routing)',
    ],
  },
  {
    role: 'clinician',
    title: 'Clinician',
    scopeLabel: 'Assigned County / Facility Scope',
    accessLevel: 'Clinical workflows & county surveillance',
    summary:
      'Hospital or microbiology lab clinician focused on patient-level MDR risk stratification, case linkage, lab confirmation queues, and county clinical guidance.',
    canDo: [
      'Run Predict MDR, view Prediction History, and confirm final laboratory outcomes',
      'Manage Cases, Lab Queue, Clinical Guidance, Bulk Import, and county Action Tracker',
      'View surveillance dashboards, pathogen explorer, alerts, and reports for assigned county',
    ],
    restrictedFrom: [
      'Data Quality (/data-quality)',
      'Notification Routing (/role-routing)',
      'User Management (/admin/users)',
      'Audit Log (/admin/audit)',
      'GLASS Mapping (/admin/glass)',
    ],
  },
  {
    role: 'viewer',
    title: 'Viewer',
    scopeLabel: 'National Read-Only Observer',
    accessLevel: 'Read-only surveillance & reports',
    summary:
      'External partner or Ministry observer (e.g. WHO GLASS) with read-only visibility into aggregate surveillance, forecasts, history records, alerts, and official exports.',
    canDo: [
      'View all 10 Surveillance modules (Dashboard, Analytics, Compare, Map, Hotspots, Forecast)',
      'Inspect Prediction History, Alerts, Model Health, and download CSV/PDF reports',
      'Manage personal display preferences and password in Settings',
    ],
    restrictedFrom: [
      'Predict MDR, Clinical Guidance, Cases, Lab Queue, Bulk Import, Action Tracker',
      'Data Quality (/data-quality)',
      'Modifying lab outcomes, acknowledging/resolving alerts, or adding driver notes',
      'Notification Routing & all Admin modules (/admin/*)',
    ],
  },
];

export function getRoleAccessSpec(role: UserRole): RoleAccessSpec {
  return ROLE_ACCESS_SPECS.find((spec) => spec.role === role) ?? ROLE_ACCESS_SPECS[0];
}

export function getGroupedModulesForRole(role: UserRole): Array<{
  group: NavGroupKey;
  visible: string[];
  restricted: string[];
}> {
  return NAV_GROUPS.map((group) => {
    const items = NAV_ITEMS.filter((item) => item.group === group);
    return {
      group,
      visible: items.filter((i) => i.allowedRoles.includes(role)).map((i) => i.label),
      restricted: items.filter((i) => !i.allowedRoles.includes(role)).map((i) => i.label),
    };
  }).filter((entry) => entry.visible.length > 0 || entry.restricted.length > 0);
}
