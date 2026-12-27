import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { ObjectId } from 'mongodb';
import { getMongoBucket, getMongoDb } from './mongo.ts';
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

interface StoredFileDoc {
  _id: string;
  gridId: ObjectId;
  bucket: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
}

interface PortfolioDocRecord {
  _id: string;
  title: string;
  description: string;
  category: string;
  projectName: string;
  author: string;
  tags: string[];
  fileId: string;
  thumbnailFileId: string | null;
  originalFilename: string;
  fileSizeBytes: number;
  status: DocumentStatus;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
}

interface ProjectRecord {
  _id: string;
  slug: string;
  title: string;
  description: string;
  industry: string;
  contribution: string;
  thumbnailUrl: string | null;
  thumbnailFileId: string | null;
  status: 'draft' | 'published';
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

interface ResumeRecord {
  _id: string;
  title: string;
  versionLabel: string;
  fileId: string;
  originalFilename: string;
  fileSizeBytes: number;
  status: 'draft' | 'published' | 'archived';
  createdAt: Date;
  publishedAt: Date | null;
}

interface SiteSettingRecord {
  _id: string;
  settingKey: string;
  settingValue: unknown;
  updatedAt: Date;
}

interface ContactMessageRecord {
  _id: string;
  name: string;
  email: string;
  company: string;
  subject: string;
  message: string;
  isRead: boolean;
  createdAt: Date;
}

interface AdminProfileRecord {
  _id: string;
  uid: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: Date;
}

export interface AdminPasswordCredential {
  username: string;
  salt: string;
  hash: string;
  updatedAt: string;
}

const ADMIN_CREDENTIAL_KEY = 'admin_local_credentials';
const ACCESS_SETTINGS_KEY = 'portfolio_access_settings';
const HERO_IMAGE_KEY = 'site_hero_image_file_id';

let seedPromise: Promise<void> | null = null;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function saveBinaryFile(input: {
  bucket: string;
  filename: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<string> {
  const db = await getMongoDb();
  const grid = await getMongoBucket();
  const fileId = crypto.randomUUID();
  const gridId = new ObjectId();

  await new Promise<void>((resolve, reject) => {
    const uploadStream = grid.openUploadStreamWithId(gridId, input.filename, {
      metadata: { fileId, bucket: input.bucket, mimeType: input.mimeType },
    });
    Readable.from(input.buffer)
      .pipe(uploadStream)
      .on('error', reject)
      .on('finish', () => resolve());
  });

  await db.collection<StoredFileDoc>('stored_files_meta').insertOne({
    _id: fileId,
    gridId,
    bucket: input.bucket,
    originalFilename: input.filename,
    mimeType: input.mimeType,
    sizeBytes: input.buffer.length,
    createdAt: new Date(),
  });

  return fileId;
}

async function deleteBinaryFile(fileId: string | null | undefined): Promise<void> {
  if (!fileId) return;
  const db = await getMongoDb();
  const grid = await getMongoBucket();
  const meta = await db.collection<StoredFileDoc>('stored_files_meta').findOne({ _id: fileId });
  if (meta?.gridId) {
    try {
      await grid.delete(meta.gridId);
    } catch {
      // Ignore missing GridFS chunk
    }
  }
  await db.collection<StoredFileDoc>('stored_files_meta').deleteOne({ _id: fileId });
}

export async function getStoredFileById(fileId: string) {
  const db = await getMongoDb();
  const meta = await db.collection<StoredFileDoc>('stored_files_meta').findOne({ _id: fileId });
  if (!meta) return null;

  const grid = await getMongoBucket();
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    grid
      .openDownloadStream(meta.gridId)
      .on('data', (chunk: Buffer) => chunks.push(chunk))
      .on('error', reject)
      .on('end', () => resolve());
  });

  return {
    id: meta._id,
    bucket: meta.bucket,
    originalFilename: meta.originalFilename,
    mimeType: meta.mimeType,
    sizeBytes: meta.sizeBytes,
    data: Buffer.concat(chunks),
    createdAt: meta.createdAt,
  };
}

function mapDocToDTO(row: PortfolioDocRecord, isAdmin = false): PublicDocumentDTO {
  const basePdfUrl = isAdmin
    ? `/api/admin/files/${row.fileId}`
    : `/api/files/public/document-pdf/${row._id}`;
  const thumbUrl = row.thumbnailFileId
    ? isAdmin
      ? `/api/admin/files/${row.thumbnailFileId}`
      : `/api/files/public/document-thumb/${row._id}`
    : null;

  return {
    id: row._id,
    title: row.title,
    description: row.description,
    category: row.category,
    projectName: row.projectName,
    author: row.author,
    tags: row.tags ?? [],
    originalFilename: row.originalFilename,
    fileSizeBytes: row.fileSizeBytes,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    pdfUrl: basePdfUrl,
    downloadUrl: `${basePdfUrl}?download=1`,
    thumbnailUrl: thumbUrl,
  };
}

function mapResumeToDTO(row: ResumeRecord, isAdmin = false): PublicResumeDTO {
  const basePdfUrl = isAdmin
    ? `/api/admin/files/${row.fileId}`
    : `/api/files/public/resume-pdf/${row._id}`;
  return {
    id: row._id,
    title: row.title,
    versionLabel: row.versionLabel,
    originalFilename: row.originalFilename,
    fileSizeBytes: row.fileSizeBytes,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    pdfUrl: basePdfUrl,
    downloadUrl: `${basePdfUrl}?download=1`,
  };
}

function mapProjectToDTO(row: ProjectRecord, isAdmin = false): PublicProjectDTO {
  const thumbUrl = row.thumbnailFileId
    ? isAdmin
      ? `/api/admin/files/${row.thumbnailFileId}`
      : `/api/files/public/project-thumb/${row._id}`
    : row.thumbnailUrl || null;
  return {
    id: row._id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    industry: row.industry,
    contribution: row.contribution,
    thumbnailUrl: thumbUrl,
    status: row.status,
    displayOrder: row.displayOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function ensureDefaultsSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const db = await getMongoDb();
        await db.collection<SiteSettingRecord>('site_settings').updateOne(
          { settingKey: 'site_content' },
          {
            $setOnInsert: {
              _id: crypto.randomUUID(),
              settingKey: 'site_content',
              settingValue: DEFAULT_SITE_CONTENT,
              updatedAt: new Date(),
            },
          },
          { upsert: true },
        );

        const count = await db.collection<ProjectRecord>('portfolio_projects').countDocuments();
        if (count === 0) {
          const now = new Date();
          for (const proj of DEFAULT_PROJECTS) {
            await db.collection<ProjectRecord>('portfolio_projects').updateOne(
              { slug: proj.slug },
              {
                $setOnInsert: {
                  _id: crypto.randomUUID(),
                  slug: proj.slug,
                  title: proj.title,
                  description: proj.description,
                  industry: proj.industry,
                  contribution: proj.contribution,
                  thumbnailUrl: proj.thumbnailUrl,
                  thumbnailFileId: null,
                  status: 'published',
                  displayOrder: proj.displayOrder,
                  createdAt: now,
                  updatedAt: now,
                },
              },
              { upsert: true },
            );
          }
        }
      } catch (err) {
        seedPromise = null;
        throw err;
      }
    })();
  }
  return seedPromise;
}

