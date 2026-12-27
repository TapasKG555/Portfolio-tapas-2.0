import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { isMongoEnabled } from './mongo.ts';
import * as mongoRepo from './mongo-repository.ts';
import {
  contactMessages,
  portfolioDocuments,
  portfolioProjects,
  resumeDocuments,
  siteSettings,
  storedFiles,
} from './schema.ts';
import {
  DEFAULT_HERO_IMAGE_URL,
  DEFAULT_PROJECTS,
  DEFAULT_SITE_CONTENT,
  normalizeSiteContent,
  type DocumentStatus,
  type PortfolioAccessSettingsDTO,
  type PortfolioVisibility,
  type PublicDocumentDTO,
  type PublicProjectDTO,
  type PublicResumeDTO,
  type ShareLinkAccessType,
  type ShareLinkDTO,
  type SiteContent,
} from '../shared/constants.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureDefaultsSeeded(): Promise<void> {
  if (isMongoEnabled()) return mongoRepo.ensureDefaultsSeeded();
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        await db
          .insert(siteSettings)
          .values({
            settingKey: 'site_content',
            settingValue: DEFAULT_SITE_CONTENT,
          })
          .onConflictDoNothing({ target: siteSettings.settingKey });

        const existingProjects = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(portfolioProjects);

        if ((existingProjects[0]?.count ?? 0) === 0) {
          for (const proj of DEFAULT_PROJECTS) {
            await db
              .insert(portfolioProjects)
              .values({
                slug: proj.slug,
                title: proj.title,
                description: proj.description,
                industry: proj.industry,
                contribution: proj.contribution,
                thumbnailUrl: proj.thumbnailUrl,
                status: 'published',
                displayOrder: proj.displayOrder,
              })
              .onConflictDoNothing({ target: portfolioProjects.slug });
          }
        }
      } catch (error) {
        seedPromise = null;
        console.error('Failed to seed default site records:', error);
        throw new Error('Unable to initialize portfolio data.', { cause: error });
      }
    })();
  }
  return seedPromise;
}

function mapDocToDTO(
  row: typeof portfolioDocuments.$inferSelect,
  isAdmin = false,
): PublicDocumentDTO {
  const basePdfUrl = isAdmin
    ? `/api/admin/files/${row.fileId}`
    : `/api/files/public/document-pdf/${row.id}`;
  const thumbUrl = row.thumbnailFileId
    ? isAdmin
      ? `/api/admin/files/${row.thumbnailFileId}`
      : `/api/files/public/document-thumb/${row.id}`
    : null;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    projectName: row.projectName,
    author: row.author,
    tags: row.tags ?? [],
    originalFilename: row.originalFilename,
    fileSizeBytes: row.fileSizeBytes,
    status: row.status as DocumentStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    pdfUrl: basePdfUrl,
    downloadUrl: `${basePdfUrl}?download=1`,
    thumbnailUrl: thumbUrl,
  };
}

function mapResumeToDTO(
  row: typeof resumeDocuments.$inferSelect,
  isAdmin = false,
): PublicResumeDTO {
  const basePdfUrl = isAdmin
    ? `/api/admin/files/${row.fileId}`
    : `/api/files/public/resume-pdf/${row.id}`;

  return {
    id: row.id,
    title: row.title,
    versionLabel: row.versionLabel,
    originalFilename: row.originalFilename,
    fileSizeBytes: row.fileSizeBytes,
    status: row.status as 'draft' | 'published' | 'archived',
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    pdfUrl: basePdfUrl,
    downloadUrl: `${basePdfUrl}?download=1`,
  };
}

function mapProjectToDTO(
  row: typeof portfolioProjects.$inferSelect,
  isAdmin = false,
): PublicProjectDTO {
  const thumbUrl = row.thumbnailFileId
    ? isAdmin
      ? `/api/admin/files/${row.thumbnailFileId}`
      : `/api/files/public/project-thumb/${row.id}`
    : row.thumbnailUrl || null;

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    industry: row.industry,
    contribution: row.contribution,
    thumbnailUrl: thumbUrl,
    status: row.status as 'draft' | 'published',
    displayOrder: row.displayOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getSiteContent(): Promise<SiteContent> {
  if (isMongoEnabled()) return mongoRepo.getSiteContent();
  try {
    await ensureDefaultsSeeded();
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.settingKey, 'site_content'))
      .limit(1);
    if (!rows[0]) return DEFAULT_SITE_CONTENT;
    return normalizeSiteContent(rows[0].settingValue as Partial<SiteContent>);
  } catch (error) {
    console.error('Failed to read site settings:', error);
    throw new Error('Failed to load website content.', { cause: error });
  }
}

export async function updateSiteContent(content: SiteContent): Promise<SiteContent> {
  if (isMongoEnabled()) return mongoRepo.updateSiteContent(content);
  try {
    const normalized = normalizeSiteContent(content);
    const result = await db
      .insert(siteSettings)
      .values({
        settingKey: 'site_content',
        settingValue: normalized,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: siteSettings.settingKey,
        set: {
          settingValue: normalized,
          updatedAt: new Date(),
        },
      })
      .returning();
    return normalizeSiteContent(result[0].settingValue as Partial<SiteContent>);
  } catch (error) {
    console.error('Failed to update site settings:', error);
    throw new Error('Failed to save website content.', { cause: error });
  }
}

