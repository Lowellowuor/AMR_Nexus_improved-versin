export interface WelcomeImageSpec {
  id: 'H1' | 'P1' | 'P2' | 'P3' | 'O1';
  webpSrcSet: string;
  fallbackSrc: string;
  width: number;
  height: number;
  sizes: string;
  alt: string;
}

export interface BenchmarkMetric {
  id: string;
  figure: string;
  label: string;
  detail: string;
}

export interface CapabilityItem {
  id: string;
  index: string;
  title: string;
  meta: string;
  description: string;
  spanWide?: boolean;
}

export interface WorkflowStep {
  stepNumber: string;
  title: string;
  meta: string;
  description: string;
}

export interface StandardSpec {
  id: string;
  tabLabel: string;
  title: string;
  edition: string;
  summary: string;
  criteria: string[];
}

export interface OneHealthPillar {
  id: 'human' | 'animal' | 'environment';
  title: string;
  standardNote: string;
  description: string;
  image: WelcomeImageSpec;
}

export interface RoleSummary {
  id: 'clinician' | 'laboratory' | 'analyst' | 'admin';
  title: string;
  scope: string;
  description: string;
  guardrails: string[];
}

export interface ContactEntry {
  label: string;
  email: string;
}

export interface GlossaryTerm {
  id: string;
  term: string;
  fullForm: string;
  definition: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  linkLabel?: string;
  linkHref?: string;
  external?: boolean;
}

