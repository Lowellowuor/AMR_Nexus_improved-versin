import type { ComponentType } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BellRing,
  BookOpen,
  ClipboardCheck,
  Cpu,
  Database,
  FileSpreadsheet,
  FileText,
  Flame,
  FlaskConical,
  GitCompare,
  Globe2,
  History,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Microscope,
  Network,
  Pill,
  Settings,
  ShieldCheck,
  TrendingUp,
  Upload,
  Users,
} from 'lucide-react';
import type { UserRole } from '@/src/types/auth';

export type NavGroupKey = 'Surveillance' | 'Clinical' | 'Operations' | 'Governance' | 'Admin';

export interface NavItemConfig {
  path: string;
  label: string;
  group: NavGroupKey;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  allowedRoles: UserRole[];
  shortcut?: string;
}

const ALL_ROLES: UserRole[] = ['admin', 'analyst', 'clinician', 'viewer'];
const CLINICAL_AND_ANALYST: UserRole[] = ['admin', 'analyst', 'clinician'];
const ANALYST_AND_ADMIN: UserRole[] = ['admin', 'analyst'];
const ADMIN_ONLY: UserRole[] = ['admin'];

export const NAV_GROUPS: NavGroupKey[] = [
  'Surveillance',
  'Clinical',
  'Operations',
  'Governance',
  'Admin',
];

export const NAV_ITEMS: NavItemConfig[] = [
  // Surveillance
  {
    path: '/dashboard',
    label: 'Dashboard',
    group: 'Surveillance',
    icon: LayoutDashboard,
    allowedRoles: ALL_ROLES,
    shortcut: 'g d',
  },
  {
    path: '/analytics',
    label: 'Analytics',
    group: 'Surveillance',
    icon: BarChart3,
    allowedRoles: ALL_ROLES,
    shortcut: 'g n',
  },
  {
    path: '/compare',
    label: 'Compare Scopes',
    group: 'Surveillance',
    icon: GitCompare,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/pathogen-explorer',
    label: 'Pathogen Explorer',
    group: 'Surveillance',
    icon: Microscope,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/antibiogram',
    label: 'CLSI Antibiograms',
    group: 'Surveillance',
    icon: FileSpreadsheet,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/hotspots',
    label: 'Hotspots',
    group: 'Surveillance',
    icon: Flame,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/one-health',
    label: 'One Health',
    group: 'Surveillance',
    icon: Globe2,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/ews-forecast',
    label: 'EWS Forecast',
    group: 'Surveillance',
    icon: TrendingUp,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/root-causes',
    label: 'Contributing Factors',
    group: 'Surveillance',
    icon: Network,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/amu-resistance',
    label: 'AMU & Resistance',
    group: 'Surveillance',
    icon: Pill,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/sampling-sites',
    label: 'Sampling Sites',
    group: 'Surveillance',
    icon: MapPin,
    allowedRoles: ALL_ROLES,
  },

  // Clinical
  {
    path: '/predict',
    label: 'Predict MDR',
    group: 'Clinical',
    icon: FlaskConical,
    allowedRoles: CLINICAL_AND_ANALYST,
    shortcut: 'g p',
  },
  {
    path: '/history',
    label: 'Prediction History',
    group: 'Clinical',
    icon: History,
    allowedRoles: ALL_ROLES,
    shortcut: 'g h',
  },
  {
    path: '/guidance',
    label: 'Clinical Guidance',
    group: 'Clinical',
    icon: BookOpen,
    allowedRoles: CLINICAL_AND_ANALYST,
  },
  {
    path: '/cases',
    label: 'Cases',
    group: 'Clinical',
    icon: ClipboardCheck,
    allowedRoles: CLINICAL_AND_ANALYST,
    shortcut: 'g c',
  },
  {
    path: '/lab-queue',
    label: 'Lab Queue',
    group: 'Clinical',
    icon: ListChecks,
    allowedRoles: CLINICAL_AND_ANALYST,
    shortcut: 'g l',
  },
  {
    path: '/data-quality',
    label: 'Data Quality',
    group: 'Clinical',
    icon: Database,
    allowedRoles: ANALYST_AND_ADMIN,
  },
  {
    path: '/bulk-import',
    label: 'Bulk Import',
    group: 'Clinical',
    icon: Upload,
    allowedRoles: CLINICAL_AND_ANALYST,
  },

  // Operations
  {
    path: '/alerts',
    label: 'Alerts',
    group: 'Operations',
    icon: AlertTriangle,
    allowedRoles: ALL_ROLES,
    shortcut: 'g a',
  },
  {
    path: '/actions',
    label: 'Action Tracker',
    group: 'Operations',
    icon: ClipboardCheck,
    allowedRoles: CLINICAL_AND_ANALYST,
  },
  {
    path: '/role-routing',
    label: 'Notification Routing',
    group: 'Operations',
    icon: BellRing,
    allowedRoles: ADMIN_ONLY,
  },
  {
    path: '/reports',
    label: 'Reports & GLASS',
    group: 'Operations',
    icon: FileText,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/activity',
    label: 'My Activity',
    group: 'Operations',
    icon: Activity,
    allowedRoles: ALL_ROLES,
  },

  // Governance
  {
    path: '/model-card',
    label: 'Model Health & Card',
    group: 'Governance',
    icon: Cpu,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/modelling',
    label: 'Modelling Approach',
    group: 'Governance',
    icon: BookOpen,
    allowedRoles: ALL_ROLES,
  },
  {
    path: '/settings',
    label: 'Settings',
    group: 'Governance',
    icon: Settings,
    allowedRoles: ALL_ROLES,
  },

  // Admin
  {
    path: '/admin/users',
    label: 'User Management',
    group: 'Admin',
    icon: Users,
    allowedRoles: ADMIN_ONLY,
  },
  {
    path: '/admin/audit',
    label: 'Audit Log',
    group: 'Admin',
    icon: ShieldCheck,
    allowedRoles: ADMIN_ONLY,
  },
  {
    path: '/admin/glass',
    label: 'GLASS Mapping',
    group: 'Admin',
    icon: FileSpreadsheet,
    allowedRoles: ADMIN_ONLY,
  },
];