export async function saveHeroImage(file: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<string> {
  if (isMongoEnabled()) return mongoRepo.saveHeroImage(file);
  try {
    return await db.transaction(async (tx) => {
      const prevRows = await tx
        .select()
        .from(siteSettings)
        .where(eq(siteSettings.settingKey, 'hero_image_file_id'))
        .limit(1);
      const prevFileId = (prevRows[0]?.settingValue as { fileId?: string } | undefined)?.fileId;

      const [stored] = await tx
        .insert(storedFiles)
        .values({
          bucket: 'portfolio-thumbnails',
          originalFilename: file.filename,
          mimeType: file.mimeType,
          sizeBytes: file.buffer.length,
          data: file.buffer,
        })
        .returning({ id: storedFiles.id });

      await tx
        .insert(siteSettings)
        .values({
          settingKey: 'hero_image_file_id',
          settingValue: { fileId: stored.id },
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: siteSettings.settingKey,
          set: { settingValue: { fileId: stored.id }, updatedAt: new Date() },
        });

      const currentRows = await tx
        .select()
        .from(siteSettings)
        .where(eq(siteSettings.settingKey, 'site_content'))
        .limit(1);
      const merged = normalizeSiteContent(
        currentRows[0]?.settingValue as Partial<SiteContent> | undefined,
      );
      const heroImageUrl = `/api/files/public/site-hero?v=${Date.now()}`;
      await tx
        .insert(siteSettings)
        .values({
          settingKey: 'site_content',
          settingValue: { ...merged, heroImageUrl },
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: siteSettings.settingKey,
          set: { settingValue: { ...merged, heroImageUrl }, updatedAt: new Date() },
        });

      if (prevFileId) {
        await tx.delete(storedFiles).where(eq(storedFiles.id, prevFileId));
      }
      return heroImageUrl;
    });
  } catch (error) {
    console.error('Failed to save hero image:', error);
    throw new Error('Failed to upload hero image.', { cause: error });
  }
}

export async function resetHeroImage(): Promise<string> {
  if (isMongoEnabled()) return mongoRepo.resetHeroImage();
  try {
    return await db.transaction(async (tx) => {
      const prevRows = await tx
        .select()
        .from(siteSettings)
        .where(eq(siteSettings.settingKey, 'hero_image_file_id'))
        .limit(1);
      const prevFileId = (prevRows[0]?.settingValue as { fileId?: string } | undefined)?.fileId;

      await tx
        .delete(siteSettings)
        .where(eq(siteSettings.settingKey, 'hero_image_file_id'));

      const currentRows = await tx
        .select()
        .from(siteSettings)
        .where(eq(siteSettings.settingKey, 'site_content'))
        .limit(1);
      const merged = normalizeSiteContent(
        currentRows[0]?.settingValue as Partial<SiteContent> | undefined,
      );
      await tx
        .insert(siteSettings)
        .values({
          settingKey: 'site_content',
          settingValue: { ...merged, heroImageUrl: DEFAULT_HERO_IMAGE_URL },
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: siteSettings.settingKey,
          set: {
            settingValue: { ...merged, heroImageUrl: DEFAULT_HERO_IMAGE_URL },
            updatedAt: new Date(),
          },
        });

      if (prevFileId) {
        await tx.delete(storedFiles).where(eq(storedFiles.id, prevFileId));
      }
      return DEFAULT_HERO_IMAGE_URL;
    });
  } catch (error) {
    console.error('Failed to reset hero image:', error);
    throw new Error('Failed to reset hero image.', { cause: error });
  }
}

export async function getSiteHeroImageFile() {
  if (isMongoEnabled()) return mongoRepo.getSiteHeroImageFile();
  try {
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.settingKey, 'hero_image_file_id'))
      .limit(1);
    const fileId = (rows[0]?.settingValue as { fileId?: string } | undefined)?.fileId;
    if (!fileId) return null;
    return await getStoredFileById(fileId);
  } catch (error) {
    console.error('Failed to retrieve hero image:', error);
    throw new Error('Failed to retrieve hero image.', { cause: error });
  }
}

export interface AdminPasswordCredential {
  username: string;
  salt: string;
  hash: string;
  updatedAt: string;
}

const ADMIN_CREDENTIAL_KEY = 'admin_password_credential';

export async function getAdminPasswordCredential(): Promise<AdminPasswordCredential | null> {
  if (isMongoEnabled()) return mongoRepo.getAdminPasswordCredential();
  try {
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.settingKey, ADMIN_CREDENTIAL_KEY))
      .limit(1);
    const value = rows[0]?.settingValue as Partial<AdminPasswordCredential> | undefined;
    if (
      !value ||
      typeof value.username !== 'string' ||
      typeof value.salt !== 'string' ||
      typeof value.hash !== 'string'
    ) {
      return null;
    }
    return {
      username: value.username,
      salt: value.salt,
      hash: value.hash,
      updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
    };
  } catch (error) {
    console.error('Failed to read admin password credential:', error);
    throw new Error('Failed to read admin credential state.', { cause: error });
  }
}

