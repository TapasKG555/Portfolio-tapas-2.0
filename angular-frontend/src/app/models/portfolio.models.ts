export const PORTFOLIO_CATEGORIES = [
  'Technical Documentation',
  'Whitepapers',
  'Case Studies',
  'Product Documentation',
  'Technical Blogs',
  'Brochures',
  'One-pagers',
  'Tutorials',
  'Research Reports',
] as const;

export type PortfolioCategory = string;
export type DocumentStatus = 'draft' | 'published' | 'unpublished';
export type ResumeStatus = 'draft' | 'published' | 'archived';

export interface SectionVisibility {
  showStatsRow: boolean;
  showAboutSection: boolean;
  showSkillsSection: boolean;
  showProjectsSection: boolean;
  showRecentDocsSection: boolean;
  showContactBanner: boolean;
}

export type PortfolioVisibility = 'public' | 'private';
export type ShareLinkAccessType = 'anyone' | 'email';

export interface ShareLinkDTO {
  id: string;
  token: string;
  label: string;
  accessType: ShareLinkAccessType;
  allowedEmails: string[];
  expiresAt: string | null;
  revoked: boolean;
  createdAt: string;
  lastAccessedAt: string | null;
  accessCount: number;
}

export interface PortfolioAccessSettingsDTO {
  visibility: PortfolioVisibility;
  shareLinks: ShareLinkDTO[];
}

export interface SiteContent {
  fullName: string;
  headline: string;
  intro: string;
  location: string;
  availabilityNote: string;
  email: string;
  linkedinUrl: string;
  heroImageUrl: string;
  heroPrimaryCtaLabel: string;
  heroSecondaryCtaLabel: string;
  statsLabels: {
    experienceLabel: string;
    projectsLabel: string;
    categoriesLabel: string;
    documentsLabel: string;
  };
  aboutKicker: string;
  aboutHeading: string;
  aboutParagraphs: string[];
  aboutCtaLabel: string;
  experienceYears: string;
  experienceHighlights: Array<{ title: string; summary: string }>;
  skillsKicker: string;
  skillsHeading: string;
  skillsSubtitle: string;
  skillGroups: Array<{ group: string; items: string[] }>;
  tools: string[];
  projectsKicker: string;
  projectsHeading: string;
  projectsPageIntro: string;
  portfolioKicker: string;
  portfolioHeading: string;
  portfolioPageIntro: string;
  categories: string[];
  contactBannerHeading: string;
  contactBannerButtonLabel: string;
  footerCopyrightNote: string;
  seoTitle: string;
  seoDescription: string;
  sectionVisibility: SectionVisibility;
}

export const DEFAULT_HERO_IMAGE_URL =
  '/assets/images/hero_editorial_desk_1798135542300.jpg';

export interface PortfolioDocument {
  id: string;
  title: string;
  description: string;
  category: string;
  projectName: string;
  author: string;
  tags: string[];
  originalFilename: string;
  fileSizeBytes: number;
  status: DocumentStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  pdfUrl: string;
  downloadUrl: string;
  thumbnailUrl: string | null;
}

export interface PortfolioProject {
  id: string;
  slug: string;
  title: string;
  description: string;
  industry: string;
  contribution: string;
  thumbnailUrl: string | null;
  status: 'draft' | 'published';
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  relatedDocuments?: PortfolioDocument[];
}

