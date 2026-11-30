export interface WelcomeImageSpec {
  id: 'H1' | 'P1' | 'P2' | 'P3' | 'O1';
  webpSrcSet: string;
  fallbackSrc: string;
  width: number;
  height: number;
  sizes: string;
  alt: string;
}

export interface CapabilityItem {
  id: string;
  title: string;
  description: string;
  iconKey: 'map' | 'brain' | 'bell' | 'microscope' | 'file' | 'shield';
}

export interface WorkflowStep {
  stepNumber: string;
  title: string;
  description: string;
}

export interface OneHealthPillar {
  id: 'human' | 'animal' | 'environment';
  title: string;
  description: string;
  image: WelcomeImageSpec;
}

export interface RoleSummary {
  id: string;
  title: string;
  description: string;
}

export interface ContactEntry {
  label: string;
  email: string;
}

export const WELCOME_CONTENT = {
  seo: {
    /**
     * Toggle to true only once the Ministry of Health approves public search engine indexing.
     * Default is false (emits <meta name="robots" content="noindex, nofollow" /> on /welcome).
     */
    allowSearchIndexing: false,
    title: 'AMR Nexus — Kenya National Antimicrobial Resistance Surveillance',
    description:
      'AMR Nexus brings together isolate data across human, animal, and environmental sectors in Kenya to spot resistance early and support clinical decisions.',
    ogImagePath: '/images/og-share.jpg',
    ogImageAlt: 'AMR Nexus: one view of antimicrobial resistance across Kenya.',
  },

  brand: {
    name: 'AMR Nexus',
    supervisionLine: 'Republic of Kenya · Ministry of Health Supervision',
    shortDescription:
      'National antimicrobial resistance surveillance and clinical decision-support platform for Kenya across human, animal, and environmental sectors.',
    copyrightLine: 'Republic of Kenya, Ministry of Health. All rights reserved.',
  },

  header: {
    skipLinkLabel: 'Skip to main content',
    navLinks: [
      { label: 'What it does', href: '#what-it-does' },
      { label: 'How it works', href: '#how-it-works' },
      { label: 'One Health', href: '#one-health' },
      { label: 'Safety and privacy', href: '#safety-privacy' },
    ],
    signInLabel: 'Sign in',
    dashboardLabel: 'Go to dashboard',
  },

  hero: {
    headline: 'One view of antimicrobial resistance across Kenya.',
    subhead:
      'AMR Nexus brings together isolate data from health facilities, laboratories, veterinary sites and the environment, so county and national teams can spot resistance early and act on it.',
    primaryCta: 'Sign in',
    signedInCta: 'Go to dashboard',
    secondaryCta: 'See how it works',
    image: {
      id: 'H1',
      webpSrcSet:
        '/images/hero-lab-480.webp 480w, /images/hero-lab-768.webp 768w, /images/hero-lab-1280.webp 1280w',
      fallbackSrc: '/images/hero-lab-1280.jpg',
      width: 1280,
      height: 720,
      sizes: '(max-width: 767px) 100vw, (max-width: 1200px) 92vw, 1152px',
      alt: 'Laboratory scientist examining culture plates in a Kenyan laboratory.',
    } satisfies WelcomeImageSpec,
  },

  trustStrip: [
    {
      id: 'moh',
      label: 'Supervised by the Ministry of Health',
      iconKey: 'landmark' as const,
    },
    {
      id: 'glass',
      label: 'Aligned with WHO GLASS',
      iconKey: 'globe' as const,
    },
    {
      id: 'dpa',
      label: 'Built for the Kenya Data Protection Act 2019',
      iconKey: 'shield' as const,
    },
  ],

  whatItDoes: {
    heading: 'What it does',
    subheading:
      'Built around six WHO priority pathogens and county-level surveillance workflows across Kenya.',
    items: [
      {
        id: 'surveillance',
        title: 'Surveillance',
        description:
          'Resistance patterns across all 47 counties and 290+ sub-counties, with maps and trends.',
        iconKey: 'map',
      },
      {
        id: 'prediction',
        title: 'Prediction with explanation',
        description:
          'An estimate of multidrug resistance for each isolate, with the reasons behind it.',
        iconKey: 'brain',
      },
      {
        id: 'early-warning',
        title: 'Early warning',
        description: 'Alerts ranked by severity, with response times tracked.',
        iconKey: 'bell',
      },
      {
        id: 'lab-confirmation',
        title: 'Laboratory confirmation',
        description:
          'Clinicians and labs confirm outcomes, which feed model checks and improvement.',
        iconKey: 'microscope',
      },
      {
        id: 'reporting',
        title: 'Reporting',
        description:
          'Reports aligned with WHO GLASS indicators for county and national teams.',
        iconKey: 'file',
      },
      {
        id: 'accountability',
        title: 'Accountability',
        description:
          "An audit trail of privileged actions and data subject rights under Kenya's Data Protection Act.",
        iconKey: 'shield',
      },
    ] satisfies CapabilityItem[],
  },

  howItWorks: {
    heading: 'How it works',
    subheading:
      'From specimen submission to laboratory verification and national public-health reporting.',
    illustrationAlt:
      'Four steps: submit, predict and explain, alert and confirm, report.',
    steps: [
      {
        stepNumber: '01',
        title: 'Submit',
        description:
          'Submit an isolate from a facility, laboratory, farm or environmental site.',
      },
      {
        stepNumber: '02',
        title: 'Predict and explain',
        description:
          'Predict and explain the likelihood of multidrug resistance, with a confidence level.',
      },
      {
        stepNumber: '03',
        title: 'Alert and confirm',
        description:
          'Alert and confirm — teams act, and the laboratory confirms the result.',
      },
      {
        stepNumber: '04',
        title: 'Report',
        description: 'Report to county, national and WHO GLASS audiences.',
      },
    ] satisfies WorkflowStep[],
  },

  oneHealth: {
    heading: 'One Health surveillance',
    sharedStatement: 'Resistance moves between people, animals and the environment.',
    pillars: [
      {
        id: 'human',
        title: 'Human health',
        description:
          'Clinical specimens from hospital wards, outpatient clinics and microbiology laboratories across Kenyan counties.',
        image: {
          id: 'P1',
          webpSrcSet:
            '/images/pillar-human-480.webp 480w, /images/pillar-human-768.webp 768w, /images/pillar-human-1280.webp 1280w',
          fallbackSrc: '/images/pillar-human-768.jpg',
          width: 768,
          height: 576,
          sizes: '(max-width: 767px) 100vw, 33vw',
          alt: 'Health worker preparing a specimen in a Kenyan clinic.',
        },
      },
      {
        id: 'animal',
        title: 'Animal health',
        description:
          'Livestock and poultry isolates collected by veterinary officers at farms, cooperatives and abattoir sentinel sites.',
        image: {
          id: 'P2',
          webpSrcSet:
            '/images/pillar-animal-480.webp 480w, /images/pillar-animal-768.webp 768w, /images/pillar-animal-1280.webp 1280w',
          fallbackSrc: '/images/pillar-animal-768.jpg',
          width: 768,
          height: 576,
          sizes: '(max-width: 767px) 100vw, 33vw',
          alt: 'Veterinary officer examining cattle on a Kenyan farm.',
        },
      },
      {
        id: 'environment',
        title: 'Environment',
        description:
          'Water, soil and wastewater samples gathered from rivers, boreholes, dams and downstream effluent sites.',
        image: {
          id: 'P3',
          webpSrcSet:
            '/images/pillar-environment-480.webp 480w, /images/pillar-environment-768.webp 768w, /images/pillar-environment-1280.webp 1280w',
          fallbackSrc: '/images/pillar-environment-768.jpg',
          width: 768,
          height: 576,
          sizes: '(max-width: 767px) 100vw, 33vw',
          alt: 'Technician collecting a water sample from a river.',
        },
      },
    ] satisfies OneHealthPillar[],
  },

  whoUsesIt: {
    heading: 'Who uses it',
    subheading:
      'Role-separated access keeps clinical workflows, analytics, and national administration distinct.',
    roles: [
      {
        id: 'clinician',
        title: 'Clinician',
        description:
          'Submits isolate records, reviews MDR risk estimates with explanations, and tracks patient episodes.',
      },
      {
        id: 'laboratory',
        title: 'Laboratory',
        description:
          'Processes confirmatory culture queues and records final antimicrobial susceptibility outcomes.',
      },
      {
        id: 'analyst',
        title: 'Analyst',
        description:
          'Monitors county resistance trends, data completeness, and WHO GLASS-aligned exports.',
      },
      {
        id: 'admin',
        title: 'County and national administrator',
        description:
          'Manages role access, alert escalation routing, audit trails, and self-hosted governance.',
      },
    ] satisfies RoleSummary[],
  },

  safetyAndPrivacy: {
    heading: 'Safety and privacy',
    clinicalDisclaimer:
      'Decision support only. Not a diagnosis. Confirm with laboratory culture and susceptibility results before changing treatment.',
    points: [
      'Decision support only — predictions and rule-based estimates never replace confirmatory culture and susceptibility testing.',
      'No patient names or national identification numbers are collected; records are keyed strictly by random hashed identifiers.',
      'Full audit trail of privileged actions, outcome confirmations, and data exports.',
      'Data subject export and deletion workflows built for Kenya Data Protection Act 2019 compliance.',
      'Designed for self-hosted deployment within Kenya with zero third-party trackers or cookies on this page.',
    ],
    privacyLinkLabel: 'Read the full Privacy Notice',
  },

  finalCta: {
    heading: "Ready to work with your county's data?",
    subhead:
      'Sign in with your Ministry of Health, county surveillance, or laboratory account.',
    buttonLabel: 'Sign in',
    signedInButtonLabel: 'Go to dashboard',
  },

  footer: {
    contactsHeading: 'Contacts',
    contacts: [
      { label: 'Technical support', email: 'tech@amrnexus.org' },
      { label: 'Data Protection Officer', email: 'dpo@amrnexus.org' },
      { label: 'Ministry of Health', email: 'amr@health.go.ke' },
    ] satisfies ContactEntry[],
    links: [
      { label: 'Privacy', to: '/privacy' },
      { label: 'Sign in', to: '/login' },
    ],
  },
} as const;