export async function claimInitialAdminPasswordCredential(
  credential: AdminPasswordCredential,
): Promise<boolean> {
  if (isMongoEnabled()) return mongoRepo.claimInitialAdminPasswordCredential(credential);
  try {
    const inserted = await db
      .insert(siteSettings)
      .values({
        settingKey: ADMIN_CREDENTIAL_KEY,
        settingValue: credential as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .onConflictDoNothing({ target: siteSettings.settingKey })
      .returning({ settingKey: siteSettings.settingKey });
    return inserted.length > 0;
  } catch (error) {
    console.error('Failed to save initial admin password credential:', error);
    throw new Error('Failed to save admin credentials.', { cause: error });
  }
}

export async function upsertAdminPasswordCredential(
  credential: AdminPasswordCredential,
): Promise<void> {
  if (isMongoEnabled()) return mongoRepo.upsertAdminPasswordCredential(credential);
  try {
    await db
      .insert(siteSettings)
      .values({
        settingKey: ADMIN_CREDENTIAL_KEY,
        settingValue: credential as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: siteSettings.settingKey,
        set: {
          settingValue: credential as unknown as Record<string, unknown>,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    console.error('Failed to update admin password credential:', error);
    throw new Error('Failed to update admin credentials.', { cause: error });
  }
}

const PORTFOLIO_ACCESS_KEY = 'portfolio_access_settings';

function normalizeAccessSettings(raw: unknown): PortfolioAccessSettingsDTO {
  const obj = (raw ?? {}) as Partial<PortfolioAccessSettingsDTO>;
  const visibility: PortfolioVisibility = obj.visibility === 'private' ? 'private' : 'public';
  const shareLinks: ShareLinkDTO[] = Array.isArray(obj.shareLinks)
    ? obj.shareLinks
        .filter((l): l is ShareLinkDTO => Boolean(l && typeof l.id === 'string' && typeof l.token === 'string'))
        .map((l) => ({
          id: l.id,
          token: l.token,
          label: typeof l.label === 'string' ? l.label : 'Shared Portfolio Link',
          accessType: l.accessType === 'email' ? 'email' : 'anyone',
          allowedEmails: Array.isArray(l.allowedEmails)
            ? l.allowedEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean)
            : [],
          expiresAt: typeof l.expiresAt === 'string' ? l.expiresAt : null,
          revoked: Boolean(l.revoked),
          createdAt: typeof l.createdAt === 'string' ? l.createdAt : new Date().toISOString(),
          lastAccessedAt: typeof l.lastAccessedAt === 'string' ? l.lastAccessedAt : null,
          accessCount: typeof l.accessCount === 'number' ? l.accessCount : 0,
        }))
    : [];
  return { visibility, shareLinks };
}

export async function getPortfolioAccessSettings(): Promise<PortfolioAccessSettingsDTO> {
  if (isMongoEnabled()) return mongoRepo.getPortfolioAccessSettings();
  try {
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.settingKey, PORTFOLIO_ACCESS_KEY))
      .limit(1);
    return normalizeAccessSettings(rows[0]?.settingValue);
  } catch (error) {
    console.error('Failed to read portfolio access settings:', error);
    return { visibility: 'public', shareLinks: [] };
  }
}

async function savePortfolioAccessSettings(
  next: PortfolioAccessSettingsDTO,
): Promise<PortfolioAccessSettingsDTO> {
  await db
    .insert(siteSettings)
    .values({
      settingKey: PORTFOLIO_ACCESS_KEY,
      settingValue: next as unknown as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: siteSettings.settingKey,
      set: {
        settingValue: next as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });
  return next;
}

export async function setPortfolioVisibility(
  visibility: PortfolioVisibility,
): Promise<PortfolioAccessSettingsDTO> {
  if (isMongoEnabled()) return mongoRepo.setPortfolioVisibility(visibility);
  const current = await getPortfolioAccessSettings();
  return savePortfolioAccessSettings({ ...current, visibility });
}

export async function createShareLink(input: {
  label: string;
  accessType: ShareLinkAccessType;
  allowedEmails: string[];
  expiresAt: string | null;
}): Promise<{ link: ShareLinkDTO; settings: PortfolioAccessSettingsDTO }> {
  if (isMongoEnabled()) return mongoRepo.createShareLink(input);
  const current = await getPortfolioAccessSettings();
  const link: ShareLinkDTO = {
    id: crypto.randomUUID(),
    token: crypto.randomBytes(24).toString('base64url'),
    label: input.label.trim() || 'Shared Portfolio Link',
    accessType: input.accessType,
    allowedEmails:
      input.accessType === 'email'
        ? Array.from(new Set(input.allowedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean)))
        : [],
    expiresAt: input.expiresAt,
    revoked: false,
    createdAt: new Date().toISOString(),
    lastAccessedAt: null,
    accessCount: 0,
  };
  const settings = await savePortfolioAccessSettings({
    ...current,
    shareLinks: [link, ...current.shareLinks],
  });
  return { link, settings };
}

export async function toggleShareLinkRevoked(
  id: string,
  revoked: boolean,
): Promise<PortfolioAccessSettingsDTO | null> {
  if (isMongoEnabled()) return mongoRepo.toggleShareLinkRevoked(id, revoked);
  const current = await getPortfolioAccessSettings();
  const idx = current.shareLinks.findIndex((l) => l.id === id);
  if (idx === -1) return null;
  const updatedLinks = current.shareLinks.map((l) => (l.id === id ? { ...l, revoked } : l));
  return savePortfolioAccessSettings({ ...current, shareLinks: updatedLinks });
}

export async function deleteShareLink(id: string): Promise<PortfolioAccessSettingsDTO | null> {
  if (isMongoEnabled()) return mongoRepo.deleteShareLink(id);
  const current = await getPortfolioAccessSettings();
  const exists = current.shareLinks.some((l) => l.id === id);
  if (!exists) return null;
  const updatedLinks = current.shareLinks.filter((l) => l.id !== id);
  return savePortfolioAccessSettings({ ...current, shareLinks: updatedLinks });
}

export async function recordShareLinkAccess(id: string): Promise<void> {
  if (isMongoEnabled()) return mongoRepo.recordShareLinkAccess(id);
  try {
    const current = await getPortfolioAccessSettings();
    const updatedLinks = current.shareLinks.map((l) =>
      l.id === id
        ? {
            ...l,
            accessCount: l.accessCount + 1,
            lastAccessedAt: new Date().toISOString(),
          }
        : l,
    );
    await savePortfolioAccessSettings({ ...current, shareLinks: updatedLinks });
  } catch {
    // Non-blocking analytics update
  }
}

export async function listPublishedDocuments(options: {
  category?: string;
  search?: string;
  project?: string;
  sort?: string;
}): Promise<PublicDocumentDTO[]> {
  if (isMongoEnabled()) return mongoRepo.listPublishedDocuments(options);
  try {
    const conditions = [eq(portfolioDocuments.status, 'published')];

    if (options.category && options.category !== 'All') {
      conditions.push(eq(portfolioDocuments.category, options.category));
    }

    if (options.project) {
      conditions.push(ilike(portfolioDocuments.projectName, `%${options.project}%`));
    }

    if (options.search && options.search.trim()) {
      const q = `%${options.search.trim()}%`;
      const searchCond = or(
        ilike(portfolioDocuments.title, q),
        ilike(portfolioDocuments.description, q),
        ilike(portfolioDocuments.projectName, q),
        ilike(portfolioDocuments.category, q),
      );
      if (searchCond) conditions.push(searchCond);
    }

    let orderExpr = desc(portfolioDocuments.publishedAt);
    if (options.sort === 'oldest') orderExpr = asc(portfolioDocuments.publishedAt);
    if (options.sort === 'title') orderExpr = asc(portfolioDocuments.title);

    const rows = await db
      .select()
      .from(portfolioDocuments)
      .where(and(...conditions))
      .orderBy(orderExpr, desc(portfolioDocuments.createdAt));

    return rows.map((r) => mapDocToDTO(r, false));
  } catch (error) {
    console.error('Failed to list published documents:', error);
    throw new Error('Failed to load portfolio documents.', { cause: error });
  }
}

export async function getPublishedDocumentById(id: string): Promise<PublicDocumentDTO | null> {
  if (isMongoEnabled()) return mongoRepo.getPublishedDocumentById(id);
  try {
    const rows = await db
      .select()
      .from(portfolioDocuments)
      .where(and(eq(portfolioDocuments.id, id), eq(portfolioDocuments.status, 'published')))
      .limit(1);
    return rows[0] ? mapDocToDTO(rows[0], false) : null;
  } catch (error) {
    console.error('Failed to load published document:', error);
    throw new Error('Failed to load document details.', { cause: error });
  }
}

export async function listAdminDocuments(options: {
  category?: string;
  status?: string;
  search?: string;
}): Promise<PublicDocumentDTO[]> {
  if (isMongoEnabled()) return mongoRepo.listAdminDocuments(options);
  try {
    const conditions = [];
    if (options.category && options.category !== 'All') {
      conditions.push(eq(portfolioDocuments.category, options.category));
    }
    if (options.status && options.status !== 'all') {
      conditions.push(eq(portfolioDocuments.status, options.status));
    }
    if (options.search && options.search.trim()) {
      const q = `%${options.search.trim()}%`;
      const cond = or(
        ilike(portfolioDocuments.title, q),
        ilike(portfolioDocuments.description, q),
        ilike(portfolioDocuments.projectName, q),
      );
      if (cond) conditions.push(cond);
    }

    const rows = await db
      .select()
      .from(portfolioDocuments)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(portfolioDocuments.updatedAt));

    return rows.map((r) => mapDocToDTO(r, true));
  } catch (error) {
    console.error('Failed to list admin documents:', error);
    throw new Error('Failed to load documents.', { cause: error });
  }
}

export async function createDocumentWithFiles(input: {
  title: string;
  description: string;
  category: string;
  projectName: string;
  author: string;
  tags: string[];
  status: DocumentStatus;
  pdf: { filename: string; mimeType: string; buffer: Buffer };
  thumbnail?: { filename: string; mimeType: string; buffer: Buffer } | null;
}): Promise<PublicDocumentDTO> {
  if (isMongoEnabled()) return mongoRepo.createDocumentWithFiles(input);
  try {
    return await db.transaction(async (tx) => {
      const [pdfRow] = await tx
        .insert(storedFiles)
        .values({
          bucket: 'portfolio-pdfs',
          originalFilename: input.pdf.filename,
          mimeType: input.pdf.mimeType || 'application/pdf',
          sizeBytes: input.pdf.buffer.length,
          data: input.pdf.buffer,
        })
        .returning({ id: storedFiles.id });

      let thumbId: string | null = null;
      if (input.thumbnail) {
        const [thumbRow] = await tx
          .insert(storedFiles)
          .values({
            bucket: 'portfolio-thumbnails',
            originalFilename: input.thumbnail.filename,
            mimeType: input.thumbnail.mimeType,
            sizeBytes: input.thumbnail.buffer.length,
            data: input.thumbnail.buffer,
          })
          .returning({ id: storedFiles.id });
        thumbId = thumbRow.id;
      }

      const now = new Date();
      const [docRow] = await tx
        .insert(portfolioDocuments)
        .values({
          title: input.title,
          description: input.description,
          category: input.category,
          projectName: input.projectName,
          author: input.author,
          tags: input.tags,
          fileId: pdfRow.id,
          thumbnailFileId: thumbId,
          originalFilename: input.pdf.filename,
          fileSizeBytes: input.pdf.buffer.length,
          status: input.status,
          createdAt: now,
          updatedAt: now,
          publishedAt: input.status === 'published' ? now : null,
        })
        .returning();

      return mapDocToDTO(docRow, true);
    });
  } catch (error) {
    console.error('Failed to create document:', error);
    throw new Error('Failed to upload and save document.', { cause: error });
  }
}

export async function updateDocumentRecord(
  id: string,
  updates: {
    title?: string;
    description?: string;
    category?: string;
    projectName?: string;
    author?: string;
    tags?: string[];
    status?: DocumentStatus;
  },
  newThumbnail?: { filename: string; mimeType: string; buffer: Buffer } | null,
): Promise<PublicDocumentDTO | null> {
  if (isMongoEnabled()) return mongoRepo.updateDocumentRecord(id, updates, newThumbnail);
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(portfolioDocuments)
        .where(eq(portfolioDocuments.id, id))
        .limit(1);

      if (!existing[0]) return null;
      const prev = existing[0];
      let oldThumbToDelete: string | null = null;
      let nextThumbId = prev.thumbnailFileId;

      if (newThumbnail) {
        const [thumbRow] = await tx
          .insert(storedFiles)
          .values({
            bucket: 'portfolio-thumbnails',
            originalFilename: newThumbnail.filename,
            mimeType: newThumbnail.mimeType,
            sizeBytes: newThumbnail.buffer.length,
            data: newThumbnail.buffer,
          })
          .returning({ id: storedFiles.id });
        oldThumbToDelete = prev.thumbnailFileId;
        nextThumbId = thumbRow.id;
      }

      const nextStatus = updates.status ?? (prev.status as DocumentStatus);
      const nextPublishedAt =
        nextStatus === 'published'
          ? prev.publishedAt ?? new Date()
          : prev.publishedAt;

      const [updated] = await tx
        .update(portfolioDocuments)
        .set({
          title: updates.title ?? prev.title,
          description: updates.description ?? prev.description,
          category: updates.category ?? prev.category,
          projectName: updates.projectName ?? prev.projectName,
          author: updates.author ?? prev.author,
          tags: updates.tags ?? prev.tags,
          thumbnailFileId: nextThumbId,
          status: nextStatus,
          publishedAt: nextPublishedAt,
          updatedAt: new Date(),
        })
        .where(eq(portfolioDocuments.id, id))
        .returning();

      if (oldThumbToDelete) {
        await tx.delete(storedFiles).where(eq(storedFiles.id, oldThumbToDelete));
      }

      return mapDocToDTO(updated, true);
    });
  } catch (error) {
    console.error('Failed to update document:', error);
    throw new Error('Failed to update document.', { cause: error });
  }
}

