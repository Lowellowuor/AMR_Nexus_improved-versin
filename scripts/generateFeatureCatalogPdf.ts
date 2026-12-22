import fs from 'node:fs';
import path from 'node:path';
import { jsPDF } from 'jspdf';

interface FeatureBullet {
  lead: string;
  body: string;
}

interface PageSpec {
  number: string;
  title: string;
  route: string;
  access: string;
  summary: string;
  features: FeatureBullet[];
}

interface GroupSpec {
  id: string;
  title: string;
  subtitle: string;
  pages: PageSpec[];
}

const GROUPS: GroupSpec[] = [
  {
    id: '00',
    title: 'Global Workspace Shell & Shared Drawers',
    subtitle: 'Cross-cutting navigation, offline synchronization, error containment, and inspection drawers available across authenticated views.',
    pages: [
      {
        number: '0.1',
        title: 'Authenticated Workspace Shell (AppShell)',
        route: 'All Authenticated Routes',
        access: 'Role-Filtered',
        summary: 'Persistent application chrome unifying navigation, quick search, PWA offline alerts, standards governance, and session security.',
        features: [
          { lead: 'Role-Filtered Navigation Sidebar', body: 'Grouped into Surveillance, Clinical, Operations, Governance, and Admin; collapsible desktop rail, slide-out mobile drawer, and county/role scope footer.' },
          { lead: 'Quick Navigation Search (/)', body: 'Fuzzy jump-to-page search across permitted modules with Enter navigation and keyboard shortcuts (g d, g n, g p, g h, g c, g l, g a).' },
          { lead: 'Top Bar Utilities', body: 'PWA Install trigger, Keyboard Shortcuts help modal (?), Dark/Light theme toggle, live Unread Alerts counter badge, and Account menu (Settings, Change Password, Sign out, Sign out everywhere).' },
          { lead: 'Offline Sync Banner', body: 'Live online/offline status strip tracking queued IndexedDB isolate and readiness records with automatic/manual replay.' },
          { lead: 'Standards Footer & Error Boundary', body: 'Displays active CLSI M100, EUCAST, CLSI M39, WHO BPPL, and WHO AWaRe editions, data-as-of UTC timestamp, reporting site count, and per-route error boundary.' },
        ],
      },
      {
        number: '0.2',
        title: 'County Surveillance Detail Drawer (RegionDetailDrawer)',
        route: 'Shared Map & Table Drawer',
        access: 'All Roles',
        summary: 'Deep-dive epidemiological inspector triggered from choropleth maps and county league tables.',
        features: [
          { lead: 'County KPI Strip', body: 'Shows data completeness %, reporting sub-counties count, MDR prevalence with 95% Wilson CI, delta vs. national (pp), and hotspot tier badge.' },
          { lead: 'Stratified Breakdowns', body: 'Top pathogens with Wilson CIs, One Health sector split, specimen split, and horizontal antibiotic-class resistance bars.' },
          { lead: 'Recent Isolates Link List', body: 'Lists up to 5 county isolates with MDR probability linking straight to /history?record=... for single-record review.' },
        ],
      },
      {
        number: '0.3',
        title: 'Sentinel Sampling Site Drawer (SamplingSiteDrawer)',
        route: 'Shared Site Inspector',
        access: 'View All · Edit Non-Viewer',
        summary: 'Facility-level readiness, supply chain, and heartbeat management drawer.',
        features: [
          { lead: 'Telemetry & Privacy Masking', body: 'Displays ~5.5 km (0.05 deg) geomasked coordinates, EQA proficiency status, 90-day isolates, live MDR %, AST completeness %, stale days (>= 30d alert), and active 14-day IPC cluster count.' },
          { lead: 'Inline Reagent & Media Editor', body: 'Operational / Low Stock / Stockout toggle, Blood/MacConkey/MH culture media checkbox, multi-select missing AST disks (9 agents), and lab lead notes (read-only for Viewer).' },
          { lead: 'Site Operations', body: 'Admin/Analyst controls to activate/deactivate sites, log manual heartbeat pings, pivot to County Drawer, or open Isolate History.' },
        ],
      },
    ],
  },
  {
    id: '01',
    title: 'Public, Authentication & Utility Pages',
    subtitle: 'Landing portal, RBAC onboarding, password policy enforcement, statutory privacy disclosures, and HTTP error views.',
    pages: [
      {
        number: '01',
        title: 'Welcome & Platform Overview',
        route: '/welcome',
        access: 'Public',
        summary: 'Editorial landing page presenting Kenya AMR Nexus standards, validation benchmarks, and clinical boundaries.',
        features: [
          { lead: 'Dynamic SEO & Schema.org', body: 'Injects OpenGraph, Twitter cards, canonical link, robots tag, and MoH Kenya WebApplication JSON-LD structured data.' },
          { lead: 'Hero & Trust Benchmark Strip', body: 'Microbiology laboratory imagery, Sign-in / Go-to-Dashboard CTA, and 4 benchmark cards (47 Counties, CLSI M100 Ed36 / EUCAST v16.1, UNGA >= 70% Access, 0.796 AUROC TRIPOD+AI).' },
          { lead: 'Capabilities & Standards Tabs', body: '6-card platform capabilities grid, 4-step closed-loop surveillance pipeline, and 5 interactive standard tabs (CLSI/EUCAST, M39 & AWaRe, BPPL & GLASS, TRIPOD+AI, Kenya Legal & Privacy).' },
          { lead: 'One Health, Roles & Safety', body: 'Human/Animal/Environment Tricycle pillars, 4 role workflow cards with guardrails, clinical disclaimer box, DPA 2019 summary, and MoH governance contacts.' },
        ],
      },
      {
        number: '02',
        title: 'Sign-In, Bootstrap & Role Access Inspector',
        route: '/login',
        access: 'Public',
        summary: 'Authentication gateway with initial administrator setup and live interactive permission verification.',
        features: [
          { lead: 'Utilities & Session Notice', body: 'Theme toggle, links to Welcome and Privacy pages, and automatic session-expiry notification banner.' },
          { lead: 'Initial Admin Bootstrap Mode', body: 'Automatically renders first-time MoH Administrator creation form when backend needs_setup is active, with optional bootstrap token and Zod 12-char password complexity rules.' },
          { lead: 'Standard Sign-In Flow', body: 'Email/password authentication handling server errors and forced password-change redirects.' },
          { lead: 'Interactive 4-Role Inspector', body: 'Segmented role tabs (Admin, Analyst, Clinician, Viewer) displaying scope badge, permitted vs. restricted lists, live sidebar module preview, and the 8-row Capability Access Matrix table.' },
        ],
      },
      {
        number: '03',
        title: 'Mandatory Password Change',
        route: '/force-password-change',
        access: 'Authenticated Gate',
        summary: 'Enforced security gate blocking workspace routes until temporary or expired credentials are rotated.',
        features: [
          { lead: 'Complexity Validation', body: 'Zod validation requiring >= 12 characters with uppercase, lowercase, digit, symbol, and exact password confirmation.' },
          { lead: 'Account Recovery Action', body: 'Updates user password in place and offers immediate Sign out.' },
        ],
      },
      {
        number: '04',
        title: 'Privacy & Data Protection Notice',
        route: '/privacy',
        access: 'Public',
        summary: 'Statutory transparency statement aligned with Kenya Data Protection Act 2019 and Digital Health Act 2023.',
        features: [
          { lead: 'Legal Basis & Pseudonymisation', body: 'Documents ODPC/DPIA basis, server-side keyed HMAC-SHA256 patient_id_hash tokens, client-side PII detectors, and automatic IndexedDB logout wiping.' },
          { lead: 'Disclosure & Subject Rights', body: 'Details 0.05 deg (~5.5 km) spatial geomasking, n < 5 small-cell suppression, CSV data export / deletion workflows, and MoH DPO contact (dpo@health.go.ke).' },
        ],
      },
      {
        number: '05',
        title: 'Forbidden (403) & Not Found (404)',
        route: '/forbidden · *',
        access: 'Public / Authenticated',
        summary: 'Graceful role-boundary and invalid-path handlers.',
        features: [
          { lead: 'HTTP 403 Access Restricted', body: 'Displays active user role alongside required route roles and provides one-click return to Dashboard.' },
          { lead: 'HTTP 404 Route Handler', body: 'Context-aware redirect returning authenticated users to /dashboard and anonymous users to /welcome.' },
        ],
      },
    ],
  },
  {
    id: '02',
    title: 'Surveillance & Epidemiological Analytics Pages',
    subtitle: 'Ten core monitoring views spanning national/county cockpits, analytics, antibiograms, hotspots, One Health, and EWS forecasting.',
    pages: [
      {
        number: '06',
        title: 'Surveillance Dashboard',
        route: '/dashboard · /dashboard/county/:countyId',
        access: 'All Roles',
        summary: 'Primary national and county-scoped surveillance cockpit with real-time operational telemetry.',
        features: [
          { lead: 'Cockpit Mode & Cohort Filters', body: 'National vs. County view switcher; filter bar for window (6m/30d/90d/180d), One Health sector, origin (Hospital > 2d vs. Community <= 2d), and CLSI M39 365-day first-isolate deduplication toggle.' },
          { lead: '4-KPI Executive Strip', body: 'Total Isolates (with completeness %), National/County MDR Prevalence (95% Wilson CI + delta), Testing Intensity (cultures/1k + blood culture rate), and Confirmed Lab Outcomes (with KHIS sync).' },
          { lead: '3-Card Operational Strip', body: '14-day IPC Ward Clusters link, Lab Verification Queue count (with SLA breaches & ML discrepancies), and Diagnostic Blind Spots / Stockouts.' },
          { lead: 'National Charts & Maps', body: 'WHO GLASS Priority Pathogens, WHO BPPL 2024 Critical/High phenotypes (CRAB, CRE, 3GC-R, CRPA, MRSA, FQ-R Salmonella), WHO AWaRe progress vs. >= 70% Access UNGA target, KenyaSurveillanceMap with time slider, Monthly MDR AreaChart, and Sector BarChart.' },
          { lead: 'County-Scoped 5-Tab View', body: 'Overview (sub-county burden & top 5 isolates), Coverage & Operations (field completeness, sector split, interventions), Geography (county map & sites), Alerts, and Trends (County vs. National LineChart).' },
        ],
      },
      {
        number: '07',
        title: 'Advanced Analytics',
        route: '/analytics',
        access: 'All Roles',
        summary: 'Deep epidemiological workspace with saved cohorts, Ridge EWS forecasting, risk attribution, and county league ranking.',
        features: [
          { lead: 'Saved Bookmarks & Multi-Exports', body: 'Preset cohorts (Human K. pneumoniae, Hospital Bloodstream, Community Urinary), custom localStorage cohort saving/deletion, plus JSON bundle, GLASS RIS CSV, and County Matrix CSV exports.' },
          { lead: 'FilterBar & 5-KPI Telemetry Strip', body: 'DateRangePicker, sector, county, pathogen, specimen, origin, and M39 dedup; displays Stratified Isolates, Cohort MDR CI, Median Testing Intensity, Median EB MDR %, and Hotspot counts.' },
          { lead: 'Tab 1 — Overview & EWS Forecast', body: 'ComposedChart plotting observed MDR % + 3-month Multivariate Ridge EWS forecast + upper bound + 40.7% / 44.0% baselines + ML driver weights; Antibiotic Class BarChart; clickable Specimen/Sector lists; KenyaSurveillanceMap.' },
          { lead: 'Tab 2 — County League & Heatmap', body: 'Searchable, tier-filterable, sortable County League Table (crude CI, EB rate, exceedance P, BH FDR q, cultures/1k, readiness alerts, Inspect & Scope buttons) + Pathogen x 9-Antibiotic Matrix (%R, n, < 30 caution).' },
          { lead: 'Tab 3 — BPPL, AWaRe & Risk Drivers', body: 'WHO BPPL 2024 Wilson CI table, AWaRe Exposure & UNGA 70% Gap with under-culturing alert, AMU vs. Resistance Spearman ScatterChart (5 pairings), and Mantel-Haenszel aOR + Levin PAF % risk driver cards.' },
          { lead: 'Tab 4 — Cohort Comparator & Funnel', body: 'Volume vs. MDR Burden Funnel ScatterChart (n=30, 40.7%, 44.0% reference lines) + inline County-vs-County or Period-vs-Period comparator with Newcombe 95% CI & MH aOR.' },
        ],
      },
      {
        number: '08',
        title: 'Cohort & Period Comparator',
        route: '/compare',
        access: 'All Roles',
        summary: 'Statistical head-to-head comparison engine with confounding adjustment and multiple-testing correction.',
        features: [
          { lead: 'Dual Comparison Modes', body: 'Switch between Counties/National (Cohort A vs. B) and Time Periods (Period A vs. B) across sector, origin, and M39 deduplication filters.' },
          { lead: 'Epidemiological Guardrails', body: 'Automatic banners for Diagnostic Blind Spots, minimum sample n < 30, and testing intensity skew between cohorts.' },
          { lead: 'Newcombe CI & MH Adjusted OR', body: 'Headline pp difference with Newcombe 95% CI, p-value, statistical distinguishability badge, DeltaPill, and side-by-side cohort cards with Mantel-Haenszel sector-adjusted OR.' },
          { lead: 'Class Deltas & AWaRe Share', body: 'Antibiotic-class resistance delta table with Benjamini-Hochberg FDR q-values (* significance), side-by-side BarChart, and WHO AWaRe Access share comparison.' },
        ],
      },
      {
        number: '09',
        title: 'Pathogen Explorer',
        route: '/pathogens',
        access: 'All Roles',
        summary: 'Organism-focused resistance profiling, trend tracking, and individual isolate drill-down.',
        features: [
          { lead: 'Pathogen Header & Shortcuts', body: 'Pathogen dropdown, CLSI M39 deduplication toggle, WHO BPPL 2024 priority tier badges, and direct link to Treatment Guidance.' },
          { lead: '5 Explorer Tabs', body: 'Overview (AWaRe breakdown & top counties), Resistance & Antibiogram (S/I/R % + 95% Wilson CI table), Geography (scoped KenyaSurveillanceMap + drawer), Trends & Mechanisms (6-month MDR & ESBL/CRE LineCharts), and Recent clickable isolates.' },
        ],
      },
      {
        number: '10',
        title: 'Cumulative Antibiogram & AWaRe Scorecard',
        route: '/antibiogram',
        access: 'All Roles',
        summary: 'CLSI M39-compliant susceptibility matrix and facility antimicrobial stewardship scorecard.',
        features: [
          { lead: '8-Control Stratification Bar', body: 'Filter by county, sector, facility, ward, specimen, origin, Selective Cascade Tier (All, 1st-Line Access, 2nd-Line Watch, Reserve), plus Human Diagnostic-Only and M39 365-day dedup checkboxes.' },
          { lead: 'Bias & Deduplication Telemetry', body: 'Stockout warning banner, unlinkable patient ID fallback alert, and 4 KPIs (Raw, Deduplicated, Repeat Removed, Labs >= 70% Access).' },
          { lead: 'CLSI M39 Matrix & AWaRe Table', body: 'Color-coded %S matrix (>= 80%, 50-79%, < 50%, R* intrinsic resistance) with < 30 badges, 95% Wilson CIs, pp deltas, and ! stockout indicators; Facility AWaRe scorecard flagging Reserve spikes and UNGA >= 70% compliance.' },
        ],
      },
      {
        number: '11',
        title: 'Spatial & Statistical Hotspots',
        route: '/hotspots',
        access: 'View All · Action Non-Viewer',
        summary: 'Geospatial hotspot detection combining Empirical Bayes shrinkage with Benjamini-Hochberg FDR control.',
        features: [
          { lead: 'Mechanism Filters & Spatial Map', body: 'Filter by pathogen, resistance mechanism (All, ESBL, CRE, FQR), and origin; synchronized KenyaSurveillanceMap and RegionDetailDrawer.' },
          { lead: 'EB & BH FDR Hotspot Cards', body: 'County cards enforcing n < 5 small-cell suppression, displaying Wilson CIs, DeltaPill, EB-shrunk rate, FDR q-value, cultures/1k, stockout/blind-spot badges, and Launch Action trigger (hidden for Viewer).' },
        ],
      },
      {
        number: '12',
        title: 'One Health Surveillance',
        route: '/one-health',
        access: 'All Roles',
        summary: 'Tripartite human, veterinary, and environmental AMR monitoring aligned with WHO Tricycle.',
        features: [
          { lead: 'Breakpoint Separation Guardrail', body: 'Explicitly separates Human breakpoints (CLSI M100 / EUCAST) from Animal/Environment cut-offs (CLSI VET01 / ECOFF) with non-causal co-occurrence warning.' },
          { lead: '3 Pillar Summaries & Trends', body: 'Human, Animal, and Environment cards, multi-sector monthly MDR LineChart, Cross-Pillar Drug Class Overlap table (%R vs. %NWT/R), WHO E. coli Tricycle Sentinel panel, and cross-pillar signals.' },
        ],
      },
      {
        number: '13',
        title: 'Early Warning System (EWS) Forecast',
        route: '/ews',
        access: 'View All · Trigger Non-Viewer',
        summary: 'Rolling-backtested 3-month MDR trajectory forecasting with exceedance intervention triggers.',
        features: [
          { lead: 'Scope & Backtest Metrics', body: 'County and pathogen filters with slope badge (pp/month), plus 3 rolling backtest KPIs (3m MAE, median lead time, false-alert rate).' },
          { lead: 'Ridge Drivers & Forecast Chart', body: 'Multivariate Ridge Regression feature coefficients grid, ComposedChart with observed MDR %, dashed 3-month forecast, 95% prediction interval band, and >= 44.0% threshold interpretation box.' },
          { lead: 'Exceedance Counties Action Grid', body: 'Lists Persistent/Emerging counties (>= 44%) with owner, recommended intervention, and Trigger Action button (hidden for Viewer).' },
        ],
      },
      {
        number: '14',
        title: 'Epidemiological Root Causes',
        route: '/root-causes',
        access: 'View All · Annotate Non-Viewer',
        summary: 'Confounding-adjusted causal risk factor analysis across clinical, host, and environmental exposures.',
        features: [
          { lead: 'Adjusted Risk Driver Cards', body: 'Sector and pathogen filters; cards show Mantel-Haenszel aOR + 95% CI, Levin PAF %, DeltaPill, missingness %, exposed vs. unexposed MDR rates (Wilson CIs), and confounding notes.' },
          { lead: 'Collaborative Annotations', body: 'Appendable analyst annotations per driver and Predict MDR shortcut (write/navigation restricted for Viewer).' },
        ],
      },
      {
        number: '15',
        title: 'AMU vs. Resistance Ecological Correlation',
        route: '/amu',
        access: 'All Roles',
        summary: 'Tracks antimicrobial consumption (DDD/1,000) against phenotypic resistance and quarterly lag effects.',
        features: [
          { lead: '4-Control Filter & Guardrail', body: 'Drug-pathogen/lag selector (including -1Q lag), sector, county, and window filters, plus under-culturing bias alert banner.' },
          { lead: '4 Stewardship KPIs & Scatter', body: 'Pharmacy Access %, Watch %, Reserve %, and DDD vs. AST proxy gap; ScatterChart with Spearman rho + 95% CI (n >= 3 guard) and WHO AWaRe facility scorecard.' },
        ],
      },
      {
        number: '16',
        title: 'Sentinel Sampling Sites Registry',
        route: '/sites',
        access: 'View All · Manage Admin/Analyst',
        summary: 'Network inventory, One Health coverage gap audit, and reagent readiness triage across Kenyan sentinels.',
        features: [
          { lead: 'Health Strip, Filters & Offline Sync', body: '5-KPI Sentinel Health Strip (Total, Operational %, Stock/Media issues, Silent >= 30d, EQA Pass %), 5-filter bar, offline sync indicator, Export Registry CSV, and Register Sentinel Site modal (Admin/Analyst).' },
          { lead: '3 Operational Tabs', body: 'Map & Site Registry (sector markers + sortable DataTable + SamplingSiteDrawer), One Health Coverage Gaps (sector capacity chart + Tripartite audit with one-click prefilled + Add Site), and Reagent & Silent-Site Triage.' },
        ],
      },
    ],
  },
  {
    id: '03',
    title: 'Clinical Decision Support & Data Ingestion Pages',
    subtitle: 'Point-of-care MDR triage, empirical regimen ranking, and automated LIS/WHONET/FHIR/KHIS data pipelines (restricted for Viewer).',
    pages: [
      {
        number: '17',
        title: 'Isolate MDR Risk Prediction',
        route: '/predict',
        access: 'Admin, Analyst, Clinician',
        summary: 'Dual-mode clinical intake supporting Pre-Culture Empiric risk scoring and Post-AST laboratory verification.',
        features: [
          { lead: 'Dual Workflow & AST Modes', body: 'Switch between Post-AST Lab Bench (Single Agent or Multi-Drug Panel with Magiorakos >= 3-class live preview and pathogen presets) and Pre-Culture Empiric (with live Local CLSI M39 Antibiogram guide).' },
          { lead: 'Automated Breakpoint & Expert Rules', body: 'Live CLSI M100 Ed36 / EUCAST v16.1 S/I/R calculation from MIC or disk zone (mm), one-click Auto S/I/R apply, intrinsic resistance alerts, CLSI VET01 / ECOFF non-human banner, and auto-derived > 2d hospital origin.' },
          { lead: 'Host Context, GPS & DPA Guards', body: 'Strict pseudonymous patient_id_hash validation, conditional Human/Animal/Environment fields, Prospective Colonization & 14-Day Ward Cluster lookup (one-click ESBL/CRE flag import), GPS capture, live PII text detector, and IndexedDB offline queue.' },
          { lead: 'ML Output & Explainability Panels', body: 'Deterministic phenotype & WHO BPPL 2024 badges alongside Pre-AST Empiric Risk %, syndrome-specific threshold, 90% Split-Conformal set (with automated abstention alert), Isolation Forest OOD anomaly drivers, Personalized WISCA P(S|X) grid, TreeSHAP BarChart, PDF export, and Send to Lab Queue.' },
        ],
      },
      {
        number: '18',
        title: 'Empirical Treatment Guidance',
        route: '/guidance',
        access: 'Admin, Analyst, Clinician',
        summary: 'County-antibiogram and WISCA-grounded empirical therapy selection with clinical safety exclusions.',
        features: [
          { lead: 'Patient & Syndrome Parameters', body: 'Syndrome, target pathogen, specimen site (PK/PD), county scope, ESBL/carbapenemase screens, age, prior 90d antibiotics, and 4 safety checkboxes (eGFR < 30, pregnancy/lactation, penicillin anaphylaxis, fluoroquinolone intolerance), plus Print guidance.' },
          { lead: 'Recommended Regimen & Guardrails', body: 'Primary drug with WHO AWaRe tier, escalation note, paired Pre-AST MDR risk %, cost cutoff, Split-Conformal set, PK/PD & mechanism exclusion banner, and county stockout warnings.' },
          { lead: 'County & National Rankings', body: 'County Antibiogram table (Local %S, WISCA %S, Tested n, < 30 caution, clinical note) and National Susceptibility Ranking with 95% Wilson CIs and ESBL cross-resistance alerts.' },
        ],
      },
      {
        number: '19',
        title: 'Bulk Import, WHONET, HL7 FHIR & DHIS2',
        route: '/import',
        access: 'Admin, Analyst, Clinician',
        summary: 'Multi-protocol batch laboratory ingestion and national KHIS / DHIS2 reporting synchronization.',
        features: [
          { lead: 'Tab 1 — CSV Bulk Import', body: 'File upload/editor with row validation, automatic drug class & origin inference, live CLSI pre-flight flags, downloadable error CSV, and valid-row batch commit.' },
          { lead: 'Tab 2 — WHONET Export', body: 'Native CSV/TSV parser (CRO_NM, MEM_ND10, ORGANISM, SPEC_TYPE) with Pre-Flight Dry-Run preview (parsed count, CLSI flags, unmapped terminology suggestions).' },
          { lead: 'Tab 3 — HL7 FHIR R4 Bundle', body: 'Ingests Bundle, DiagnosticReport, and Observation JSON payloads from VITEK 2 / BD Phoenix middleware with Dry-Run verification.' },
          { lead: 'Tab 4 — KHIS / DHIS2 Sync & Log', body: 'Generates KE_MOH_AMR_GLASS_MONTHLY indicator payloads by YYYYMM period & county, exports JSON, pushes to KHIS (Admin/Analyst), and shows Sync Audit History.' },
        ],
      },
    ],
  },
  {
    id: '04',
    title: 'Operations, Case Linkage & Response Pages',
    subtitle: 'Closed-loop laboratory verification, case/IPC outbreak dossiers, alert SLA triage, and intervention playbooks.',
    pages: [
      {
        number: '20',
        title: 'Prediction History',
        route: '/history',
        access: 'Read+Write · Read-Only Viewer',
        summary: 'Searchable longitudinal repository of every submitted isolate, AST panel, ML explanation, and confirmation record.',
        features: [
          { lead: 'Filters, Presets & Deep Links', body: 'Filtered MDR 95% Wilson CI badge, Saved preset (Human MDR+), CopyLinkButton, and 7 filters (search, county, sector, MDR flag, Magiorakos profile, Post-AST vs. Empiric workflow, CLSI Flagged).' },
          { lead: 'Table & Inspection Drawer', body: 'Sortable DataTable with compact/comfortable density, CLSI & BPPL badges; deep-linked Drawer (?record=...) showing multi-drug AST panel, SHAP summary, lab audit trail, PDF download, and Lab Queue / outcome confirmation controls (hidden for Viewer).' },
        ],
      },
      {
        number: '21',
        title: 'Lab Verification Queue',
        route: '/lab-queue',
        access: 'Admin, Analyst, Clinician',
        summary: 'Microbiology bench triage queue for CLSI rule flags, borderline empiric scores, and SLA compliance.',
        features: [
          { lead: 'SLA Telemetry & Bulk Actions', body: 'Check SLA breaches trigger, Bulk Confirm multi-select action, 4 workload KPIs (Pending, SLA Breached/Escalated, ML Discrepancies, Completed), and status/routing-reason FilterBar.' },
          { lead: 'Interactive Lab Confirmation Modal', body: 'Editable multi-drug AST panel (add/remove agents, S/I/R, MIC, disk zone), live Magiorakos MDR/XDR/PDR calculator, live CLSI/EUCAST critical alerts with mandatory manual override checkbox, and ML discrepancy capture.' },
        ],
      },
      {
        number: '22',
        title: 'Patient Episodes & IPC Outbreak Dossiers',
        route: '/cases',
        access: 'Admin, Analyst, Clinician',
        summary: 'Directory uniting individual patient trajectories and 14-day hospital outbreak clusters.',
        features: [
          { lead: 'Episode Segmentation & Export', body: '3 tabs (All Cases, Patient Episodes, IPC Outbreak Dossiers), search and validation filters, CSV export, and clickable routing to Case Detail.' },
        ],
      },
      {
        number: '23',
        title: 'Case & IPC Outbreak Dossier Detail',
        route: '/cases/:caseId',
        access: 'Admin, Analyst, Clinician',
        summary: 'Unified longitudinal case dossier with WHO IPC containment checklist and ward transmission swimlane.',
        features: [
          { lead: 'Case Lifecycle Actions', body: 'Print, PDF export, Merge Cases modal, Split Selected Isolates modal, and Close/Reopen case workflow.' },
          { lead: 'IPC Containment & Swimlane', body: '5-step interactive WHO IPC Containment Bundle checklist with completion progress bar + Ward Patient & Isolate Swimlane visualizing 14-day cross-patient transmission.' },
          { lead: 'Audit & PII-Protected Notes', body: 'Per-case antibiogram table, chronological Event Timeline, linked isolates/alerts/actions/sites, and append-only clinical notes guarded by real-time DPA 2019 PII detection.' },
        ],
      },
      {
        number: '24',
        title: 'Surveillance Alerts',
        route: '/alerts',
        access: 'Read+Write · Read-Only Viewer',
        summary: 'Automated outbreak, exceedance, and threshold alert inbox with precision metrics and SLA tracking.',
        features: [
          { lead: 'Cluster Scan & Focus Controls', body: '14-Day Ward Clusters banner linking to IPC dossiers, Scan IPC Ward Clusters & Simulate Live Alert triggers (non-Viewer), and Critical Unresolved focus banner.' },
          { lead: '6 Precision KPIs & Bulk Ack', body: 'Total, Critical Unresolved, SLA Breached, Escalated, Alert Precision %, Median Ack/Resolve Hours; 4 status tabs + severity/type FilterBar; bulk acknowledge confirmation modal.' },
          { lead: 'Alert Detail Drawer', body: 'Displays telemetry and linked isolate/county; Assign to me, Acknowledge, Launch Action Playbook, and Mark Resolved with mandatory closure classification and notes (read-only for Viewer).' },
        ],
      },
      {
        number: '25',
        title: 'Intervention Action Tracker',
        route: '/actions',
        access: 'Admin, Analyst, Clinician',
        summary: 'Structured antimicrobial stewardship and IPC response playbook manager.',
        features: [
          { lead: 'Playbook Creation & KPIs', body: '3 KPIs (Total, Completed, SLA Breached) and New Action Playbook modal (title, alert class, county, assignee, due date, line-by-line steps).' },
          { lead: 'Interactive Step Execution', body: 'Checkable playbook steps auto-transitioning status to in_progress, Mark Completed, inline owner reassignment, and inline blocker notes.' },
        ],
      },
    ],
  },
  {
    id: '05',
    title: 'Governance, Reporting & Documentation Pages',
    subtitle: 'Data completeness and reagent readiness audits, formatted statutory reports, activity tracking, and modelling guides.',
    pages: [
      {
        number: '26',
        title: 'Data Quality & Lab Reagent Readiness',
        route: '/data-quality',
        access: 'Admin, Analyst',
        summary: 'Monitors surveillance field completeness, CLSI anomalies, and laboratory supply continuity.',
        features: [
          { lead: '4 Quality KPIs & Continuity Chart', body: 'Overall Completeness %, Empty sir_result %, CLSI Flag Rate %, Estimated Missed Screens (30d), Diagnostic Denominator Guardrail banner, and 6-Month Lab Reagent Continuity stacked BarChart.' },
          { lead: 'Monthly Reagent Check-In & Register', body: 'Field/County completeness bars plus monthly facility check-in form (Operational/Low Stock/Stockout, missing AST disks, blood/agar media checkbox, notes) updating the Facility Reagent Register.' },
        ],
      },
      {
        number: '27',
        title: 'National & County Reports',
        route: '/reports',
        access: 'Export All · Snapshot Non-Viewer',
        summary: 'Standardized surveillance, AWaRe policy, county executive, and One Health report generator.',
        features: [
          { lead: '4 Governed Templates & Exports', body: 'Monthly National AMR, Quarterly Policy & AWaRe Brief, County Executive Scorecard, and One Health Tricycle Dossier; County filter, Print, Export CSV, Save Snapshot (non-Viewer), and Export PDF.' },
          { lead: 'Live Preview & Snapshot Archive', body: 'Headline metrics grid, key surveillance findings, WHO GLASS priority pathogens table, and Archived Report Snapshots with one-click PDF re-download.' },
        ],
      },
      {
        number: '28',
        title: 'Personal Activity Log',
        route: '/activity',
        access: 'All Roles',
        summary: 'Self-service transparency view of the signed-in user\'s recorded platform actions.',
        features: [
          { lead: 'Identity & Event Feed', body: 'Displays active user profile metadata and chronological audit log of actions, accessed resources, and timestamps.' },
        ],
      },
      {
        number: '29',
        title: 'Modelling Methodology Guide',
        route: '/modelling',
        access: 'All Roles',
        summary: 'Clinical reference explaining model scope, calibration, uncertainty abstention, and fallback safeguards.',
        features: [
          { lead: 'Technical & Clinical Boundaries', body: 'Documents Pre-AST vs. Post-AST separation, amr-xgb-empiric-ke-v4.1 + 6 WISCA models, TreeSHAP, syndrome thresholds (0.28-0.55), 90% Split-Conformal abstention, Isolation Forest OOD, IPW verification bias control, and rule-based fallback.' },
        ],
      },
    ],
  },
  {
    id: '06',
    title: 'Administration, Settings & ML Governance Pages',
    subtitle: 'TRIPOD+AI model lifecycle management, alert routing, RBAC user administration, immutable audit logs, and WHO GLASS terminology.',
    pages: [
      {
        number: '30',
        title: 'Model Card & Live Model Health',
        route: '/model-card',
        access: 'View All · Train/Promote Admin',
        summary: 'TRIPOD+AI (BMJ 2024) & PROBAST+AI model card with live fairness, drift, net benefit, and Champion/Challenger MLOps.',
        features: [
          { lead: 'Metadata & Live Confirmed KPIs', body: 'Active model ID, AUROC + 95% CI, IPW AUROC, Spatial CV AUROC, Calibration Slope, ECE, 90% Conformal coverage, Verification Bias note, and 5 live KPIs (Accuracy, Sensitivity, Specificity, PPV, NPV).' },
          { lead: 'Calibration, Drift & Decision Curve', body: 'Holdout Calibration LineChart, 5-Dimension Feature Drift (PSI) monitor, Decision-Curve Analysis Net Benefit LineChart vs. Treat All/None, and Live Sector Fairness table.' },
          { lead: 'Architecture, Equity & WISCA', body: 'XGBoost hyperparameters grid, Split-Gain importance bars, TRIPOD+AI Holdout Subgroup Fairness Audit table, 6 Per-Agent WISCA P(S|X) metrics, and Syndrome Asymmetric Cost Thresholds (FN:FP ratios).' },
          { lead: 'Discrepancy Audit & Challenger Gate', body: 'Confirmed ML-vs-Lab mismatches linking to /history, Concept Drift P(Y|X) delta, High-Error Clinical Slices table, retraining readiness bar, Champion vs. Challenger table, automated Promotion Gates, and Train/Promote Challenger actions (Admin).' },
        ],
      },
      {
        number: '31',
        title: 'Role Notification Routing',
        route: '/admin/routing',
        access: 'Admin Only',
        summary: 'Multi-channel alert delivery policy matrix and simulation console.',
        features: [
          { lead: 'Channel Matrix & Quiet Hours', body: '4 Channel Health cards (In-App, Email, SMS, Desktop), editable 4-Role x 4-Channel severity threshold matrix (Low+, Medium+, High+, Critical only, Off), Quiet Hours policy editor, and Routing Simulator with Send Test Notification.' },
        ],
      },
      {
        number: '32',
        title: 'User Management',
        route: '/admin/users',
        access: 'Admin Only',
        summary: 'RBAC directory and secure credential lifecycle management.',
        features: [
          { lead: 'Directory & Audited Actions', body: 'Inline role reassignment (admin/analyst/clinician/viewer), county scope display, Active/Disabled status badges, Reset Password, and Enable/Disable confirmation modal.' },
          { lead: 'User Provisioning Modal', body: 'Create user with email, full name, role, county scope, and manual or CSPRNG 16-char temporary password shown in a one-time Copy banner with mandatory first-login rotation.' },
        ],
      },
      {
        number: '33',
        title: 'Security Audit Log',
        route: '/admin/audit',
        access: 'Admin Only',
        summary: 'Immutable compliance log of authentication, clinical edits, exports, and privilege changes.',
        features: [
          { lead: 'KPIs, Filters & Immutable Log', body: '3 KPIs (Total, Successful, Denied/Failed), search + result FilterBar, and sortable DataTable recording timestamp, actor email/role/IP, action, resource, and outcome badge.' },
        ],
      },
      {
        number: '34',
        title: 'WHO GLASS Reference Mapping',
        route: '/admin/glass',
        access: 'Admin Only',
        summary: 'Controlled vocabulary governance mapping local strings to SNOMED CT, LOINC, WHO ATC, and WHO GLASS.',
        features: [
          { lead: 'Coverage & Auto-Discovery', body: 'Reference mapping coverage % bar, Download CSV with coverage header, and Unmapped Terms Auto-Discovery scanning live isolates with suggested codes and one-click prefilled Map with Suggestion modal.' },
          { lead: 'Catalog Governance', body: 'Gap warning banner, Add Mapping modal (field, local value, code, label, terminology system, version), and rule deletion.' },
        ],
      },
      {
        number: '35',
        title: 'Account & Preferences Settings',
        route: '/settings',
        access: 'All Roles',
        summary: 'Personal accessibility preferences, password rotation, role transparency, and Kenya DPA 2019 rights.',
        features: [
          { lead: 'Display, Security & Matrix', body: 'Theme (Dark/Light), Table Density (Comfortable/Compact), Reduced Motion, minimum email alert severity, self-service password change, and live 4-Role Capability Access Matrix highlighting active role.' },
          { lead: 'Kenya DPA 2019 Rights', body: 'One-click Download My Data (CSV) bundle (profile + personal audit history) and Request Account Deletion modal routed to the MoH Data Protection Officer.' },
        ],
      },
    ],
  },
];

