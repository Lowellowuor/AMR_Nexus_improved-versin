import { WELCOME_CONTENT } from '@/src/pages/welcome/content';

export type SearchResultCategory =
  | 'Capability'
  | 'Standard'
  | 'Glossary'
  | 'One Health'
  | 'Role'
  | 'FAQ'
  | 'Resource';

export interface WelcomeSearchItem {
  id: string;
  title: string;
  summary: string;
  category: SearchResultCategory;
  route: string;
  keywords: string;
  external?: boolean;
}

export function buildWelcomeSearchIndex(): WelcomeSearchItem[] {
  const items: WelcomeSearchItem[] = [];

  for (const cap of WELCOME_CONTENT.whatItDoes.items) {
    items.push({
      id: `cap-${cap.id}`,
      title: cap.title,
      summary: cap.description,
      category: 'Capability',
      route: '/welcome/capabilities',
      keywords: `${cap.title} ${cap.meta} ${cap.description}`.toLowerCase(),
    });
  }

  for (const spec of WELCOME_CONTENT.howItWorks.standardsSpecs) {
    items.push({
      id: `std-${spec.id}`,
      title: `${spec.tabLabel}: ${spec.title}`,
      summary: spec.summary,
      category: 'Standard',
      route: `/welcome/capabilities?std=${encodeURIComponent(spec.id)}#standards`,
      keywords: `${spec.tabLabel} ${spec.title} ${spec.edition} ${spec.summary} ${spec.criteria.join(' ')}`.toLowerCase(),
    });
  }

  for (const term of WELCOME_CONTENT.aboutAmr.glossary) {
    items.push({
      id: `gls-${term.id}`,
      title: `${term.term} — ${term.fullForm}`,
      summary: term.definition,
      category: 'Glossary',
      route: `/welcome/one-health?term=${encodeURIComponent(term.id)}#about-amr`,
      keywords: `${term.term} ${term.fullForm} ${term.definition}`.toLowerCase(),
    });
  }

  for (const pillar of WELCOME_CONTENT.oneHealth.pillars) {
    items.push({
      id: `oh-${pillar.id}`,
      title: pillar.title,
      summary: pillar.description,
      category: 'One Health',
      route: '/welcome/one-health#one-health',
      keywords: `${pillar.title} ${pillar.standardNote} ${pillar.description}`.toLowerCase(),
    });
  }

  for (const role of WELCOME_CONTENT.whoUsesIt.roles) {
    items.push({
      id: `role-${role.id}`,
      title: role.title,
      summary: role.description,
      category: 'Role',
      route: `/welcome/safety?role=${encodeURIComponent(role.id)}#who-uses-it`,
      keywords: `${role.title} ${role.scope} ${role.description} ${role.guardrails.join(' ')}`.toLowerCase(),
    });
  }

  for (const faq of WELCOME_CONTENT.onboardingFaq.items) {
    items.push({
      id: `faq-${faq.id}`,
      title: faq.question,
      summary: faq.answer,
      category: 'FAQ',
      route: `/welcome/access?faq=${encodeURIComponent(faq.id)}#getting-started`,
      keywords: `${faq.question} ${faq.answer}`.toLowerCase(),
    });
  }

  items.push(
    {
      id: 'res-catalog',
      title: 'Download Feature Catalog (PDF)',
      summary: 'Complete 35-page directory, 4-role RBAC matrix, and capability reference.',
      category: 'Resource',
      route: '/docs/AMR_Nexus_Feature_Catalog.pdf',
      keywords: 'pdf catalog documentation download features pages matrix'.toLowerCase(),
      external: true,
    },
    {
      id: 'res-privacy',
      title: 'Privacy Notice & DPIA Summary',
      summary: 'Kenya Data Protection Act 2019 & Digital Health Act 2023 statutory notice.',
      category: 'Resource',
      route: '/privacy',
      keywords: 'privacy dpia dpa 2019 legal compliance pseudonymisation geomasking'.toLowerCase(),
    },
    {
      id: 'res-login',
      title: 'Authorized Sign In & Role Inspector',
      summary: 'Sign in with Ministry of Health, county, hospital, or laboratory credentials.',
      category: 'Resource',
      route: '/login',
      keywords: 'login sign in access credentials role permissions account'.toLowerCase(),
    }
  );

  return items;
}

export function filterWelcomeSearch(query: string, index: WelcomeSearchItem[]): WelcomeSearchItem[] {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return [];
  const tokens = cleaned.split(/\s+/).filter(Boolean);

  return index
    .filter((item) => tokens.every((tok) => item.keywords.includes(tok)))
    .sort((a, b) => {
      const aTitle = a.title.toLowerCase().includes(cleaned) ? 0 : 1;
      const bTitle = b.title.toLowerCase().includes(cleaned) ? 0 : 1;
      return aTitle - bTitle;
    })
    .slice(0, 8);
}