export async function replaceDocumentPdf(
  id: string,
  pdf: { filename: string; mimeType?: string; buffer: Buffer },
): Promise<PublicDocumentDTO | null> {
  if (isMongoEnabled()) return mongoRepo.replaceDocumentPdf(id, pdf);
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(portfolioDocuments)
        .where(eq(portfolioDocuments.id, id))
        .limit(1);

      if (!existing[0]) return null;
      const prevFileId = existing[0].fileId;

      const [newPdfRow] = await tx
        .insert(storedFiles)
        .values({
          bucket: 'portfolio-pdfs',
          originalFilename: pdf.filename,
          mimeType: pdf.mimeType || 'application/pdf',
          sizeBytes: pdf.buffer.length,
          data: pdf.buffer,
        })
        .returning({ id: storedFiles.id });

      const [updated] = await tx
        .update(portfolioDocuments)
        .set({
          fileId: newPdfRow.id,
          originalFilename: pdf.filename,
          fileSizeBytes: pdf.buffer.length,
          updatedAt: new Date(),
        })
        .where(eq(portfolioDocuments.id, id))
        .returning();

      await tx.delete(storedFiles).where(eq(storedFiles.id, prevFileId));
      return mapDocToDTO(updated, true);
    });
  } catch (error) {
    console.error('Failed to replace document PDF:', error);
    throw new Error('Failed to replace PDF file.', { cause: error });
  }
}