export async function findOrUpsertAdminProfile(input: {
  uid: string;
  email: string;
  displayName: string;
  isAllowlisted: boolean;
}) {
  const db = await getMongoDb();
  const col = db.collection<AdminProfileRecord>('admin_profiles');
  let profile = await col.findOne({ uid: input.uid });

  if (!profile && input.isAllowlisted) {
    const newProfile: AdminProfileRecord = {
      _id: crypto.randomUUID(),
      uid: input.uid,
      email: input.email,
      displayName: input.displayName,
      role: 'admin',
      createdAt: new Date(),
    };
    await col.updateOne(
      { uid: input.uid },
      {
        $set: { email: input.email, displayName: input.displayName, role: 'admin' },
        $setOnInsert: { _id: newProfile._id, uid: input.uid, createdAt: newProfile.createdAt },
      },
      { upsert: true },
    );
    profile = await col.findOne({ uid: input.uid });
  } else if (profile && input.isAllowlisted && profile.role !== 'admin') {
    await col.updateOne({ uid: input.uid }, { $set: { role: 'admin', email: input.email } });
    profile = await col.findOne({ uid: input.uid });
  }

  if (!profile) return null;
  return {
    id: profile._id,
    uid: profile.uid,
    email: profile.email,
    displayName: profile.displayName,
    role: profile.role,
  };
}