const RBAC_MATRIX: Array<[string, string, string, string, string]> = [
  ['Surveillance & Maps (10 views)', 'View', 'View', 'View', 'View'],
  ['Prediction History & Alerts', 'Read + Write', 'Read + Write', 'Read + Write', 'Read-only'],
  ['Predict MDR, Cases, Lab Queue', 'Full', 'Full', 'Full', 'Restricted'],
  ['Clinical Guidance & Bulk Import', 'Full', 'Full', 'Full', 'Restricted'],
  ['Action Tracker', 'Full', 'Full', 'Full', 'Restricted'],
  ['Data Quality Audits', 'Full', 'Full', 'Restricted', 'Restricted'],
  ['Reports & WHO GLASS Exports', 'Export', 'Export', 'Export', 'Export'],
  ['Notification Routing & Admin', 'Full', 'Restricted', 'Restricted', 'Restricted'],
];

/**
 * Ensures text uses WinAnsi/Latin-1 safe characters for jsPDF's standard Helvetica font
 * so zero missing glyphs or corrupted characters appear in any PDF viewer.
 */
function pdfSafe(input: string): string {
  return input
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2192/g, '->')
    .replace(/\u03C1/g, 'rho')
    .replace(/\u03BB/g, 'lambda')
    .replace(/\u03B3/g, 'gamma')
    .replace(/\u03B7/g, 'eta')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"');
}