export async function deleteDocumentAndFiles(id: string): Promise<boolean> {
  if (isMongoEnabled()) return mongoRepo.deleteDocumentAndFiles(id);
  try {
    return await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(portfolioDocuments)
        .where(eq(portfolioDocuments.id, id))
        .returning();

      if (!deleted) return false;

      await tx.delete(storedFiles).where(eq(storedFiles.id, deleted.fileId));
      if (deleted.thumbnailFileId) {
        await tx.delete(storedFiles).where(eq(storedFiles.id, deleted.thumbnailFileId));
      }
      return true;
    });
  } catch (error) {
    console.error('Failed to delete document:', error);
    throw new Error('Failed to delete document and associated files.', { cause: error });
  }
}

export async function listProjects(includeDrafts: boolean): Promise<PublicProjectDTO[]> {
  if (isMongoEnabled()) return mongoRepo.listProjects(includeDrafts);
  try {
    await ensureDefaultsSeeded();
    const rows = await db
      .select()
      .from(portfolioProjects)
      .where(includeDrafts ? undefined : eq(portfolioProjects.status, 'published'))
      .orderBy(asc(portfolioProjects.displayOrder), desc(portfolioProjects.createdAt));

    return rows.map((r) => mapProjectToDTO(r, includeDrafts));
  } catch (error) {
    console.error('Failed to list projects:', error);
    throw new Error('Failed to load projects.', { cause: error });
  }
}

