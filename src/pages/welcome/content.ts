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

export const WELCOME_CONTENT = {
  seo: {
    allowSearchIndexing: false,
    title: 'AMR Nexus — Kenya National Antimicrobial Resistance Surveillance & Clinical Decision Support',
    description:
      'National One Health AMR surveillance and pre-AST clinical decision-support platform for Kenya aligned with CLSI M100 36th Ed., EUCAST v16.1, CLSI M39, WHO GLASS 2025, TRIPOD+AI, and the Kenya Data Protection Act 2019.',
    ogImagePath: '/images/og-share.jpg',
    ogImageAlt: 'AMR Nexus: Kenya national antimicrobial resistance surveillance and clinical decision support.',
  },

  brand: {
    name: 'AMR Nexus',
    supervisionLine: 'Republic of Kenya · Ministry of Health Supervision',
    shortDescription:
      'Pre-AST clinical decision-support and One Health AMR surveillance platform for Kenya across human clinical, veterinary, and environmental sentinel sites.',
    copyrightLine: 'Republic of Kenya, Ministry of Health. All rights reserved.',
  },

  header: {
    skipLinkLabel: 'Skip to main content',
    navLinks: [
      { label: 'Capabilities', href: '#what-it-does' },
      { label: 'Standards', href: '#how-it-works' },
      { label: 'One Health', href: '#one-health' },
      { label: 'Clinical Safety', href: '#safety-privacy' },
    ],
    signInLabel: 'Sign in',
    dashboardLabel: 'Go to dashboard',
  },

  hero: {
    headline: 'Clinical-grade antimicrobial resistance surveillance across Kenya.',
    subhead:
      'AMR Nexus unifies isolate records from hospitals, microbiology laboratories, veterinary sites, and waterways with automated CLSI M100 / EUCAST v16.1 interpretation, CLSI M39 antibiograms, IPC cluster detection, and calibrated pre-AST risk support.',
    primaryCta: 'Sign in',
    signedInCta: 'Go to dashboard',
    secondaryCta: 'Clinical safety & standards',
    imageCaption: 'Kenya National Reference & County Microbiology Surveillance Network',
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

  whatItDoes: {
    heading: 'Platform capabilities',
    subheading:
      'Engineered to protect national AMR denominators, support empiric stewardship before AST completion, and detect nosocomial transmission early.',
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
        title: 'WHONET, HL7 FHIR & Reagent Stockout Readiness',
        meta: 'SNOMED CT · LOINC · WHO ATC · WHO GLASS 2025',
        description:
          'Ingests WHONET exports and HL7 FHIR DiagnosticReport payloads mapped through governed GLASS terminology tables, while tracking monthly facility disk and VITEK reagent stockouts so untested gaps are never misread as 0% resistance.',
        spanWide: true,
      },
      {
        id: 'governance',
        index: '06',
        title: 'Case Timelines & Statutory Data Governance',
        meta: 'Kenya DPA 2019 · Digital Health Act 2023 (2025 Regs)',
        description:
          'Records time-stamped case confirmations and alert precision KPIs alongside keyed HMAC-SHA256 pseudonymisation, free-text PII guards, 0.05° geomasking, and an immutable privileged-action audit log.',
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
        title: 'Pre-AST Empiric Risk Model Governance',
        edition: 'TRIPOD+AI (BMJ 2024) · PROBAST+AI',
        summary:
          'Designed strictly for pre-AST clinical triage without target leakage from susceptibility results, audited continuously across subgroups and calibration metrics.',
        criteria: [
          'Validation performance (n = 480): AUROC 0.796 (95% CI 0.757–0.835), calibration slope 1.008, Brier score 0.1834, and decision-curve net benefit 0.2792.',
          '5-dimension Population Stability Index (PSI) drift checks and subgroup AUROC/Brier stratification by county, sector, and specimen type.',
          'Challenger retraining requires passing calibration slope (0.85–1.15), AUROC non-inferiority, and Brier acceptability gates before promotion.',
        ],
      },
      {
        id: 'kenya-law',
        tabLabel: 'Kenya Legal & Privacy',
        title: 'Statutory Health Data Protection & Geomasking',
        edition: 'Kenya Digital Health Act 2023 (2025 Regs) · Kenya DPA 2019',
        summary:
          'Architected for Kenyan public-health governance with privacy-by-design across clinical intake, geospatial mapping, and analytical exports.',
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
      'Aligned with the WHO ESBL E. coli Tricycle Protocol across human hospitals, veterinary sentinels, and environmental waterways, keeping human clinical breakpoints strictly separate from veterinary and ecological cut-offs.',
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
          'Offline submissions attach idempotency keys to prevent duplicate records on unstable clinic links.',
        ],
      },
      {
        id: 'laboratory',
        title: 'Microbiology laboratory',
        scope: 'AST verification · Reagent readiness',
        description:
          'Resolves flagged intrinsic-resistance or rare phenotypes in Lab Queue, confirms MIC/disk susceptibility outcomes, and logs monthly antimicrobial disk and card stockouts.',
        guardrails: [
          'Impossible phenotypes remain quarantined from official surveillance denominators until verified.',
          'Tracks EQA proficiency status and reagent availability per facility and sampling site.',
          'Supports WHONET and HL7 FHIR DiagnosticReport / Observation ingestion.',
        ],
      },
      {
        id: 'analyst',
        title: 'Epidemiologist & analyst',
        scope: 'CLSI M39 · Hotspots · WHO GLASS',
        description:
          'Audits deduplicated facility antibiograms, AWaRe stewardship scorecards, Empirical-Bayes hotspots, Spearman AMU-resistance correlations, and EWS backtested forecasts.',
        guardrails: [
          'Newcombe 95% difference intervals and Mantel-Haenszel adjusted OR prevent spurious trend conclusions.',
          'Small-cell (< 5) counts and sub-threshold (< 30) antibiogram strata are automatically flagged or suppressed.',
          'Exports WHO GLASS 2025 and DHIS2/KHIS-aligned county summaries.',
        ],
      },
      {
        id: 'admin',
        title: 'County & national admin',
        scope: 'RBAC · Terminology · DPA compliance',
        description:
          'Administers role-based permissions, alert escalation routing, SNOMED CT / LOINC / ATC terminology versions, model challenger promotion gates, and DPA data-subject requests.',
        guardrails: [
          'Immutable audit trail captures privileged exports, account changes, and alert closures with reason codes.',
          'Bootstrap admin provisioning requires explicit verification token safeguards in production.',
          'Self-hosted Kenyan deployment model preserves national data residency.',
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
        title: 'Clinical & AI Governance (TRIPOD+AI / PROBAST+AI)',
        points: [
          'Strict separation between deterministic AST rules (CLSI M100 Ed36, EUCAST v16.1, Magiorakos MDR/XDR/PDR, WHO BPPL 2024) and pre-AST statistical risk scoring.',
          'Published validation benchmarks (n = 480): AUROC 0.796 (95% CI 0.757–0.835), calibration slope 1.008, Brier score 0.1834, and subgroup equity stratification.',
          'Verification-bias disclosure: model calibration reflects tested clinical cultures; untested or stockout facilities require monthly Lab Readiness review.',
          'Continuous 5-dimension PSI drift monitoring and mandatory calibration/AUROC promotion gates before any retrained challenger model replaces production.',
        ],
      },
      {
        id: 'legal-privacy',
        title: 'Privacy & Statutory Compliance (Kenya DPA 2019 & Digital Health Act 2023)',
        points: [
          'Zero direct patient identifiers stored: names and National IDs are excluded, patient references use keyed HMAC-SHA256 pseudonyms, and free-text fields run live PII detection.',
          'Statistical disclosure controls enforce < 5 small-cell suppression in hotspot tables and ~5.5 km (0.05°) geomasking on sentinel site coordinates.',
          'Full audit trail of privileged actions, alert closure reasons, laboratory verifications, and WHO GLASS exports, alongside data-subject export and erasure workflows.',
          'Self-hosted national deployment profile with zero third-party advertising trackers, behavioral cookies, or external telemetry beacons.',
        ],
      },
    ],
    privacyLinkLabel: 'Read full Privacy Notice & DPIA Summary',
  },

  finalCta: {
    heading: 'Access the Kenya AMR Nexus workspace',
    subhead:
      'Sign in with your Ministry of Health, county surveillance, hospital clinician, or accredited microbiology laboratory credentials.',
    buttonLabel: 'Sign in',
    signedInButtonLabel: 'Go to dashboard',
  },

  footer: {
    contactsHeading: 'Governance & Contacts',
    contacts: [
      { label: 'Technical support', email: 'tech@amrnexus.org' },
      { label: 'Data Protection Officer', email: 'dpo@amrnexus.org' },
      { label: 'Ministry of Health AMR Unit', email: 'amr@health.go.ke' },
    ] satisfies ContactEntry[],
    links: [
      { label: 'Privacy & DPIA Notice', to: '/privacy' },
      { label: 'Authorized Sign In', to: '/login' },
    ],
  },
} as const;
