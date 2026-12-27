import { z } from 'zod';

export const uuidSchema = z.string().uuid();

export function isValidUuid(value: string): boolean {
  return uuidSchema.safeParse(value).success;
}

export function isPdfMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export function detectDocumentMimeFromUpload(
  buffer: Buffer,
  originalFilename: string,
): string | null {
  const lower = originalFilename.trim().toLowerCase();
  if (isPdfMagicBytes(buffer)) {
    return 'application/pdf';
  }
  // OOXML .xlsx (ZIP archive header)
  if (
    lower.endsWith('.xlsx') &&
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
      (buffer[2] === 0x05 && buffer[3] === 0x06) ||
      (buffer[2] === 0x07 && buffer[3] === 0x08))
  ) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  // Legacy Excel .xls (OLE2 Compound File Binary header)
  if (
    lower.endsWith('.xls') &&
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1
  ) {
    return 'application/vnd.ms-excel';
  }
  // Plain-text CSV (reject binary files with null bytes)
  if (lower.endsWith('.csv') && buffer.length > 0) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    if (!sample.includes(0x00)) {
      return 'text/csv; charset=utf-8';
    }
  }
  return null;
}

export function detectImageMimeFromBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\r\n\t\0"]/g, '')
    .replace(/[^a-zA-Z0-9._\- ()]/g, '_')
    .trim();
  return cleaned.slice(0, 120) || 'document';
}

export function isSafeUrl(url: string | null | undefined): boolean {
  if (!url) return true;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const documentMetadataSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(200),
  description: z.string().trim().max(2000).default(''),
  category: z.string().trim().min(2, 'Please select or enter a category.').max(80),
  projectName: z.string().trim().max(160).default(''),
  author: z.string().trim().max(120).default('Tapas Kumar Ghosh'),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  status: z.enum(['draft', 'published', 'unpublished']).default('draft'),
});

export const projectInputSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(5).max(3000),
  industry: z.string().trim().min(2).max(160),
  contribution: z.string().trim().min(2).max(1000),
  thumbnailUrl: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .refine((val) => isSafeUrl(val), 'Invalid thumbnail URL scheme.'),
  status: z.enum(['draft', 'published']).default('published'),
  displayOrder: z.number().int().min(0).max(999).default(0),
});

export const siteContentSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  headline: z.string().trim().min(2).max(260),
  intro: z.string().trim().min(10).max(1200),
  location: z.string().trim().max(200),
  availabilityNote: z.string().trim().max(300),
  email: z.string().trim().email('Please provide a valid email address.').max(160),
  linkedinUrl: z
    .string()
    .trim()
    .max(300)
    .refine((val) => !val || isSafeUrl(val), 'LinkedIn URL must start with https:// or http://'),
  heroImageUrl: z
    .string()
    .trim()
    .max(500)
    .refine((val) => !val || isSafeUrl(val), 'Invalid hero image URL.'),
  heroPrimaryCtaLabel: z.string().trim().min(1).max(60),
  heroSecondaryCtaLabel: z.string().trim().min(1).max(60),
  statsLabels: z.object({
    experienceLabel: z.string().trim().min(1).max(120),
    projectsLabel: z.string().trim().min(1).max(120),
    categoriesLabel: z.string().trim().min(1).max(120),
    documentsLabel: z.string().trim().min(1).max(120),
  }),
  aboutKicker: z.string().trim().min(1).max(80),
  aboutHeading: z.string().trim().min(2).max(240),
  aboutParagraphs: z.array(z.string().trim().min(1).max(2000)).min(1).max(12),
  aboutCtaLabel: z.string().trim().min(1).max(80),
  experienceYears: z.string().trim().min(1).max(20),
  experienceHighlights: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(120),
        summary: z.string().trim().min(5).max(600),
      }),
    )
    .min(1)
    .max(12),
  skillsKicker: z.string().trim().min(1).max(80),
  skillsHeading: z.string().trim().min(2).max(180),
  skillsSubtitle: z.string().trim().max(400),
  skillGroups: z
    .array(
      z.object({
        group: z.string().trim().min(1).max(100),
        items: z.array(z.string().trim().min(1).max(80)).min(1).max(30),
      }),
    )
    .min(1)
    .max(8),
  tools: z.array(z.string().trim().min(1).max(80)).min(1).max(40),
  projectsKicker: z.string().trim().min(1).max(80),
  projectsHeading: z.string().trim().min(2).max(180),
  projectsPageIntro: z.string().trim().max(600),
  portfolioKicker: z.string().trim().min(1).max(80),
  portfolioHeading: z.string().trim().min(2).max(180),
  portfolioPageIntro: z.string().trim().max(600),
  categories: z.array(z.string().trim().min(2).max(80)).min(1).max(25),
  contactBannerHeading: z.string().trim().min(2).max(240),
  contactBannerButtonLabel: z.string().trim().min(1).max(80),
  footerCopyrightNote: z.string().trim().max(200),
  seoTitle: z.string().trim().min(2).max(160),
  seoDescription: z.string().trim().max(320),
  sectionVisibility: z.object({
    showStatsRow: z.boolean(),
    showAboutSection: z.boolean(),
    showSkillsSection: z.boolean(),
    showProjectsSection: z.boolean(),
    showRecentDocsSection: z.boolean(),
    showContactBanner: z.boolean(),
  }),
});

export const contactFormSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name.').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  company: z.string().trim().max(160).default(''),
  subject: z.string().trim().min(2, 'Please enter a subject.').max(200),
  message: z.string().trim().min(10, 'Message must be at least 10 characters.').max(4000),
});

export const resumeMetadataSchema = z.object({
  title: z.string().trim().min(2).max(200),
  versionLabel: z.string().trim().min(1).max(60).default('Current'),
  status: z.enum(['draft', 'published']).default('draft'),
});