export async function createProject(
  input: {
    title: string;
    description: string;
    industry: string;
    contribution: string;
    thumbnailUrl?: string | null;
    status: 'draft' | 'published';
    displayOrder: number;
  },
  thumbnailFile?: { filename: string; mimeType: string; buffer: Buffer } | null,
): Promise<PublicProjectDTO> {
  if (isMongoEnabled()) return mongoRepo.createProject(input, thumbnailFile);
  try {
    return await db.transaction(async (tx) => {
      let thumbnailFileId: string | null = null;
      if (thumbnailFile) {
        const [img] = await tx
          .insert(storedFiles)
          .values({
            bucket: 'portfolio-thumbnails',
            originalFilename: thumbnailFile.filename,
            mimeType: thumbnailFile.mimeType,
            sizeBytes: thumbnailFile.buffer.length,
            data: thumbnailFile.buffer,
          })
          .returning({ id: storedFiles.id });
        thumbnailFileId = img.id;
      }

      const slugBase = input.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60);
      const slug = `${slugBase || 'project'}-${Date.now().toString(36)}`;

      const [created] = await tx
        .insert(portfolioProjects)
        .values({
          slug,
          title: input.title,
          description: input.description,
          industry: input.industry,
          contribution: input.contribution,
          thumbnailUrl: thumbnailFileId ? null : input.thumbnailUrl ?? null,
          thumbnailFileId,
          status: input.status,
          displayOrder: input.displayOrder,
        })
        .returning();

      return mapProjectToDTO(created, true);
    });
  } catch (error) {
    console.error('Failed to create project:', error);
    throw new Error('Failed to create project.', { cause: error });
  }
}

export async function updateProject(
  id: string,
  input: Partial<{
    title: string;
    description: string;
    industry: string;
    contribution: string;
    thumbnailUrl: string | null;
    status: 'draft' | 'published';
    displayOrder: number;
  }>,
  thumbnailFile?: { filename: string; mimeType: string; buffer: Buffer } | null,
): Promise<PublicProjectDTO | null> {
  if (isMongoEnabled()) return mongoRepo.updateProject(id, input, thumbnailFile);
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(portfolioProjects)
        .where(eq(portfolioProjects.id, id))
        .limit(1);
      if (!existing[0]) return null;
      const prev = existing[0];

      let nextThumbFileId = prev.thumbnailFileId;
      let oldThumbToDelete: string | null = null;
      let nextThumbUrl = input.thumbnailUrl !== undefined ? input.thumbnailUrl : prev.thumbnailUrl;

      if (thumbnailFile) {
        const [img] = await tx
          .insert(storedFiles)
          .values({
            bucket: 'portfolio-thumbnails',
            originalFilename: thumbnailFile.filename,
            mimeType: thumbnailFile.mimeType,
            sizeBytes: thumbnailFile.buffer.length,
            data: thumbnailFile.buffer,
          })
          .returning({ id: storedFiles.id });
        oldThumbToDelete = prev.thumbnailFileId;
        nextThumbFileId = img.id;
        nextThumbUrl = null;
      }

      const [updated] = await tx
        .update(portfolioProjects)
        .set({
          title: input.title ?? prev.title,
          description: input.description ?? prev.description,
          industry: input.industry ?? prev.industry,
          contribution: input.contribution ?? prev.contribution,
          thumbnailUrl: nextThumbUrl,
          thumbnailFileId: nextThumbFileId,
          status: input.status ?? prev.status,
          displayOrder: input.displayOrder ?? prev.displayOrder,
          updatedAt: new Date(),
        })
        .where(eq(portfolioProjects.id, id))
        .returning();

      if (oldThumbToDelete) {
        await tx.delete(storedFiles).where(eq(storedFiles.id, oldThumbToDelete));
      }

      return mapProjectToDTO(updated, true);
    });
  } catch (error) {
    console.error('Failed to update project:', error);
    throw new Error('Failed to update project.', { cause: error });
  }
}