export interface ResumeDocument {
  id: string;
  title: string;
  versionLabel: string;
  originalFilename: string;
  fileSizeBytes: number;
  status: ResumeStatus;
  createdAt: string;
  publishedAt: string | null;
  pdfUrl: string;
  downloadUrl: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  company: string;
  subject: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface PublicSiteResponse {
  content: SiteContent;
  projects: PortfolioProject[];
  activeResume: ResumeDocument | null;
  recentDocuments: PortfolioDocument[];
  totalPublishedDocuments: number;
}

export interface AdminOverview {
  totalDocuments: number;
  publishedDocuments: number;
  draftDocuments: number;
  unpublishedDocuments: number;
  categoriesUsed: number;
  totalCategories: number;
  projectsCount: number;
  unreadMessages: number;
  activeResume: ResumeDocument | null;
  recentDocuments: PortfolioDocument[];
}

export const DEFAULT_SITE_CONTENT: SiteContent = {
  fullName: 'Tapas Kumar Ghosh',
  headline: 'Technical Writer | B2B Content Specialist | Technical Content Strategist',
  intro:
    'I transform complex technical concepts into clear, engaging and user-focused documentation and content for enterprise technology solutions.',
  location: 'India · Available for global remote collaboration',
  availabilityNote: 'Open to full-time roles and enterprise technical writing engagements.',
  email: 'tapas.ghosh4154@gmail.com',
  linkedinUrl: 'https://www.linkedin.com/',
  heroImageUrl: DEFAULT_HERO_IMAGE_URL,
  heroPrimaryCtaLabel: 'View Portfolio',
  heroSecondaryCtaLabel: 'Download Resume',
  statsLabels: {
    experienceLabel: 'Years professional writing experience',
    projectsLabel: 'Enterprise focus areas',
    categoriesLabel: 'Portfolio document categories',
    documentsLabel: 'Published PDF samples',
  },
  aboutKicker: 'About',
  aboutHeading: 'Clear writing built for complex enterprise systems.',
  aboutParagraphs: [
    'With 3.5+ years of professional writing experience, I partner with engineering, product, and business teams to turn intricate enterprise software and technology solutions into structured, accessible content.',
    'My work spans technical documentation, product guides, B2B SaaS content development, technical marketing collateral, and deep subject-matter research. Every deliverable is written for clarity, accuracy, and the real needs of both technical evaluators and business decision-makers.',
    'From single-sourcing documentation workflows in MadCap Flare to executive whitepapers and customer case studies, I focus on creating reliable, maintainable content that helps organizations communicate with precision.',
  ],
  aboutCtaLabel: 'Read full profile',
  experienceYears: '3.5+',
  experienceHighlights: [
    {
      title: 'Technical Documentation',
      summary:
        'Structured user guides, product documentation, tutorials, technical articles, and release notes aligned with product lifecycles.',
    },
    {
      title: 'Enterprise Technology Content',
      summary:
        'Content addressing integration, migration, and ERP platforms across technical and executive audiences.',
    },
    {
      title: 'B2B SaaS Content & Collateral',
      summary:
        'Whitepapers, case studies, brochures, one-pagers, website copy, landing pages, and product marketing materials.',
    },
    {
      title: 'Research & Stakeholder Collaboration',
      summary:
        'Close collaboration with engineers, solution architects, and business stakeholders to ensure technical accuracy.',
    },
  ],
  skillsKicker: 'Capabilities',
  skillsHeading: 'Skills and expertise',
  skillsSubtitle:
    'Focused on accuracy, structure, and readability across enterprise documentation and B2B content lifecycles.',
  skillGroups: [
    {
      group: 'Technical Writing',
      items: [
        'Technical documentation',
        'Product documentation',
        'User guides',
        'Tutorials',
        'Technical articles',
        'Release notes',
      ],
    },
    {
      group: 'B2B Content',
      items: [
        'Whitepapers',
        'Case studies',
        'Brochures',
        'One-pagers',
        'Website content',
        'Landing pages',
        'Product marketing content',
      ],
    },
    {
      group: 'Strategy & Craft',
      items: [
        'Content research',
        'Content strategy',
        'SEO',
        'Editing and proofreading',
        'AI-assisted content development',
      ],
    },
  ],
  tools: ['MadCap Flare', 'Microsoft Word', 'SharePoint', 'draw.io', 'AI productivity tools'],
  projectsKicker: 'Selected Work',
  projectsHeading: 'Featured projects',
  projectsPageIntro:
    'Structured overview of focus areas across enterprise integration, ERP, B2B SaaS marketing, whitepapers, and product documentation. Update placeholder entries anytime from the admin dashboard.',
  portfolioKicker: 'Portfolio Library',
  portfolioHeading: 'Latest published samples',
  portfolioPageIntro:
    'Filter by category, search by topic or project, preview PDFs directly in your browser, and download copies. Only approved published documents appear here.',
  categories: [...PORTFOLIO_CATEGORIES],
  contactBannerHeading: 'Looking for clear technical documentation or B2B content?',
  contactBannerButtonLabel: 'Start a Conversation',
  footerCopyrightNote: 'All rights reserved.',
  seoTitle: 'Tapas Kumar Ghosh — Technical Writer & B2B Content Specialist',
  seoDescription:
    'Portfolio of Tapas Kumar Ghosh, a Technical Writer and B2B Content Specialist transforming complex enterprise technology into clear documentation and strategic content.',
  sectionVisibility: {
    showStatsRow: true,
    showAboutSection: true,
    showSkillsSection: true,
    showProjectsSection: true,
    showRecentDocsSection: true,
    showContactBanner: true,
  },
};

export function normalizeSiteContent(raw: Partial<SiteContent> | null | undefined): SiteContent {
  const input = raw ?? {};
  return {
    ...DEFAULT_SITE_CONTENT,
    ...input,
    statsLabels: {
      ...DEFAULT_SITE_CONTENT.statsLabels,
      ...(input.statsLabels ?? {}),
    },
    sectionVisibility: {
      ...DEFAULT_SITE_CONTENT.sectionVisibility,
      ...(input.sectionVisibility ?? {}),
    },
    categories:
      Array.isArray(input.categories) && input.categories.length > 0
        ? input.categories
        : [...PORTFOLIO_CATEGORIES],
    aboutParagraphs:
      Array.isArray(input.aboutParagraphs) && input.aboutParagraphs.length > 0
        ? input.aboutParagraphs
        : [...DEFAULT_SITE_CONTENT.aboutParagraphs],
    experienceHighlights:
      Array.isArray(input.experienceHighlights) && input.experienceHighlights.length > 0
        ? input.experienceHighlights.map((h) => ({ ...h }))
        : DEFAULT_SITE_CONTENT.experienceHighlights.map((h) => ({ ...h })),
    skillGroups:
      Array.isArray(input.skillGroups) && input.skillGroups.length > 0
        ? input.skillGroups.map((g) => ({ group: g.group, items: [...g.items] }))
        : DEFAULT_SITE_CONTENT.skillGroups.map((g) => ({ group: g.group, items: [...g.items] })),
    tools:
      Array.isArray(input.tools) && input.tools.length > 0
        ? [...input.tools]
        : [...DEFAULT_SITE_CONTENT.tools],
    heroImageUrl: input.heroImageUrl || DEFAULT_HERO_IMAGE_URL,
  };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function isSpreadsheetFilename(filename: string | null | undefined): boolean {
  if (!filename) return false;
  return /\.(xlsx|xls|csv)$/i.test(filename.trim());
}

export function getDocumentDownloadLabel(filename: string | null | undefined): string {
  const lower = (filename || '').toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'Download Excel';
  if (lower.endsWith('.csv')) return 'Download CSV';
  return 'Download PDF';
}