export const WELCOME_CONTENT = {
  seo: {
    allowSearchIndexing: false,
    title: 'AMR Nexus: Kenya National Antimicrobial Resistance Surveillance & Clinical Decision Support',
    description:
      'One Health AMR surveillance and pre-AST clinical decision-support platform for Kenya, aligned with CLSI M100 36th Ed., EUCAST v16.1, CLSI M39, WHO GLASS 2025, TRIPOD+AI, and the Kenya Data Protection Act 2019.',
    ogImagePath: '/images/og-share.jpg',
    ogImageAlt: 'AMR Nexus: Kenya national antimicrobial resistance surveillance and clinical decision support.',
  },

  brand: {
    name: 'AMR Nexus',
    supervisionLine: 'Aligned with CLSI M100 · EUCAST · WHO GLASS · Kenya DPA 2019',
    shortDescription:
      'One Health AMR surveillance, laboratory quality, and pre-AST decision-support platform for Kenya across human clinical, veterinary, and environmental sentinel sites.',
    copyrightLine: '© 2026 AMR Nexus. Surveillance and decision-support software.',
  },

  header: {
    skipLinkLabel: 'Skip to main content',
    navLinks: [
      { label: 'Capabilities', href: '/welcome/capabilities' },
      { label: 'One Health', href: '/welcome/one-health' },
      { label: 'Safety & Roles', href: '/welcome/safety' },
      { label: 'Access & FAQ', href: '/welcome/access' },
    ],
    signInLabel: 'Sign in',
    dashboardLabel: 'Go to dashboard',
  },

  hero: {
    headline: 'Antimicrobial resistance surveillance across Kenya.',
    subhead:
      'Track One Health isolates, check CLSI and EUCAST breakpoints automatically, build deduplicated antibiograms, and review pre-AST risk scores built for Kenyan clinicians, labs, and counties.',
    primaryCta: 'Sign in',
    signedInCta: 'Go to dashboard',
    secondaryCta: 'Clinical safety & standards',
    imageCaption: 'Kenya National Reference & County Microbiology Surveillance Network',
    snapshotLabels: {
      reportingSites: 'Reporting sites',
      counties: '47 counties',
      priorityPathogens: '6 WHO BPPL priority phenotypes',
      updated: 'Updated',
      unavailable: 'Offline standards profile',
    },
    image: {
      id: 'H1',
      webpSrcSet:
        '/images/hero-lab-480.webp 480w, /images/hero-lab-768.webp 768w, /images/hero-lab-1280.webp 1280w',
      fallbackSrc: '/images/hero-lab-1280.jpg',
      width: 1280,
      height: 720,
      sizes: '(max-width: 767px) 100vw, (max-width: 1200px) 50vw, 576px',
      alt: 'Microbiology laboratory scientist examining bacterial culture plates in a Kenyan clinical laboratory.',
    } satisfies WelcomeImageSpec,
  },

  benchmarks: [
    {
      id: 'coverage',
      figure: '47 Counties · 290+ Sub-Counties',
      label: 'Sub-national surveillance',
      detail: 'Empirical-Bayes rate stabilization and < 5 small-cell privacy suppression.',
    },
    {
      id: 'breakpoints',
      figure: 'CLSI M100 Ed36 · EUCAST v16.1',
      label: 'Automated AST validation',
      detail: 'MIC and disk-zone rules with intrinsic resistance alerts routed to Lab Queue.',
    },
    {
      id: 'stewardship',
      figure: 'UNGA >= 70% Access · M39',
      label: 'Antibiograms & AWaRe 2025',
      detail: '365-day first-isolate deduplication, 95% Wilson CIs, and < 30 caution flags.',
    },
    {
      id: 'ai-audit',
      figure: '0.796 AUROC · TRIPOD+AI',
      label: 'Pre-AST empiric model',
      detail: 'Calibration slope 1.008, Brier 0.1834, and 5-dimension PSI drift monitoring.',
    },
  ] satisfies BenchmarkMetric[],

  aboutAmr: {
    heading: 'Why antimicrobial resistance surveillance matters',
    lead:
      'Antimicrobial resistance (AMR) occurs when bacteria, viruses, fungi, or parasites evolve mechanisms that render standard medicines ineffective. Driven by misuse and overuse across human healthcare, livestock production, and agriculture, AMR leads to harder-to-treat infections, higher healthcare costs, and preventable mortality.',
    mandate:
      'Following the WHO Global Antimicrobial Resistance and Use Surveillance System (GLASS) and Kenya’s One Health framework, AMR Nexus replaces disconnected lab spreadsheets with one shared network for human health, veterinary, and environmental teams. It helps facilities protect Access antibiotics while keeping an eye on Watch and Reserve use.',
    pillarsSummary: [
      { label: 'Core driver', value: 'Antimicrobial misuse across human & animal care' },
      { label: 'Global standard', value: 'WHO GLASS 2025 & UNGA >= 70% Access target' },
      { label: 'Data discipline', value: 'Separate human vs. veterinary/ECOFF cut-offs' },
    ],
    glossaryHeading: 'Quick glossary for non-specialists',
    glossarySubheading: 'Select a standard or clinical term to view a plain-language definition.',
    glossary: [
      {
        id: 'clsi-m39',
        term: 'CLSI M39',
        fullForm: 'Analysis & Presentation of Cumulative Antimicrobial Susceptibility Test Data',
        definition:
          'Guideline requiring first-isolate deduplication per patient over 365 days and flagging small sample sizes (< 30 isolates) so repeat cultures do not artificially inflate local resistance percentages.',
      },
      {
        id: 'ecoff',
        term: 'ECOFF',
        fullForm: 'Epidemiological Cut-Off Value (EUCAST)',
        definition:
          'Microbiological threshold distinguishing wild-type organisms from those with acquired resistance in veterinary and environmental isolates. Kept separate from human clinical treatment breakpoints.',
      },
      {
        id: 'aware',
        term: 'WHO AWaRe',
        fullForm: 'Access, Watch, and Reserve Antibiotic Classification',
        definition:
          'WHO stewardship framework grouping antibiotics by resistance risk. The UNGA 2024 declaration targets >= 70% of national human antibiotic use from the Access group by 2030.',
      },
      {
        id: 'bppl',
        term: 'WHO BPPL',
        fullForm: 'WHO Bacterial Priority Pathogens List (2024)',
        definition:
          'Global ranking guiding surveillance and R&D toward the highest-burden drug-resistant bacteria, including CRAB, CRE, 3GC-R Enterobacterales, CRPA, MRSA, and FQ-R Salmonella.',
      },
      {
        id: 'glass',
        term: 'WHO GLASS',
        fullForm: 'Global Antimicrobial Resistance and Use Surveillance System',
        definition:
          'WHO collaborative initiative standardizing national AMR and antimicrobial consumption reporting by linking microbiology results with clinical and population denominators.',
      },
      {
        id: 'tripod-ai',
        term: 'TRIPOD+AI',
        fullForm: 'Transparent Reporting of a Multivariable Prediction Model for Individual Prognosis or Diagnosis + AI',
        definition:
          'International reporting guideline requiring published sample sizes, discrimination and calibration intervals, subgroup fairness audits, and verification-bias disclosures for clinical AI models.',
      },
    ] satisfies GlossaryTerm[],
  },

  whatItDoes: {
    heading: 'Platform capabilities',
    subheading:
      'Built to keep national AMR denominators accurate, support empiric prescribing before AST results are back, and catch hospital clusters early.',
    items: [
      {
        id: 'breakpoints',
        index: '01',
        title: 'Automated CLSI M100 36th Ed. & EUCAST v16.1 Breakpoint Validator',
        meta: 'MIC (mg/L) · Kirby-Bauer (mm) · Intrinsic resistance checks',
        description:
          'Computes S/I/R interpretations directly from raw MIC or disk-diffusion measurements, distinguishes EUCAST increased-exposure regimens, separates human breakpoints from Animal/Environment VET01/ECOFF cut-offs, and routes impossible phenotypes such as ampicillin-susceptible Klebsiella or VRSA straight to Lab Queue verification.',
        spanWide: true,
      },
      {
        id: 'dual-scoring',
        index: '02',
        title: 'Deterministic Phenotypes & Pre-AST Empiric Risk',
        meta: 'WHO BPPL 2024 · Magiorakos MDR/XDR/PDR · TRIPOD+AI',
        description:
          'Strictly separates deterministic AST classifications (CRAB, CRE, 3GC-R, CRPA, MRSA, FQ-R Salmonella) from the pre-AST empiric MDR probability score with exact feature-level clinical explanations.',
        spanWide: false,
      },
      {
        id: 'antibiograms',
        index: '03',
        title: 'CLSI M39 Antibiograms & WHO AWaRe 2025',
        meta: '365-day first-isolate · 95% Wilson CI · >= 70% Access',
        description:
          'Enforces 365-day first-isolate deduplication per patient hash, displays 95% Wilson confidence intervals, flags strata with fewer than 30 isolates, and tracks facility Access/Watch/Reserve shares against the UNGA 2030 target.',
        spanWide: false,
      },
      {
        id: 'ipc-ews',
        index: '04',
        title: 'Hospital Outbreak Clusters, Hotspots & EWS Forecasting',
        meta: '14-day ward dossiers · Empirical-Bayes & BH FDR · Rolling backtests',
        description:
          'Links >= 2 ward-level isolates sharing pathogen and resistance mechanism within 14 days into CASE-IPC outbreak dossiers, applies Empirical-Bayes shrinkage and Benjamini-Hochberg FDR to county hotspots, and publishes 3-month EWS forecasts with MAE, lead-time, and false-alert metrics.',
        spanWide: true,
      },
      {
        id: 'interop-readiness',
        index: '05',
        title: 'WHONET, HL7 FHIR, Stockouts & 47-County Choropleth',
        meta: 'SNOMED CT · LOINC · geoBoundaries CC BY 4.0 · Offline map',
        description:
          'Ingests WHONET exports and HL7 FHIR DiagnosticReport payloads with strict county and subject.reference validation, tracks monthly reagent stockouts so untested gaps are never misread as 0% resistance, and visualizes county MDR, isolate volume, and EB-shrunk rates in an NLM/MicroBIGG-E style 47-county choropleth with an offline vector mode.',
        spanWide: true,
      },
      {
        id: 'governance',
        index: '06',
        title: 'Security, Auditability & Dual-Database Architecture',
        meta: 'TOTP MFA · Break-glass · PostgreSQL 16 · Zero-pickle ML',
        description:
          'Enforces 128-bit keyed pseudonymisation, soft deletes, append-only audit_events DB triggers, optimistic concurrency (409 CONFLICT_STALE_RECORD), RFC 6238 TOTP MFA with 8 single-use recovery codes, 2-hour break-glass access with 24-hour admin review, AES-GCM encrypted offline queuing, and a dual SQLite / PostgreSQL 16 (psycopg v3) runtime.',
        spanWide: false,
      },
    ] satisfies CapabilityItem[],
  },

  howItWorks: {
    heading: 'Clinical workflow & standards alignment',
    subheading:
      'Every specimen moves through a closed-loop clinical and laboratory verification pipeline grounded in published international and Kenyan standards.',
    illustrationAlt:
      'Four-step clinical surveillance loop: submit and validate breakpoints, classify phenotype and pre-AST risk, verify in laboratory and escalate IPC clusters, and report to county and WHO GLASS.',
    steps: [
      {
        stepNumber: '01',
        title: 'Submit & validate',
        meta: 'CLSI M100 Ed36 · EUCAST v16.1',
        description:
          'Capture specimen source, admission date for community vs. hospital (> 2 days) origin, and raw MIC or disk zone measurements with offline idempotent queueing.',
      },
      {
        stepNumber: '02',
        title: 'Classify & explain',
        meta: 'WHO BPPL 2024 · Pre-AST score',
        description:
          'Review deterministic MDR/XDR/PDR and priority phenotypes alongside pre-AST empiric probability and feature-level clinical drivers.',
      },
      {
        stepNumber: '03',
        title: 'Verify & escalate',
        meta: 'Lab Queue · 14-day IPC clusters',
        description:
          'Microbiology teams resolve intrinsic-resistance or rare-phenotype flags before statistics update, while ward clusters open CASE-IPC dossiers.',
      },
      {
        stepNumber: '04',
        title: 'Report & govern',
        meta: 'CLSI M39 · WHO GLASS 2025',
        description:
          'Generate deduplicated county antibiograms, AWaRe scorecards, reagent readiness audits, and GLASS-compliant exports with full audit trails.',
      },
    ] satisfies WorkflowStep[],
    standardsTabsHeading: 'Active standards enforced by the platform',
    standardsSpecs: [
      {
        id: 'ast',
        tabLabel: 'CLSI M100 / EUCAST',
        title: 'Automated Breakpoint & Expert Rule Engine',
        edition: 'CLSI M100 36th Ed. (2026) · EUCAST v16.1 (2026)',
        summary:
          'Raw MIC and Kirby-Bauer disk diameters are evaluated deterministically against the selected human clinical standard or separated into CLSI VET01 / EUCAST ECOFF for non-human isolates.',
        criteria: [
          'Automatic S / I / R calculation with EUCAST Increased Exposure ("I") and CLSI SDD dosing guidance notes.',
          'Intrinsic resistance rules (e.g., Klebsiella + ampicillin, Pseudomonas + ceftriaxone) and rare phenotype alerts (VISA/VRSA) route directly to Lab Queue.',
          'Community vs. hospital-acquired origin derived automatically using the > 2 calendar-day admission-to-collection rule.',
        ],
      },
      {
        id: 'm39-aware',
        tabLabel: 'CLSI M39 & AWaRe',
        title: 'Cumulative Antibiograms & AWaRe Stewardship',
        edition: 'CLSI M39 5th Ed. (2022) · WHO AWaRe 2025',
        summary:
          'Prevents repeat blood or ICU cultures from inflating local resistance rates and aligns county antimicrobial stewardship with the UNGA 2024 target.',
        criteria: [
          'First-isolate deduplication per patient_id_hash and pathogen over a rolling 365-day episode window with unlinkable-ID warnings.',
          '95% Wilson score confidence intervals rendered in every antibiogram matrix cell alongside automatic < 30 isolate caution flags.',
          'Monitors facility and county antibiotic profiles against the UNGA 2024 target of >= 70% Access-group consumption by 2030.',
        ],
      },
      {
        id: 'bppl-glass',
        tabLabel: 'WHO BPPL & GLASS',
        title: 'Priority Pathogens & Terminology Interoperability',
        edition: 'WHO BPPL 2024 · WHO GLASS 2025 · SNOMED CT / LOINC',
        summary:
          'Tracks priority resistance phenotypes deterministically and maps laboratory feeds across standard international clinical terminologies.',
        criteria: [
          'WHO BPPL 2024 Critical and High tiers tracked explicitly: CRAB, CRE, 3GC-R Enterobacterales, CRPA, MRSA, and FQ-R Salmonella.',
          'WHONET exports and HL7 FHIR DiagnosticReport / Observation payloads normalize through governed SNOMED CT, LOINC, and WHO ATC mappings.',
          'Monthly laboratory disk and reagent stockout tracking distinguishes confirmed 0% resistance from untested surveillance gaps.',
        ],
      },
      {
        id: 'tripod-ai',
        tabLabel: 'TRIPOD+AI Model',
        title: 'Pre-AST Shadow Baseline & Zero-Pickle Governance',
        edition: 'amr-ncbi-xgb-portable-v1 · TRIPOD+AI (BMJ 2024)',
        summary:
          'Surveillance metadata baseline run strictly in shadow mode (clinical_ready: false) with post-AST leakage isolation, SHA-256 artifact verification (9/9), and a zero-pickle JSON encoder (amr_ncbi_preprocessor.json).',
        criteria: [
          'Verified NCBI cohort (n = 13,345, 30.7% MDR): portable 5-fold CV AUROC 0.842 ± 0.007 (ECE 0.0243) vs. temporal holdout AUROC 0.705 (n = 2,671, ECE 0.1881).',
          '90% split-conformal prediction sets (q_90 = 0.759, 22.8% out-of-fold abstention) flag uncertain isolates instead of forcing binary guesses.',
          'Documents Africa subset selection bias (n = 369, 90.0% MDR) and 6 WISCA per-drug models with both pooled and within-species AUROC.',
        ],
      },
      {
        id: 'kenya-law',
        tabLabel: 'Kenya Legal & Privacy',
        title: 'Statutory Health Data Protection & Geomasking',
        edition: 'Kenya Digital Health Act 2023 (2025 Regs) · Kenya DPA 2019',
        summary:
          'Built for Kenyan public-health rules, with privacy handled at intake, on maps, and in every exported file.',
        criteria: [
          'Zero direct patient names or National IDs stored; patient identifiers use server-side keyed HMAC-SHA256 pseudonymisation plus client-side PII scanning.',
          'Small-cell suppression hides county/stratum counts below 5 to prevent re-identification, and One Health coordinates are geomasked to a ~5.5 km (0.05°) grid.',
          'Data-subject export and erasure workflows, immutable privileged audit logs, and zero third-party cookies or analytics trackers.',
        ],
      },
    ] satisfies StandardSpec[],
  },

  oneHealth: {
    heading: 'One Health & WHO Tricycle surveillance',
    sharedStatement:
      'Aligned with the WHO ESBL E. coli Tricycle Protocol across human hospitals, veterinary sentinels, and environmental waterways, keeping human clinical breakpoints strictly separate from veterinary and ecological cut-offs. County-level spatial layers use 47-county geoBoundaries (CC BY 4.0) polygons with an air-gapped Offline grid mode.',
    pillars: [
      {
        id: 'human',
        title: 'Human clinical health',
        standardNote: 'CLSI M100 Ed36 · EUCAST v16.1',
        description:
          'Hospital inpatient, ICU/NICU, and outpatient clinical specimens validated against human therapeutic breakpoints with community vs. hospital-origin classification.',
        image: {
          id: 'P1',
          webpSrcSet:
            '/images/pillar-human-480.webp 480w, /images/pillar-human-768.webp 768w, /images/pillar-human-1280.webp 1280w',
          fallbackSrc: '/images/pillar-human-768.jpg',
          width: 768,
          height: 576,
          sizes: '(max-width: 767px) 100vw, 33vw',
          alt: 'Health worker preparing a clinical specimen in a Kenyan hospital clinic.',
        },
      },
      {
        id: 'animal',
        title: 'Animal & veterinary sentinels',
        standardNote: 'CLSI VET01 · EUCAST ECOFF',
        description:
          'Livestock, dairy, and poultry isolates from farms, cooperatives, and abattoirs interpreted with veterinary/epidemiological cut-offs rather than human clinical tiers.',
        image: {
          id: 'P2',
          webpSrcSet:
            '/images/pillar-animal-480.webp 480w, /images/pillar-animal-768.webp 768w, /images/pillar-animal-1280.webp 1280w',
          fallbackSrc: '/images/pillar-animal-768.jpg',
          width: 768,
          height: 576,
          sizes: '(max-width: 767px) 100vw, 33vw',
          alt: 'Veterinary officer inspecting livestock at a Kenyan agricultural sentinel site.',
        },
      },
      {
        id: 'environment',
        title: 'Environmental & watershed monitoring',
        standardNote: 'Geomasked 0.05° grid · Non-causal co-occurrence',
        description:
          'River, borehole, dam, and effluent sampling tracking ESBL E. coli and environmental resistance co-occurrence across counties without implying unverified causal transmission.',
        image: {
          id: 'P3',
          webpSrcSet:
            '/images/pillar-environment-480.webp 480w, /images/pillar-environment-768.webp 768w, /images/pillar-environment-1280.webp 1280w',
          fallbackSrc: '/images/pillar-environment-768.jpg',
          width: 768,
          height: 576,
          sizes: '(max-width: 767px) 100vw, 33vw',
          alt: 'Field technician collecting a surface water specimen from a Kenyan river.',
        },
      },
    ] satisfies OneHealthPillar[],
  },

  whoUsesIt: {
    heading: 'Intended users & role-separated workflows',
    subheading:
      'Access controls enforce separation between clinical care, confirmatory microbiology, epidemiological surveillance, and national governance.',
    roles: [
      {
        id: 'clinician',
        title: 'Clinician',
        scope: 'Pre-AST empiric triage · Case management',
        description:
          'Submits isolate intake records with admission dates, reviews pre-AST empiric MDR probability alongside deterministic WHO BPPL 2024 classifications, and monitors patient episodes.',
        guardrails: [
          'Clinical disclaimer banner enforces culture confirmation prior to definitive therapy change.',
          'Client-side PII detector warns before submitting phone numbers, national IDs, or patient names in notes.',
          'AES-GCM-256 encrypted IndexedDB offline queue attaches idempotency keys, and 15-minute idle lock protects unattended ward tablets.',
        ],
      },
      {
        id: 'laboratory',
        title: 'Microbiology laboratory',
        scope: 'AST verification · Reagent readiness',
        description:
          'Resolves flagged intrinsic-resistance or rare phenotypes in Lab Queue, confirms MIC/disk susceptibility outcomes, and logs monthly antimicrobial disk and card stockouts.',
        guardrails: [
          'Optimistic concurrency (HTTP 409 CONFLICT_STALE_RECORD) prevents silent overwrites when two users review the same outcome.',
          'Strict WHONET and HL7 FHIR ingestion enforces county and subject.reference identity before accepting records.',
          'Monthly stockout tracking distinguishes confirmed 0% resistance from untested reagent gaps.',
        ],
      },
      {
        id: 'analyst',
        title: 'Epidemiologist & analyst',
        scope: 'CLSI M39 · Hotspots · WHO GLASS',
        description:
          'Audits deduplicated facility antibiograms, AWaRe stewardship scorecards, Empirical-Bayes hotspots, NLM/MicroBIGG-E style 47-county choropleth maps, and EWS backtested forecasts.',
        guardrails: [
          'Newcombe 95% difference intervals and Mantel-Haenszel adjusted OR prevent spurious trend conclusions.',
          'Small-cell (< 5) counts and sub-threshold (< 30) antibiogram strata are automatically flagged or suppressed.',
          'Exports WHO GLASS 2025 and DHIS2/KHIS-aligned county summaries with zero third-party trackers.',
        ],
      },
      {
        id: 'admin',
        title: 'County & national admin',
        scope: 'RBAC · MFA · Break-glass · Backups',
        description:
          'Administers role-based permissions, TOTP MFA enforcement, the 24-hour emergency break-glass review queue, terminology versions, PostgreSQL 16 migrations, and DPA data-subject requests.',
        guardrails: [
          'Immutable append-only audit_events DB triggers capture privileged exports, break-glass sessions, account changes, and soft deletes.',
          'Fail-fast production secrets (AMR_JWT_SECRET, 128-bit AMR_PSEUDONYM_KEY), SSRF-guarded webhook alerts, and isolated backup restore verification.',
          'Self-hosted Kenyan deployment supports SQLite default or PostgreSQL 16 (psycopg v3) with full national data residency.',
        ],
      },
    ] satisfies RoleSummary[],
  },

  safetyAndPrivacy: {
    heading: 'Medical intended use, clinical safety & statutory compliance',
    subheading:
      'Transparent clinical boundaries, AI validation disclosure, and statutory privacy protections required for health-sector deployment.',
    clinicalDisclaimer:
      'Intended Use & Clinical Boundary: AMR Nexus is a pilot epidemiological surveillance and pre-AST clinical decision-support platform intended strictly for qualified healthcare professionals, laboratory scientists, and public-health officers in Kenya. Model outputs are not a diagnosis and must never replace confirmatory CLSI/EUCAST culture and susceptibility testing or independent clinical judgment.',
    governanceCards: [
      {
        id: 'clinical-ai',
        title: 'Clinical & AI Governance (TRIPOD+AI / DECIDE-AI)',
        points: [
          'Strict separation between deterministic AST rules (CLSI M100 Ed36, EUCAST v16.1, WHO BPPL 2024) and the shadow-mode baseline (clinical_ready: false).',
          'Verified NCBI baseline (n = 13,345): portable 5-fold CV AUROC 0.842 ± 0.007 vs. temporal holdout 0.705 (ECE 0.1881) and Africa subset selection bias (n = 369, 90.0% MDR).',
          '90% split-conformal abstention (q_90 = 0.759, 22.8% abstention rate) bounds uncertainty rather than forcing binary dosing guesses.',
          'Zero-pickle JSON encoder (amr_ncbi_preprocessor.json) and 9/9 SHA-256 checksum checks prevent unsafe deserialization or tampered model loading.',
        ],
      },
      {
        id: 'legal-privacy',
        title: 'Privacy, Security & Statutory Controls (Kenya DPA 2019)',
        points: [
          'Zero direct patient identifiers stored: dedicated 128-bit keyed HMAC-SHA256 pseudonymisation, free-text PII detection, < 5 small-cell suppression, and 0.05° geomasking.',
          'RFC 6238 TOTP MFA with 8 single-use hashed recovery codes, 15-minute idle screen lock, and mandatory first-login password rotation.',
          'Audited 2-hour emergency break-glass access with mandatory 24-hour administrator review queue and append-only DB triggers on audit_events.',
          'Soft deletes, optimistic concurrency (409), AES-GCM-256 encrypted offline queue, SSRF-guarded webhook failover, and tested PostgreSQL 16 backup/restore drills.',
        ],
      },
    ],
    privacyLinkLabel: 'Read full Privacy Notice & DPIA Summary',
  },

  onboardingFaq: {
    heading: 'Getting started & frequently asked questions',
    subheading:
      'Guidance for first-time county, hospital, laboratory, and research personnel requesting authorized access.',
    accessTitle: 'How to request authorized access',
    accessDescription:
      'AMR Nexus uses role-separated accounts provisioned by your designated institutional or county administrator.',
    accessSteps: [
      {
        step: '01',
        title: 'Confirm your institutional role',
        detail: 'Review permitted modules for Admin, Analyst, Clinician, or Viewer accounts in the Sign-In Role Inspector.',
      },
      {
        step: '02',
        title: 'Submit a facility authorization request',
        detail: 'Email tech@amrnexus.org with your institutional email, facility or county unit, and requested role scope.',
      },
      {
        step: '03',
        title: 'Activate password rotation & TOTP MFA',
        detail: 'Replace your temporary password on first sign-in (enforced server-side), then enable TOTP MFA and save your 8 recovery codes in Settings.',
      },
    ],
    roleInspectorLabel: 'Inspect role permissions',
    items: [
      {
        id: 'credentials',
        question: 'How do I obtain credentials or change my assigned county scope?',
        answer:
          'Designated administrators create accounts in User Management. There is no public sign-up. Contact your county AMR focal person or tech@amrnexus.org for a new account, password reset, or county scope change.',
      },
      {
        id: 'mfa',
        question: 'How do MFA, idle lock, and emergency break-glass access work?',
        answer:
          'Accounts support RFC 6238 TOTP MFA with 8 single-use hashed recovery codes (configurable in Settings). Unattended sessions lock after 15 minutes of inactivity. For urgent clinical incidents, authorized staff can trigger audited 2-hour break-glass access, which enters the Admin 24-hour review queue.',
      },
      {
        id: 'offline',
        question: 'Can clinicians and laboratories submit isolates when clinic internet drops?',
        answer:
          'Yes. AMR Nexus is an installable PWA with an AES-GCM-256 encrypted IndexedDB offline queue. Submissions attach idempotency keys, and outcome updates check expected_lab_status with HTTP 409 conflict alerts so stale records are never silently overwritten.',
      },
      {
        id: 'pii',
        question: 'What patient data can and cannot be entered into the system?',
        answer:
          'Never enter patient names, phone numbers, or National ID numbers. Use only pseudonymous patient_id_hash tokens generated via 128-bit keyed HMAC-SHA256. Free-text clinical notes run a live Kenya DPA 2019 PII detector, and public maps apply ~5.5 km (0.05°) geomasking plus n < 5 suppression.',
        linkLabel: 'Read Privacy & DPIA Notice',
        linkHref: '/privacy',
      },
      {
        id: 'interop',
        question: 'Does AMR Nexus work with WHONET, HL7 FHIR, and PostgreSQL 16?',
        answer:
          'Yes. Bulk Import parses WHONET CSV/TSV exports and HL7 FHIR R4 Bundle/DiagnosticReport/Observation payloads with strict county and subject.reference validation. The backend runs on SQLite by default and switches cleanly to PostgreSQL 16 (psycopg v3) when AMR_DATABASE_URL is configured.',
      },
      {
        id: 'brief',
        question: 'Where can my team download the ML and backend technical brief?',
        answer:
          'You can download the formatted 5-page Executive Technical Brief PDF covering verified model metrics, zero-pickle integrity checks, dual-database architecture, Phases 1 to 4 security controls, and the live pilot roadmap.',
        linkLabel: 'Download Executive Brief (PDF)',
        linkHref: '/downloads/AMR_Nexus_Executive_ML_Backend_Brief.pdf',
      },
    ] satisfies FaqItem[],
  },

  finalCta: {
    heading: 'Access the AMR Nexus workspace',
    subhead:
      'Sign in with your authorized hospital clinician, microbiology laboratory, county surveillance, or administrator credentials.',
    buttonLabel: 'Sign in',
    signedInButtonLabel: 'Go to dashboard',
  },

  footer: {
    contactsHeading: 'Governance & Contacts',
    contacts: [
      { label: 'Technical support', email: 'tech@amrnexus.org' },
      { label: 'Data Protection Officer', email: 'dpo@amrnexus.org' },
      { label: 'AMR Program Coordination', email: 'amr@amrnexus.org' },
    ] satisfies ContactEntry[],
    links: [
      { label: 'Capabilities & Standards', to: '/welcome/capabilities', external: false },
      { label: 'One Health Overview', to: '/welcome/one-health', external: false },
      { label: 'Safety & Roles', to: '/welcome/safety', external: false },
      { label: 'Access & FAQ', to: '/welcome/access', external: false },
      { label: 'Privacy & DPIA Notice', to: '/privacy', external: false },
      { label: 'Authorized Sign In', to: '/login', external: false },
    ],
  },
} as const;