type Rgb = [number, number, number];

const COLORS = {
  navy: [15, 23, 42] as Rgb,
  teal: [13, 148, 136] as Rgb,
  tealDark: [15, 118, 110] as Rgb,
  tealSurface: [240, 253, 250] as Rgb,
  tealBorder: [153, 246, 228] as Rgb,
  slate: [51, 65, 85] as Rgb,
  muted: [100, 116, 139] as Rgb,
  border: [226, 232, 240] as Rgb,
  cardBg: [248, 250, 252] as Rgb,
  white: [255, 255, 255] as Rgb,
  amberBg: [255, 251, 235] as Rgb,
  amberBorder: [252, 211, 77] as Rgb,
  amberText: [146, 64, 14] as Rgb,
};

function generatePdf(outputPath: string): { pages: number; bytes: number } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297
  const margin = 15;
  const contentW = pageW - margin * 2; // 180
  const headerBottomY = 18;
  const maxContentY = pageH - 17; // leaves clean footer zone
  let y = margin;
  let currentGroupLabel = 'Overview & Role Matrix';

  const setColor = (rgb: Rgb) => doc.setTextColor(rgb[0], rgb[1], rgb[2]);
  const setFill = (rgb: Rgb) => doc.setFillColor(rgb[0], rgb[1], rgb[2]);
  const setDraw = (rgb: Rgb) => doc.setDrawColor(rgb[0], rgb[1], rgb[2]);

  const drawRunningHeader = (groupLabel: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    setColor(COLORS.tealDark);
    doc.text(pdfSafe('AMR NEXUS · KENYA NATIONAL AMR SURVEILLANCE'), margin, 11);

    doc.setFont('helvetica', 'normal');
    setColor(COLORS.muted);
    doc.text(pdfSafe(groupLabel), pageW - margin, 11, { align: 'right' });

    setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(margin, 13.5, pageW - margin, 13.5);
  };

  const addContentPage = (groupLabel?: string) => {
    if (groupLabel) currentGroupLabel = groupLabel;
    doc.addPage();
    drawRunningHeader(currentGroupLabel);
    y = headerBottomY;
  };

  const ensureSpace = (neededMm: number, groupLabel?: string) => {
    if (y + neededMm > maxContentY) {
      addContentPage(groupLabel);
    }
  };

  // ============================================================
  // COVER / EXECUTIVE OVERVIEW PAGE (Page 1)
  // ============================================================
  setFill(COLORS.navy);
  doc.rect(0, 0, pageW, 44, 'F');

  // Teal accent bar along bottom of cover banner
  setFill(COLORS.teal);
  doc.rect(0, 44, pageW, 1.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  setColor(COLORS.tealBorder);
  doc.text(pdfSafe('REPUBLIC OF KENYA · MINISTRY OF HEALTH SUPERVISION'), margin, 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  setColor(COLORS.white);
  doc.text('AMR Nexus', margin, 25);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  setColor([203, 213, 225]);
  doc.text(pdfSafe('Complete Platform Feature Specification & Page-by-Page Inventory'), margin, 33.5);

  y = 53;

  // Metadata Summary Strip (4 boxes)
  const metaItems: Array<[string, string]> = [
    ['SCOPE', '35 Pages + 3 Shared Shells'],
    ['STANDARDS', 'CLSI M100 Ed36 · EUCAST v16.1'],
    ['GOVERNANCE', 'WHO GLASS · AWaRe · TRIPOD+AI'],
    ['PRIVACY', 'Kenya DPA 2019 · DHA 2023'],
  ];
  const cardW = (contentW - 9) / 4;
  metaItems.forEach(([k, v], i) => {
    const cx = margin + i * (cardW + 3);
    setFill(COLORS.cardBg);
    setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, y, cardW, 14, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    setColor(COLORS.tealDark);
    doc.text(k, cx + 2.5, y + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    setColor(COLORS.navy);
    const valLines = doc.splitTextToSize(pdfSafe(v), cardW - 5);
    doc.text(valLines, cx + 2.5, y + 10.2);
  });
  y += 19;

  // Executive Purpose Box
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const execText = pdfSafe(
    'AMR Nexus unifies One Health antimicrobial resistance surveillance across human hospitals, veterinary laboratories, and environmental waterways in Kenya. The platform strictly separates deterministic laboratory breakpoint rules (CLSI M100 36th Ed., EUCAST v16.1, Magiorakos MDR/XDR/PDR, WHO BPPL 2024) from pre-AST statistical empiric MDR risk scoring (XGBoost, WISCA, Split-Conformal abstention, Isolation Forest OOD, TreeSHAP), while enforcing CLSI M39 deduplication, 0.05 deg spatial geomasking, and n < 5 small-cell suppression.'
  );
  const execLines = doc.splitTextToSize(execText, contentW - 8);
  const execBoxH = execLines.length * 3.8 + 13;

  setFill(COLORS.tealSurface);
  setDraw(COLORS.tealBorder);
  doc.roundedRect(margin, y, contentW, execBoxH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  setColor(COLORS.tealDark);
  doc.text('Platform Architecture & Clinical Safety Summary', margin + 4, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  setColor(COLORS.slate);
  doc.text(execLines, margin + 4, y + 11.8);
  y += execBoxH + 6;

  // Module Directory Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  setColor(COLORS.navy);
  doc.text('Module Directory Overview', margin, y);
  y += 4;

  const dirRows: Array<[string, string, string, string]> = [
    ['00', 'Global Shell & Drawers', '3', 'AppShell, RegionDetailDrawer, SamplingSiteDrawer'],
    ['01', 'Public, Auth & Utility', '5', '/welcome, /login, /force-password-change, /privacy, /forbidden'],
    ['02', 'Surveillance Modules', '11', '/dashboard, /analytics, /compare, /pathogens, /antibiogram, /hotspots, /one-health, /ews, /root-causes, /amu, /sites'],
    ['03', 'Clinical & Ingestion', '3', '/predict, /guidance, /import'],
    ['04', 'Operations & IPC', '6', '/history, /lab-queue, /cases, /cases/:caseId, /alerts, /actions'],
    ['05', 'Governance & Guides', '4', '/data-quality, /reports, /activity, /modelling'],
    ['06', 'Admin, ML & Settings', '6', '/model-card, /admin/routing, /admin/users, /admin/audit, /admin/glass, /settings'],
  ];

  // Header row
  setFill(COLORS.navy);
  doc.rect(margin, y, contentW, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  setColor(COLORS.white);
  doc.text('GRP', margin + 2.5, y + 4.4);
  doc.text('MODULE AREA', margin + 14, y + 4.4);
  doc.text('COUNT', margin + 62, y + 4.4);
  doc.text('COVERED ROUTES / COMPONENTS', margin + 78, y + 4.4);
  y += 6.5;

  dirRows.forEach((row, idx) => {
    const routesWrapped = doc.splitTextToSize(pdfSafe(row[3]), contentW - 80);
    const rowH = Math.max(6.5, routesWrapped.length * 3.8 + 2.5);
    setFill(idx % 2 === 0 ? COLORS.white : COLORS.cardBg);
    setDraw(COLORS.border);
    doc.setLineWidth(0.2);
    doc.rect(margin, y, contentW, rowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    setColor(COLORS.tealDark);
    doc.text(row[0], margin + 2.5, y + 4.3);

    setColor(COLORS.navy);
    doc.text(row[1], margin + 14, y + 4.3);

    doc.setFont('helvetica', 'normal');
    setColor(COLORS.slate);
    doc.text(row[2], margin + 65, y + 4.3);
    doc.text(routesWrapped, margin + 78, y + 4.3);
    y += rowH;
  });

  y += 8;

  // Role-Based Access Matrix Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  setColor(COLORS.navy);
  doc.text('Role-Based Access Control (RBAC) Capability Matrix', margin, y);
  y += 4;

  const colW = [64, 29, 29, 29, 29]; // total = 180
  setFill(COLORS.navy);
  doc.rect(margin, y, contentW, 6.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  setColor(COLORS.white);
  doc.text('MODULE / CAPABILITY', margin + 2.5, y + 4.4);
  ['ADMIN', 'ANALYST', 'CLINICIAN', 'VIEWER'].forEach((h, i) => {
    doc.text(h, margin + colW[0] + i * 29 + 2.5, y + 4.4);
  });
  y += 6.5;

  RBAC_MATRIX.forEach((row, idx) => {
    const rowH = 6.2;
    setFill(idx % 2 === 0 ? COLORS.white : COLORS.cardBg);
    setDraw(COLORS.border);
    doc.setLineWidth(0.2);
    doc.rect(margin, y, contentW, rowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    setColor(COLORS.navy);
    doc.text(pdfSafe(row[0]), margin + 2.5, y + 4.2);

    row.slice(1).forEach((val, ci) => {
      const cx = margin + colW[0] + ci * 29 + 2.5;
      doc.setFont('helvetica', val === 'Restricted' ? 'normal' : 'bold');
      if (val === 'Restricted') setColor(COLORS.muted);
      else if (val === 'Read-only') setColor(COLORS.amberText);
      else setColor(COLORS.tealDark);
      doc.text(val, cx, y + 4.2);
    });
    y += rowH;
  });

  y += 5;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  setColor(COLORS.muted);
  doc.text(
    pdfSafe(`Generated ${new Date().toISOString().slice(0, 10)} · Source-verified against /src/pages/* and /src/config/roles.ts`),
    margin,
    y
  );

  // ============================================================
  // FEATURE SECTIONS BY GROUP
  // ============================================================
  const drawGroupBanner = (group: GroupSpec) => {
    const subtitleLines = doc.splitTextToSize(pdfSafe(group.subtitle), contentW - 10);
    const bannerH = 11 + subtitleLines.length * 3.8;
    ensureSpace(bannerH + 26, `${group.id}. ${group.title}`);

    setFill(COLORS.navy);
    doc.roundedRect(margin, y, contentW, bannerH, 1.5, 1.5, 'F');
    setFill(COLORS.teal);
    doc.rect(margin, y, 2.5, bannerH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    setColor(COLORS.tealBorder);
    doc.text(pdfSafe(`SECTION ${group.id}`), margin + 6, y + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    setColor(COLORS.white);
    doc.text(pdfSafe(group.title), margin + 6, y + 9.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    setColor([203, 213, 225]);
    doc.text(subtitleLines, margin + 6, y + 14.3);

    y += bannerH + 5;
  };

  const drawBullet = (bullet: FeatureBullet, groupLabel: string) => {
    const leadText = pdfSafe(`${bullet.lead}: `);
    const bodyText = pdfSafe(bullet.body);
    const bulletIndent = 5.5;
    const textMaxW = contentW - bulletIndent - 2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    const leadW = doc.getTextWidth(leadText);

    // Measure wrapped lines cleanly: first line shares space with bold lead-in, remaining lines wrap at full width
    const firstLineRemW = Math.max(20, textMaxW - leadW);
    const words = bodyText.split(/\s+/).filter(Boolean);
    let firstLineBody = '';
    let splitIdx = 0;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    for (let i = 0; i < words.length; i += 1) {
      const candidate = firstLineBody ? `${firstLineBody} ${words[i]}` : words[i];
      if (doc.getTextWidth(candidate) <= firstLineRemW) {
        firstLineBody = candidate;
        splitIdx = i + 1;
      } else {
        break;
      }
    }

    const restText = words.slice(splitIdx).join(' ');
    const restLines = restText ? (doc.splitTextToSize(restText, textMaxW) as string[]) : [];
    const totalLines = 1 + restLines.length;
    const lineH = 4.05;
    const blockH = totalLines * lineH + 1.2;

    ensureSpace(blockH + 1, groupLabel);

    // Teal bullet dot
    setFill(COLORS.teal);
    doc.circle(margin + 2.2, y - 1.0, 0.75, 'F');

    // Bold lead-in
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    setColor(COLORS.navy);
    doc.text(leadText, margin + bulletIndent, y);

    // Remainder of first line
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    setColor(COLORS.slate);
    if (firstLineBody) {
      doc.text(firstLineBody, margin + bulletIndent + leadW, y);
    }

    // Wrapped continuation lines
    for (let li = 0; li < restLines.length; li += 1) {
      y += lineH;
      doc.text(restLines[li], margin + bulletIndent, y);
    }

    y += lineH + 1.1;
  };

  const drawPageBlock = (page: PageSpec, groupLabel: string) => {
    const summaryLines = doc.splitTextToSize(pdfSafe(page.summary), contentW - 4);
    const headerH = 9.5;
    const introNeed = headerH + summaryLines.length * 4 + 14; // keep header + summary + at least 1 bullet together
    ensureSpace(introNeed, groupLabel);

    // Page header bar
    setFill(COLORS.cardBg);
    setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(margin, y, contentW, headerH, 1.2, 1.2, 'FD');

    // Page Number Pill
    setFill(COLORS.tealSurface);
    setDraw(COLORS.tealBorder);
    doc.roundedRect(margin + 2, y + 1.8, 10.5, 5.8, 1, 1, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    setColor(COLORS.tealDark);
    doc.text(page.number, margin + 7.25, y + 5.7, { align: 'center' });

    // Page Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    setColor(COLORS.navy);
    doc.text(pdfSafe(page.title), margin + 15, y + 5.9);

    // Access tag & route right-aligned
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    setColor(COLORS.tealDark);
    const accessText = pdfSafe(page.access);
    const accessW = doc.getTextWidth(accessText);
    doc.text(accessText, pageW - margin - 3, y + 4.3, { align: 'right' });

    doc.setFont('courier', 'normal');
    doc.setFontSize(7);
    setColor(COLORS.muted);
    doc.text(pdfSafe(page.route), pageW - margin - 3, y + 7.8, { align: 'right' });
    void accessW;

    y += headerH + 3.8;

    // Summary line
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.2);
    setColor(COLORS.muted);
    doc.text(summaryLines, margin + 1.5, y);
    y += summaryLines.length * 3.9 + 1.8;

    // Bullets
    for (const bullet of page.features) {
      drawBullet(bullet, groupLabel);
    }

    y += 3.5;
  };

  for (const group of GROUPS) {
    const groupLabel = `${group.id}. ${group.title}`;
    addContentPage(groupLabel);
    drawGroupBanner(group);
    for (const page of group.pages) {
      drawPageBlock(page, groupLabel);
    }
  }

  // ============================================================
  // RUNNING FOOTERS (Page X of Y on all pages)
  // ============================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    setDraw(COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(margin, pageH - 12.5, pageW - margin, pageH - 12.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    setColor(COLORS.muted);
    doc.text(
      pdfSafe('AMR Nexus · Platform Feature Catalog · Republic of Kenya Ministry of Health Supervision'),
      margin,
      pageH - 8
    );

    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const arrayBuffer = doc.output('arraybuffer');
  const buf = Buffer.from(arrayBuffer);
  fs.writeFileSync(outputPath, buf);
  return { pages: totalPages, bytes: buf.byteLength };
}

const outFile = path.resolve(process.cwd(), 'public', 'docs', 'AMR_Nexus_Feature_Catalog.pdf');
const res = generatePdf(outFile);
console.log(`Generated ${outFile} (${res.pages} pages, ${(res.bytes / 1024).toFixed(1)} KB)`);