export async function getSiteContent(): Promise<SiteContent> {
  await ensureDefaultsSeeded();
  const db = await getMongoDb();
  const row = await db
    .collection<SiteSettingRecord>('site_settings')
    .findOne({ settingKey: 'site_content' });
  const raw = (row?.settingValue as Partial<SiteContent>) ?? {};
  return normalizeSiteContent(raw);
}

export async function updateSiteContent(content: SiteContent): Promise<SiteContent> {
  const db = await getMongoDb();
  const normalized = normalizeSiteContent(content);
  await db.collection<SiteSettingRecord>('site_settings').updateOne(
    { settingKey: 'site_content' },
    {
      $set: { settingValue: normalized, updatedAt: new Date() },
      $setOnInsert: { _id: crypto.randomUUID(), settingKey: 'site_content' },
    },
    { upsert: true },
  );
  return normalized;
}

export async function saveHeroImage(file: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<string> {
  const db = await getMongoDb();
  const prevRow = await db
    .collection<SiteSettingRecord>('site_settings')
    .findOne({ settingKey: HERO_IMAGE_KEY });
  const prevFileId =
    prevRow && typeof prevRow.settingValue === 'object' && prevRow.settingValue !== null
      ? (prevRow.settingValue as { fileId?: string }).fileId
      : undefined;

  const newFileId = await saveBinaryFile({
    bucket: 'site-hero',
    filename: file.filename,
    mimeType: file.mimeType,
    buffer: file.buffer,
  });

  await db.collection<SiteSettingRecord>('site_settings').updateOne(
    { settingKey: HERO_IMAGE_KEY },
    {
      $set: { settingValue: { fileId: newFileId }, updatedAt: new Date() },
      $setOnInsert: { _id: crypto.randomUUID(), settingKey: HERO_IMAGE_KEY },
    },
    { upsert: true },
  );

  const heroImageUrl = `/api/files/public/site-hero?v=${Date.now()}`;
  const current = await getSiteContent();
  await updateSiteContent({ ...current, heroImageUrl });

  if (prevFileId) await deleteBinaryFile(prevFileId);
  return heroImageUrl;
}

export async function resetHeroImage(): Promise<string> {
  const db = await getMongoDb();
  const prevRow = await db
    .collection<SiteSettingRecord>('site_settings')
    .findOne({ settingKey: HERO_IMAGE_KEY });
  const prevFileId =
    prevRow && typeof prevRow.settingValue === 'object' && prevRow.settingValue !== null
      ? (prevRow.settingValue as { fileId?: string }).fileId
      : undefined;

  if (prevFileId) await deleteBinaryFile(prevFileId);
  await db.collection<SiteSettingRecord>('site_settings').deleteOne({ settingKey: HERO_IMAGE_KEY });

  const current = await getSiteContent();
  await updateSiteContent({ ...current, heroImageUrl: DEFAULT_HERO_IMAGE_URL });
  return DEFAULT_HERO_IMAGE_URL;
}

export async function getSiteHeroImageFile() {
  const db = await getMongoDb();
  const row = await db
    .collection<SiteSettingRecord>('site_settings')
    .findOne({ settingKey: HERO_IMAGE_KEY });
  const fileId =
    row && typeof row.settingValue === 'object' && row.settingValue !== null
      ? (row.settingValue as { fileId?: string }).fileId
      : undefined;
  if (!fileId) return null;
  return await getStoredFileById(fileId);
}

export async function getAdminPasswordCredential(): Promise<AdminPasswordCredential | null> {
  const db = await getMongoDb();
  const row = await db
    .collection<SiteSettingRecord>('site_settings')
    .findOne({ settingKey: ADMIN_CREDENTIAL_KEY });
  const val = row?.settingValue as Partial<AdminPasswordCredential> | undefined;
  if (!val?.username || !val?.salt || !val?.hash) return null;
  return {
    username: String(val.username),
    salt: String(val.salt),
    hash: String(val.hash),
    updatedAt: val.updatedAt ? String(val.updatedAt) : new Date().toISOString(),
  };
}

export async function claimInitialAdminPasswordCredential(
  cred: AdminPasswordCredential,
): Promise<boolean> {
  const db = await getMongoDb();
  const res = await db.collection<SiteSettingRecord>('site_settings').updateOne(
    { settingKey: ADMIN_CREDENTIAL_KEY },
    {
      $setOnInsert: {
        _id: crypto.randomUUID(),
        settingKey: ADMIN_CREDENTIAL_KEY,
        settingValue: cred,
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );
  return res.upsertedCount > 0;
}

export async function upsertAdminPasswordCredential(
  cred: AdminPasswordCredential,
): Promise<void> {
  const db = await getMongoDb();
  await db.collection<SiteSettingRecord>('site_settings').updateOne(
    { settingKey: ADMIN_CREDENTIAL_KEY },
    {
      $set: { settingValue: cred, updatedAt: new Date() },
      $setOnInsert: { _id: crypto.randomUUID(), settingKey: ADMIN_CREDENTIAL_KEY },
    },
    { upsert: true },
  );
}

async function saveAccessSettings(settings: PortfolioAccessSettingsDTO) {
  const db = await getMongoDb();
  await db.collection<SiteSettingRecord>('site_settings').updateOne(
    { settingKey: ACCESS_SETTINGS_KEY },
    {
      $set: { settingValue: settings, updatedAt: new Date() },
      $setOnInsert: { _id: crypto.randomUUID(), settingKey: ACCESS_SETTINGS_KEY },
    },
    { upsert: true },
  );
  return settings;
}

export async function getPortfolioAccessSettings(): Promise<PortfolioAccessSettingsDTO> {
  const db = await getMongoDb();
  const row = await db
    .collection<SiteSettingRecord>('site_settings')
    .findOne({ settingKey: ACCESS_SETTINGS_KEY });
  const raw = row?.settingValue as Partial<PortfolioAccessSettingsDTO> | undefined;
  return {
    visibility: raw?.visibility === 'private' ? 'private' : 'public',
    shareLinks: Array.isArray(raw?.shareLinks) ? raw.shareLinks : [],
  };
}

export async function setPortfolioVisibility(
  visibility: PortfolioVisibility,
): Promise<PortfolioAccessSettingsDTO> {
  const current = await getPortfolioAccessSettings();
  return saveAccessSettings({ ...current, visibility });
}

export async function createShareLink(input: {
  label: string;
  accessType: ShareLinkAccessType;
  allowedEmails: string[];
  expiresAt: string | null;
}): Promise<{ link: ShareLinkDTO; settings: PortfolioAccessSettingsDTO }> {
  const current = await getPortfolioAccessSettings();
  const link: ShareLinkDTO = {
    id: crypto.randomUUID(),
    token: crypto.randomBytes(24).toString('base64url'),
    label: input.label,
    accessType: input.accessType,
    allowedEmails: input.allowedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean),
    expiresAt: input.expiresAt,
    revoked: false,
    createdAt: new Date().toISOString(),
    lastAccessedAt: null,
    accessCount: 0,
  };
  const settings = await saveAccessSettings({
    ...current,
    shareLinks: [link, ...current.shareLinks],
  });
  return { link, settings };
}

export async function toggleShareLinkRevoked(
  id: string,
  revoked: boolean,
): Promise<PortfolioAccessSettingsDTO | null> {
  const current = await getPortfolioAccessSettings();
  let found = false;
  const shareLinks = current.shareLinks.map((l) => {
    if (l.id === id) {
      found = true;
      return { ...l, revoked };
    }
    return l;
  });
  if (!found) return null;
  return saveAccessSettings({ ...current, shareLinks });
}

export async function deleteShareLink(id: string): Promise<PortfolioAccessSettingsDTO | null> {
  const current = await getPortfolioAccessSettings();
  const nextLinks = current.shareLinks.filter((l) => l.id !== id);
  if (nextLinks.length === current.shareLinks.length) return null;
  return saveAccessSettings({ ...current, shareLinks: nextLinks });
}

export async function recordShareLinkAccess(id: string): Promise<void> {
  const current = await getPortfolioAccessSettings();
  const shareLinks = current.shareLinks.map((l) =>
    l.id === id
      ? { ...l, accessCount: (l.accessCount || 0) + 1, lastAccessedAt: new Date().toISOString() }
      : l,
  );
  await saveAccessSettings({ ...current, shareLinks });
}

export async function listPublishedDocuments(options: {
  category?: string;
  search?: string;
  project?: string;
  sort?: string;
  limit?: number;
}): Promise<PublicDocumentDTO[]> {
  const db = await getMongoDb();
  const filter: Record<string, unknown> = { status: 'published' };
  if (options.category && options.category !== 'All') {
    filter['category'] = options.category;
  }
  if (options.project?.trim()) {
    filter['projectName'] = new RegExp(escapeRegex(options.project.trim()), 'i');
  }
  if (options.search?.trim()) {
    const rx = new RegExp(escapeRegex(options.search.trim()), 'i');
    filter['$or'] = [{ title: rx }, { description: rx }, { projectName: rx }, { category: rx }];
  }

  let sortSpec: Record<string, 1 | -1> = { publishedAt: -1, createdAt: -1 };
  if (options.sort === 'oldest') sortSpec = { publishedAt: 1, createdAt: 1 };
  if (options.sort === 'title') sortSpec = { title: 1 };

  const cursor = db.collection<PortfolioDocRecord>('portfolio_documents').find(filter).sort(sortSpec);
  if (options.limit && options.limit > 0) cursor.limit(options.limit);
  const rows = await cursor.toArray();
  return rows.map((r) => mapDocToDTO(r, false));
}

export async function getPublishedDocumentById(id: string): Promise<PublicDocumentDTO | null> {
  const db = await getMongoDb();
  const row = await db
    .collection<PortfolioDocRecord>('portfolio_documents')
    .findOne({ _id: id, status: 'published' });
  return row ? mapDocToDTO(row, false) : null;
}

export async function listAdminDocuments(options: {
  category?: string;
  status?: string;
  search?: string;
}): Promise<PublicDocumentDTO[]> {
  const db = await getMongoDb();
  const filter: Record<string, unknown> = {};
  if (options.category && options.category !== 'All') filter['category'] = options.category;
  if (options.status && options.status !== 'all') filter['status'] = options.status;
  if (options.search?.trim()) {
    const rx = new RegExp(escapeRegex(options.search.trim()), 'i');
    filter['$or'] = [{ title: rx }, { description: rx }, { projectName: rx }, { category: rx }];
  }
  const rows = await db
    .collection<PortfolioDocRecord>('portfolio_documents')
    .find(filter)
    .sort({ createdAt: -1 })
    .toArray();
  return rows.map((r) => mapDocToDTO(r, true));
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
  const db = await getMongoDb();
  const fileId = await saveBinaryFile({
    bucket: 'portfolio-pdfs',
    filename: input.pdf.filename,
    mimeType: input.pdf.mimeType || 'application/pdf',
    buffer: input.pdf.buffer,
  });

  let thumbId: string | null = null;
  if (input.thumbnail) {
    thumbId = await saveBinaryFile({
      bucket: 'portfolio-thumbnails',
      filename: input.thumbnail.filename,
      mimeType: input.thumbnail.mimeType,
      buffer: input.thumbnail.buffer,
    });
  }

  const now = new Date();
  const record: PortfolioDocRecord = {
    _id: crypto.randomUUID(),
    title: input.title,
    description: input.description,
    category: input.category,
    projectName: input.projectName,
    author: input.author,
    tags: input.tags,
    fileId,
    thumbnailFileId: thumbId,
    originalFilename: input.pdf.filename,
    fileSizeBytes: input.pdf.buffer.length,
    status: input.status,
    createdAt: now,
    updatedAt: now,
    publishedAt: input.status === 'published' ? now : null,
  };
  await db.collection<PortfolioDocRecord>('portfolio_documents').insertOne(record);
  return mapDocToDTO(record, true);
}

export async function updateDocumentRecord(
  id: string,
  patch: {
    title?: string;
    description?: string;
    category?: string;
    projectName?: string;
    author?: string;
    tags?: string[];
    status?: DocumentStatus;
  },
  thumbnail?: { filename: string; mimeType: string; buffer: Buffer } | null,
): Promise<PublicDocumentDTO | null> {
  const db = await getMongoDb();
  const col = db.collection<PortfolioDocRecord>('portfolio_documents');
  const existing = await col.findOne({ _id: id });
  if (!existing) return null;

  const updates: Partial<PortfolioDocRecord> = { updatedAt: new Date() };
  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.description !== undefined) updates.description = patch.description;
  if (patch.category !== undefined) updates.category = patch.category;
  if (patch.projectName !== undefined) updates.projectName = patch.projectName;
  if (patch.author !== undefined) updates.author = patch.author;
  if (patch.tags !== undefined) updates.tags = patch.tags;
  if (patch.status !== undefined) {
    updates.status = patch.status;
    if (patch.status === 'published' && !existing.publishedAt) {
      updates.publishedAt = new Date();
    }
  }

  let prevThumbId: string | null = null;
  if (thumbnail) {
    prevThumbId = existing.thumbnailFileId;
    updates.thumbnailFileId = await saveBinaryFile({
      bucket: 'portfolio-thumbnails',
      filename: thumbnail.filename,
      mimeType: thumbnail.mimeType,
      buffer: thumbnail.buffer,
    });
  }

  await col.updateOne({ _id: id }, { $set: updates });
  if (prevThumbId) await deleteBinaryFile(prevThumbId);
  const updated = await col.findOne({ _id: id });
  return updated ? mapDocToDTO(updated, true) : null;
}

export async function replaceDocumentPdf(
  id: string,
  pdf: { filename: string; mimeType?: string; buffer: Buffer },
): Promise<PublicDocumentDTO | null> {
  const db = await getMongoDb();
  const col = db.collection<PortfolioDocRecord>('portfolio_documents');
  const existing = await col.findOne({ _id: id });
  if (!existing) return null;

  const newFileId = await saveBinaryFile({
    bucket: 'portfolio-pdfs',
    filename: pdf.filename,
    mimeType: pdf.mimeType || 'application/pdf',
    buffer: pdf.buffer,
  });

  await col.updateOne(
    { _id: id },
    {
      $set: {
        fileId: newFileId,
        originalFilename: pdf.filename,
        fileSizeBytes: pdf.buffer.length,
        updatedAt: new Date(),
      },
    },
  );
  await deleteBinaryFile(existing.fileId);
  const updated = await col.findOne({ _id: id });
  return updated ? mapDocToDTO(updated, true) : null;
}

export async function deleteDocumentAndFiles(id: string): Promise<boolean> {
  const db = await getMongoDb();
  const col = db.collection<PortfolioDocRecord>('portfolio_documents');
  const existing = await col.findOne({ _id: id });
  if (!existing) return false;
  await col.deleteOne({ _id: id });
  await deleteBinaryFile(existing.fileId);
  if (existing.thumbnailFileId) await deleteBinaryFile(existing.thumbnailFileId);
  return true;
}

export async function listProjects(includeDrafts: boolean): Promise<PublicProjectDTO[]> {
  await ensureDefaultsSeeded();
  const db = await getMongoDb();
  const filter = includeDrafts ? {} : { status: 'published' as const };
  const rows = await db
    .collection<ProjectRecord>('portfolio_projects')
    .find(filter)
    .sort({ displayOrder: 1, createdAt: 1 })
    .toArray();
  return rows.map((r) => mapProjectToDTO(r, includeDrafts));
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
  thumbnail?: { filename: string; mimeType: string; buffer: Buffer } | null,
): Promise<PublicProjectDTO> {
  const db = await getMongoDb();
  let thumbFileId: string | null = null;
  if (thumbnail) {
    thumbFileId = await saveBinaryFile({
      bucket: 'portfolio-thumbnails',
      filename: thumbnail.filename,
      mimeType: thumbnail.mimeType,
      buffer: thumbnail.buffer,
    });
  }
  const baseSlug = input.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const now = new Date();
  const record: ProjectRecord = {
    _id: crypto.randomUUID(),
    slug: `${baseSlug || 'project'}-${Date.now().toString(36)}`,
    title: input.title,
    description: input.description,
    industry: input.industry,
    contribution: input.contribution,
    thumbnailUrl: thumbFileId ? null : (input.thumbnailUrl ?? null),
    thumbnailFileId: thumbFileId,
    status: input.status,
    displayOrder: input.displayOrder,
    createdAt: now,
    updatedAt: now,
  };
  await db.collection<ProjectRecord>('portfolio_projects').insertOne(record);
  return mapProjectToDTO(record, true);
}

export async function updateProject(
  id: string,
  input: {
    title?: string;
    description?: string;
    industry?: string;
    contribution?: string;
    thumbnailUrl?: string | null;
    status?: 'draft' | 'published';
    displayOrder?: number;
  },
  thumbnail?: { filename: string; mimeType: string; buffer: Buffer } | null,
): Promise<PublicProjectDTO | null> {
  const db = await getMongoDb();
  const col = db.collection<ProjectRecord>('portfolio_projects');
  const existing = await col.findOne({ _id: id });
  if (!existing) return null;

  const updates: Partial<ProjectRecord> = { updatedAt: new Date() };
  if (input.title !== undefined) updates.title = input.title;
  if (input.description !== undefined) updates.description = input.description;
  if (input.industry !== undefined) updates.industry = input.industry;
  if (input.contribution !== undefined) updates.contribution = input.contribution;
  if (input.status !== undefined) updates.status = input.status;
  if (input.displayOrder !== undefined) updates.displayOrder = input.displayOrder;

  let prevThumbId: string | null = null;
  if (thumbnail) {
    prevThumbId = existing.thumbnailFileId;
    updates.thumbnailFileId = await saveBinaryFile({
      bucket: 'portfolio-thumbnails',
      filename: thumbnail.filename,
      mimeType: thumbnail.mimeType,
      buffer: thumbnail.buffer,
    });
    updates.thumbnailUrl = null;
  } else if (input.thumbnailUrl !== undefined) {
    updates.thumbnailUrl = input.thumbnailUrl;
  }

  await col.updateOne({ _id: id }, { $set: updates });
  if (prevThumbId) await deleteBinaryFile(prevThumbId);
  const updated = await col.findOne({ _id: id });
  return updated ? mapProjectToDTO(updated, true) : null;
}

export async function deleteProject(id: string): Promise<boolean> {
  const db = await getMongoDb();
  const col = db.collection<ProjectRecord>('portfolio_projects');
  const existing = await col.findOne({ _id: id });
  if (!existing) return false;
  await col.deleteOne({ _id: id });
  if (existing.thumbnailFileId) await deleteBinaryFile(existing.thumbnailFileId);
  return true;
}

export async function getActivePublicResume(): Promise<PublicResumeDTO | null> {
  const db = await getMongoDb();
  const row = await db
    .collection<ResumeRecord>('resume_documents')
    .findOne({ status: 'published' }, { sort: { publishedAt: -1 } });
  return row ? mapResumeToDTO(row, false) : null;
}

export async function listAdminResumes(): Promise<PublicResumeDTO[]> {
  const db = await getMongoDb();
  const rows = await db
    .collection<ResumeRecord>('resume_documents')
    .find({})
    .sort({ createdAt: -1 })
    .toArray();
  return rows.map((r) => mapResumeToDTO(r, true));
}

export async function createResumeUpload(input: {
  title: string;
  versionLabel: string;
  status: 'draft' | 'published';
  pdf: { filename: string; buffer: Buffer };
}): Promise<PublicResumeDTO> {
  const db = await getMongoDb();
  const col = db.collection<ResumeRecord>('resume_documents');
  const fileId = await saveBinaryFile({
    bucket: 'resume-files',
    filename: input.pdf.filename,
    mimeType: 'application/pdf',
    buffer: input.pdf.buffer,
  });

  if (input.status === 'published') {
    await col.updateMany({ status: 'published' }, { $set: { status: 'archived' } });
  }

  const now = new Date();
  const record: ResumeRecord = {
    _id: crypto.randomUUID(),
    title: input.title,
    versionLabel: input.versionLabel,
    fileId,
    originalFilename: input.pdf.filename,
    fileSizeBytes: input.pdf.buffer.length,
    status: input.status,
    createdAt: now,
    publishedAt: input.status === 'published' ? now : null,
  };
  await col.insertOne(record);
  return mapResumeToDTO(record, true);
}

export async function publishResumeVersion(id: string): Promise<PublicResumeDTO | null> {
  const db = await getMongoDb();
  const col = db.collection<ResumeRecord>('resume_documents');
  const existing = await col.findOne({ _id: id });
  if (!existing) return null;
  await col.updateMany({ status: 'published' }, { $set: { status: 'archived' } });
  await col.updateOne({ _id: id }, { $set: { status: 'published', publishedAt: new Date() } });
  const updated = await col.findOne({ _id: id });
  return updated ? mapResumeToDTO(updated, true) : null;
}

export async function deleteResumeVersion(id: string): Promise<boolean> {
  const db = await getMongoDb();
  const col = db.collection<ResumeRecord>('resume_documents');
  const existing = await col.findOne({ _id: id });
  if (!existing) return false;
  await col.deleteOne({ _id: id });
  await deleteBinaryFile(existing.fileId);
  return true;
}

export async function getAdminOverview() {
  await ensureDefaultsSeeded();
  const db = await getMongoDb();
  const [docs, activeResumeRow, unreadMessages, projectsCount, siteContent] = await Promise.all([
    db.collection<PortfolioDocRecord>('portfolio_documents').find({}).sort({ createdAt: -1 }).toArray(),
    db.collection<ResumeRecord>('resume_documents').findOne({ status: 'published' }, { sort: { publishedAt: -1 } }),
    db.collection<ContactMessageRecord>('contact_messages').countDocuments({ isRead: false }),
    db.collection<ProjectRecord>('portfolio_projects').countDocuments(),
    getSiteContent(),
  ]);

  return {
    totalDocuments: docs.length,
    publishedDocuments: docs.filter((d) => d.status === 'published').length,
    draftDocuments: docs.filter((d) => d.status === 'draft').length,
    unpublishedDocuments: docs.filter((d) => d.status === 'unpublished').length,
    categoriesUsed: new Set(docs.map((d) => d.category)).size,
    totalCategories: siteContent.categories.length,
    projectsCount,
    unreadMessages,
    activeResume: activeResumeRow ? mapResumeToDTO(activeResumeRow, true) : null,
    recentDocuments: docs.slice(0, 6).map((d) => mapDocToDTO(d, true)),
  };
}

export async function getPublicFileRecord(kind: string, entityId: string) {
  const db = await getMongoDb();
  if (kind === 'document-pdf' || kind === 'document-thumb') {
    const doc = await db
      .collection<PortfolioDocRecord>('portfolio_documents')
      .findOne({ _id: entityId, status: 'published' });
    if (!doc) return null;
    const targetFileId = kind === 'document-pdf' ? doc.fileId : doc.thumbnailFileId;
    if (!targetFileId) return null;
    return await getStoredFileById(targetFileId);
  }
  if (kind === 'resume-pdf') {
    const resume = await db
      .collection<ResumeRecord>('resume_documents')
      .findOne({ _id: entityId, status: 'published' });
    if (!resume) return null;
    return await getStoredFileById(resume.fileId);
  }
  if (kind === 'project-thumb') {
    const project = await db
      .collection<ProjectRecord>('portfolio_projects')
      .findOne({ _id: entityId, status: 'published' });
    if (!project?.thumbnailFileId) return null;
    return await getStoredFileById(project.thumbnailFileId);
  }
  return null;
}

export async function createContactMessage(input: {
  name: string;
  email: string;
  company: string;
  subject: string;
  message: string;
}) {
  const db = await getMongoDb();
  const record: ContactMessageRecord = {
    _id: crypto.randomUUID(),
    name: input.name,
    email: input.email,
    company: input.company,
    subject: input.subject,
    message: input.message,
    isRead: false,
    createdAt: new Date(),
  };
  await db.collection<ContactMessageRecord>('contact_messages').insertOne(record);
  return {
    id: record._id,
    name: record.name,
    email: record.email,
    company: record.company,
    subject: record.subject,
    message: record.message,
    isRead: record.isRead,
    createdAt: record.createdAt.toISOString(),
  };
}

export async function listContactMessages() {
  const db = await getMongoDb();
  const rows = await db
    .collection<ContactMessageRecord>('contact_messages')
    .find({})
    .sort({ createdAt: -1 })
    .toArray();
  return rows.map((r) => ({
    id: r._id,
    name: r.name,
    email: r.email,
    company: r.company,
    subject: r.subject,
    message: r.message,
    isRead: r.isRead,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function updateContactMessageRead(id: string, isRead: boolean) {
  const db = await getMongoDb();
  const col = db.collection<ContactMessageRecord>('contact_messages');
  const existing = await col.findOne({ _id: id });
  if (!existing) return null;
  await col.updateOne({ _id: id }, { $set: { isRead } });
  const updated = await col.findOne({ _id: id });
  if (!updated) return null;
  return {
    id: updated._id,
    name: updated.name,
    email: updated.email,
    company: updated.company,
    subject: updated.subject,
    message: updated.message,
    isRead: updated.isRead,
    createdAt: updated.createdAt.toISOString(),
  };
}

export async function deleteContactMessage(id: string): Promise<boolean> {
  const db = await getMongoDb();
  const res = await db.collection<ContactMessageRecord>('contact_messages').deleteOne({ _id: id });
  return res.deletedCount > 0;
}