export async function deleteProject(id: string): Promise<boolean> {
  if (isMongoEnabled()) return mongoRepo.deleteProject(id);
  try {
    return await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(portfolioProjects)
        .where(eq(portfolioProjects.id, id))
        .returning();
      if (!deleted) return false;
      if (deleted.thumbnailFileId) {
        await tx.delete(storedFiles).where(eq(storedFiles.id, deleted.thumbnailFileId));
      }
      return true;
    });
  } catch (error) {
    console.error('Failed to delete project:', error);
    throw new Error('Failed to delete project.', { cause: error });
  }
}

export async function getActivePublicResume(): Promise<PublicResumeDTO | null> {
  if (isMongoEnabled()) return mongoRepo.getActivePublicResume();
  try {
    const rows = await db
      .select()
      .from(resumeDocuments)
      .where(eq(resumeDocuments.status, 'published'))
      .orderBy(desc(resumeDocuments.publishedAt), desc(resumeDocuments.createdAt))
      .limit(1);
    return rows[0] ? mapResumeToDTO(rows[0], false) : null;
  } catch (error) {
    console.error('Failed to get active resume:', error);
    throw new Error('Failed to load active resume.', { cause: error });
  }
}

export async function listAdminResumes(): Promise<PublicResumeDTO[]> {
  if (isMongoEnabled()) return mongoRepo.listAdminResumes();
  try {
    const rows = await db
      .select()
      .from(resumeDocuments)
      .orderBy(desc(resumeDocuments.createdAt));
    return rows.map((r) => mapResumeToDTO(r, true));
  } catch (error) {
    console.error('Failed to list resumes:', error);
    throw new Error('Failed to load resume versions.', { cause: error });
  }
}

export async function createResumeUpload(input: {
  title: string;
  versionLabel: string;
  status: 'draft' | 'published';
  pdf: { filename: string; buffer: Buffer };
}): Promise<PublicResumeDTO> {
  if (isMongoEnabled()) return mongoRepo.createResumeUpload(input);
  try {
    return await db.transaction(async (tx) => {
      if (input.status === 'published') {
        await tx
          .update(resumeDocuments)
          .set({ status: 'archived' })
          .where(eq(resumeDocuments.status, 'published'));
      }

      const [fileRow] = await tx
        .insert(storedFiles)
        .values({
          bucket: 'resume-files',
          originalFilename: input.pdf.filename,
          mimeType: 'application/pdf',
          sizeBytes: input.pdf.buffer.length,
          data: input.pdf.buffer,
        })
        .returning({ id: storedFiles.id });

      const now = new Date();
      const [row] = await tx
        .insert(resumeDocuments)
        .values({
          title: input.title,
          versionLabel: input.versionLabel,
          fileId: fileRow.id,
          originalFilename: input.pdf.filename,
          fileSizeBytes: input.pdf.buffer.length,
          status: input.status,
          createdAt: now,
          publishedAt: input.status === 'published' ? now : null,
        })
        .returning();

      return mapResumeToDTO(row, true);
    });
  } catch (error) {
    console.error('Failed to upload resume:', error);
    throw new Error('Failed to upload resume.', { cause: error });
  }
}

export async function publishResumeVersion(id: string): Promise<PublicResumeDTO | null> {
  if (isMongoEnabled()) return mongoRepo.publishResumeVersion(id);
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(resumeDocuments)
        .where(eq(resumeDocuments.id, id))
        .limit(1);
      if (!existing[0]) return null;

      await tx
        .update(resumeDocuments)
        .set({ status: 'archived' })
        .where(eq(resumeDocuments.status, 'published'));

      const [updated] = await tx
        .update(resumeDocuments)
        .set({ status: 'published', publishedAt: new Date() })
        .where(eq(resumeDocuments.id, id))
        .returning();

      return mapResumeToDTO(updated, true);
    });
  } catch (error) {
    console.error('Failed to publish resume:', error);
    throw new Error('Failed to publish resume version.', { cause: error });
  }
}

export async function deleteResumeVersion(id: string): Promise<boolean> {
  if (isMongoEnabled()) return mongoRepo.deleteResumeVersion(id);
  try {
    return await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(resumeDocuments)
        .where(eq(resumeDocuments.id, id))
        .returning();
      if (!deleted) return false;
      await tx.delete(storedFiles).where(eq(storedFiles.id, deleted.fileId));
      return true;
    });
  } catch (error) {
    console.error('Failed to delete resume:', error);
    throw new Error('Failed to delete resume version.', { cause: error });
  }
}

export async function getAdminOverview() {
  if (isMongoEnabled()) return mongoRepo.getAdminOverview();
  try {
    await ensureDefaultsSeeded();
    const docs = await db
      .select()
      .from(portfolioDocuments)
      .orderBy(desc(portfolioDocuments.createdAt));
    const resumes = await db
      .select()
      .from(resumeDocuments)
      .where(eq(resumeDocuments.status, 'published'))
      .orderBy(desc(resumeDocuments.publishedAt))
      .limit(1);
    const messages = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(contactMessages)
      .where(eq(contactMessages.isRead, false));
    const projectsCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(portfolioProjects);

    const publishedCount = docs.filter((d) => d.status === 'published').length;
    const draftCount = docs.filter((d) => d.status === 'draft').length;
    const unpublishedCount = docs.filter((d) => d.status === 'unpublished').length;
    const categoriesUsed = new Set(docs.map((d) => d.category)).size;
    const siteContent = await getSiteContent();

    return {
      totalDocuments: docs.length,
      publishedDocuments: publishedCount,
      draftDocuments: draftCount,
      unpublishedDocuments: unpublishedCount,
      categoriesUsed,
      totalCategories: siteContent.categories.length,
      projectsCount: projectsCount[0]?.count ?? 0,
      unreadMessages: messages[0]?.count ?? 0,
      activeResume: resumes[0] ? mapResumeToDTO(resumes[0], true) : null,
      recentDocuments: docs.slice(0, 6).map((d) => mapDocToDTO(d, true)),
    };
  } catch (error) {
    console.error('Failed to load admin overview:', error);
    throw new Error('Failed to load dashboard statistics.', { cause: error });
  }
}

export async function getStoredFileById(fileId: string) {
  if (isMongoEnabled()) return mongoRepo.getStoredFileById(fileId);
  try {
    const rows = await db
      .select()
      .from(storedFiles)
      .where(eq(storedFiles.id, fileId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to fetch stored file:', error);
    throw new Error('Failed to retrieve file.', { cause: error });
  }
}

export async function getPublicFileRecord(
  kind: string,
  entityId: string,
) {
  if (isMongoEnabled()) return mongoRepo.getPublicFileRecord(kind, entityId);
  try {
    if (kind === 'document-pdf' || kind === 'document-thumb') {
      const docRows = await db
        .select()
        .from(portfolioDocuments)
        .where(
          and(
            eq(portfolioDocuments.id, entityId),
            eq(portfolioDocuments.status, 'published'),
          ),
        )
        .limit(1);
      const doc = docRows[0];
      if (!doc) return null;
      const targetFileId = kind === 'document-pdf' ? doc.fileId : doc.thumbnailFileId;
      if (!targetFileId) return null;
      return await getStoredFileById(targetFileId);
    }

    if (kind === 'resume-pdf') {
      const rows = await db
        .select()
        .from(resumeDocuments)
        .where(
          and(
            eq(resumeDocuments.id, entityId),
            eq(resumeDocuments.status, 'published'),
          ),
        )
        .limit(1);
      const resume = rows[0];
      if (!resume) return null;
      return await getStoredFileById(resume.fileId);
    }

    if (kind === 'project-thumb') {
      const rows = await db
        .select()
        .from(portfolioProjects)
        .where(
          and(
            eq(portfolioProjects.id, entityId),
            eq(portfolioProjects.status, 'published'),
          ),
        )
        .limit(1);
      const project = rows[0];
      if (!project || !project.thumbnailFileId) return null;
      return await getStoredFileById(project.thumbnailFileId);
    }

    return null;
  } catch (error) {
    console.error('Failed to retrieve public file:', error);
    throw new Error('Failed to retrieve file.', { cause: error });
  }
}

export async function createContactMessage(input: {
  name: string;
  email: string;
  company: string;
  subject: string;
  message: string;
}) {
  if (isMongoEnabled()) return mongoRepo.createContactMessage(input);
  try {
    const [row] = await db
      .insert(contactMessages)
      .values(input)
      .returning();
    return {
      ...row,
      createdAt: row.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to save contact message:', error);
    throw new Error('Failed to submit your message. Please try again.', { cause: error });
  }
}

export async function listContactMessages() {
  if (isMongoEnabled()) return mongoRepo.listContactMessages();
  try {
    const rows = await db
      .select()
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt));
    return rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to list contact messages:', error);
    throw new Error('Failed to load inquiries.', { cause: error });
  }
}

export async function updateContactMessageRead(id: string, isRead: boolean) {
  if (isMongoEnabled()) return mongoRepo.updateContactMessageRead(id, isRead);
  try {
    const [row] = await db
      .update(contactMessages)
      .set({ isRead })
      .where(eq(contactMessages.id, id))
      .returning();
    return row ? { ...row, createdAt: row.createdAt.toISOString() } : null;
  } catch (error) {
    console.error('Failed to update message status:', error);
    throw new Error('Failed to update inquiry status.', { cause: error });
  }
}

export async function deleteContactMessage(id: string): Promise<boolean> {
  if (isMongoEnabled()) return mongoRepo.deleteContactMessage(id);
  try {
    const [deleted] = await db
      .delete(contactMessages)
      .where(eq(contactMessages.id, id))
      .returning({ id: contactMessages.id });
    return Boolean(deleted);
  } catch (error) {
    console.error('Failed to delete message:', error);
    throw new Error('Failed to delete inquiry.', { cause: error });
  }
}
