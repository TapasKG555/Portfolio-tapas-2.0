import express from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { requireAdmin, type AuthRequest } from './middleware/auth.js';
import { adminAuth } from './lib/firebase-admin.js';
import {
  createAdminSessionToken,
  createAssetPassToken,
  hashPassword,
  safeCompareStrings,
  verifyAdminSessionToken,
  verifyAssetPassToken,
  verifyPassword,
} from './lib/admin-session.js';
import {
  contactFormSchema,
  detectDocumentMimeFromUpload,
  detectImageMimeFromBytes,
  documentMetadataSchema,
  isPdfMagicBytes,
  isValidUuid,
  projectInputSchema,
  resumeMetadataSchema,
  sanitizeFilename,
  siteContentSchema,
} from './lib/validation.js';
import {
  claimInitialAdminPasswordCredential,
  createContactMessage,
  createDocumentWithFiles,
  createProject,
  createResumeUpload,
  createShareLink,
  deleteContactMessage,
  deleteDocumentAndFiles,
  deleteProject,
  deleteResumeVersion,
  deleteShareLink,
  getActivePublicResume,
  getAdminOverview,
  getAdminPasswordCredential,
  getPortfolioAccessSettings,
  getPublicFileRecord,
  getPublishedDocumentById,
  getSiteContent,
  getSiteHeroImageFile,
  getStoredFileById,
  listAdminDocuments,
  listAdminResumes,
  listContactMessages,
  listProjects,
  listPublishedDocuments,
  publishResumeVersion,
  recordShareLinkAccess,
  replaceDocumentPdf,
  resetHeroImage,
  saveHeroImage,
  setPortfolioVisibility,
  toggleShareLinkRevoked,
  updateContactMessageRead,
  updateDocumentRecord,
  updateProject,
  updateSiteContent,
  upsertAdminPasswordCredential,
} from './db/repository.js';

export function createApiApp(): express.Express {
const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Security headers for public and API responses (avoid X-Frame-Options so preview iframe works)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Optional CORS allowlist for standalone frontend origins (e.g. Angular dev server without proxy)
const allowedOrigins = (process.env['CORS_ORIGIN'] || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
if (allowedOrigins.length > 0) {
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Share-Token');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
}

// Redirect legacy Vite image paths (stored in older DB records) to Angular public assets
app.get('/src/assets/images/:filename', (req, res) => {
  const safeName = req.params.filename.replace(/[^a-zA-Z0-9._-]/g, '');
  if (!safeName || safeName.startsWith('.')) {
    res.status(404).end();
    return;
  }
  res.redirect(301, `/assets/images/${safeName}`);
});

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submissions. Please try again in a few minutes.' },
});

const adminMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded. Please wait before making more changes.' },
});

const authAttemptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

const credentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(64, 'Username must be 64 characters or fewer.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be 128 characters or fewer.'),
});

function getConfiguredEnvCredentials(): { username: string; password: string } | null {
  const password = process.env['ADMIN_PASSWORD'] ?? '';
  if (!password) return null;
  const username = (process.env['ADMIN_USERNAME'] ?? 'admin').trim() || 'admin';
  return { username, password };
}

function getPrimaryAdminEmail(): string {
  const configured = process.env['ADMIN_EMAIL'] || 'tapas.ghosh4154@gmail.com';
  return (
    configured
      .split(',')
      .map((e) => e.trim())
      .find(Boolean) || 'tapas.ghosh4154@gmail.com'
  );
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB max per file
    files: 2,
  },
});

function parseTagsField(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim()).filter(Boolean).slice(0, 20);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((t) => String(t).trim()).filter(Boolean).slice(0, 20);
        }
      } catch {
        // Fall through to comma split
      }
    }
    return trimmed
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);
  }
  return [];
}

function sendBinaryFile(
  res: express.Response,
  file: {
    mimeType: string;
    originalFilename: string;
    data: Buffer;
    sizeBytes: number;
  },
  isDownload: boolean,
  isPrivate: boolean,
) {
  const safeName = sanitizeFilename(file.originalFilename);
  const canDisplayInline =
    file.mimeType === 'application/pdf' || file.mimeType.startsWith('image/');
  const forceAttachment = isDownload || !canDisplayInline;
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Length', String(file.sizeBytes));
  res.setHeader(
    'Content-Disposition',
    `${forceAttachment ? 'attachment' : 'inline'}; filename="${safeName}"`,
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Cache-Control',
    isPrivate ? 'private, no-store' : 'public, max-age=300, must-revalidate',
  );
  res.send(file.data);
}

// =========================================================================
// PUBLIC API ROUTES (strictly published content + visibility/share control)
// =========================================================================

function getAdminAllowlist(): Set<string> {
  const configured = process.env['ADMIN_EMAIL'] || 'tapas.ghosh4154@gmail.com';
  return new Set(
    configured
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

function appendAccessParams(
  url: string | null | undefined,
  shareToken?: string,
  assetPass?: string,
): string | null {
  if (!url) return null;
  if (!url.startsWith('/api/files/public/')) return url;
  if (!shareToken && !assetPass) return url;
  const sep = url.includes('?') ? '&' : '?';
  const params = new URLSearchParams();
  if (shareToken) params.set('share', shareToken);
  if (assetPass) params.set('pass', assetPass);
  return `${url}${sep}${params.toString()}`;
}

function decorateDocumentAccess<
  T extends { pdfUrl: string; downloadUrl: string; thumbnailUrl: string | null },
>(doc: T, shareToken?: string, assetPass?: string): T {
  return {
    ...doc,
    pdfUrl: appendAccessParams(doc.pdfUrl, shareToken, assetPass) || doc.pdfUrl,
    downloadUrl: appendAccessParams(doc.downloadUrl, shareToken, assetPass) || doc.downloadUrl,
    thumbnailUrl: appendAccessParams(doc.thumbnailUrl, shareToken, assetPass),
  };
}

const requirePortfolioAccess = async (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> => {
  try {
    const settings = await getPortfolioAccessSettings();
    res.locals.portfolioVisibility = settings.visibility;

    if (settings.visibility === 'public') {
      next();
      return;
    }

    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';

    // 1. Admin session token bypasses private gate
    if (bearerToken) {
      const adminSession = verifyAdminSessionToken(bearerToken);
      if (adminSession) {
        res.locals.assetPass = createAssetPassToken('admin', adminSession.uid);
        res.locals.isPrivateResponse = true;
        next();
        return;
      }
    }

    // 2. Short-lived signed asset pass allowed for file/PDF binary endpoints
    const passQuery = typeof req.query.pass === 'string' ? req.query.pass.trim() : '';
    if (passQuery && req.path.startsWith('/api/files/public/')) {
      if (verifyAssetPassToken(passQuery)) {
        res.locals.isPrivateResponse = true;
        next();
        return;
      }
    }

    // 3. Verified Firebase ID token for allowlisted admin email
    let verifiedFirebaseEmail: string | null = null;
    if (bearerToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        if (decoded.email && decoded.email_verified) {
          verifiedFirebaseEmail = decoded.email.trim().toLowerCase();
          if (getAdminAllowlist().has(verifiedFirebaseEmail)) {
            res.locals.assetPass = createAssetPassToken('admin', decoded.uid);
            res.locals.isPrivateResponse = true;
            next();
            return;
          }
        }
      } catch {
        // Invalid visitor token falls through to share link check
      }
    }

    // 4. Share link token check
    const rawHeaderShare = req.headers['x-share-token'];
    const shareToken =
      (typeof rawHeaderShare === 'string' ? rawHeaderShare.trim() : '') ||
      (typeof req.query.share === 'string' ? req.query.share.trim() : '');

    if (!shareToken) {
      res.status(403).json({
        error: 'This portfolio is currently private. Use a valid share link to view it.',
        code: 'PRIVATE_PORTFOLIO',
        visibility: 'private',
      });
      return;
    }

    const link = settings.shareLinks.find((l) => safeCompareStrings(l.token, shareToken));
    if (!link) {
      res.status(403).json({
        error: 'This share link is invalid or no longer exists.',
        code: 'INVALID_LINK',
        visibility: 'private',
      });
      return;
    }
    if (link.revoked) {
      res.status(403).json({
        error: 'This share link has been revoked by the portfolio owner.',
        code: 'LINK_REVOKED',
        visibility: 'private',
      });
      return;
    }
    if (link.expiresAt && new Date(link.expiresAt).getTime() <= Date.now()) {
      res.status(403).json({
        error: 'This share link has expired.',
        code: 'LINK_EXPIRED',
        visibility: 'private',
      });
      return;
    }

    if (link.accessType === 'email') {
      if (!verifiedFirebaseEmail) {
        res.status(403).json({
          error: 'Sign in with your invited Google email address to view this shared portfolio.',
          code: 'EMAIL_VERIFICATION_REQUIRED',
          shareLabel: link.label,
          visibility: 'private',
        });
        return;
      }
      if (!link.allowedEmails.includes(verifiedFirebaseEmail)) {
        res.status(403).json({
          error: `"${verifiedFirebaseEmail}" is not authorized for this shared link.`,
          code: 'EMAIL_NOT_ALLOWED',
          shareLabel: link.label,
          visibility: 'private',
        });
        return;
      }
      res.locals.assetPass = createAssetPassToken(link.id, verifiedFirebaseEmail);
    }

    res.locals.shareToken = link.token;
    res.locals.matchedShareLinkId = link.id;
    res.locals.isPrivateResponse = true;
    next();
  } catch (error) {
    console.error('Portfolio access verification failed:', error);
    const msg = error instanceof Error ? error.message : '';
    const isSafeMongoMsg =
      msg.startsWith('MongoDB Atlas rejected') ||
      msg.startsWith('Unable to connect to MongoDB Atlas') ||
      msg.startsWith('Invalid MONGODB_URI');
    res.status(500).json({
      error: isSafeMongoMsg ? msg : 'Unable to verify portfolio access.',
    });
  }
};

app.get('/api/public/site', requirePortfolioAccess, async (_req, res) => {
  try {
    const shareToken = res.locals.shareToken as string | undefined;
    const assetPass = res.locals.assetPass as string | undefined;
    const matchedShareLinkId = res.locals.matchedShareLinkId as string | undefined;
    if (matchedShareLinkId) {
      void recordShareLinkAccess(matchedShareLinkId);
    }

    const [content, projects, activeResume, recentDocuments] = await Promise.all([
      getSiteContent(),
      listProjects(false),
      getActivePublicResume(),
      listPublishedDocuments({ sort: 'newest' }),
    ]);

    const decoratedContent = {
      ...content,
      heroImageUrl: appendAccessParams(content.heroImageUrl, shareToken, assetPass) || content.heroImageUrl,
    };

    const decoratedDocs = recentDocuments.map((d) =>
      decorateDocumentAccess(d, shareToken, assetPass),
    );

    const projectsWithDocs = projects.map((proj) => ({
      ...proj,
      thumbnailUrl: appendAccessParams(proj.thumbnailUrl, shareToken, assetPass),
      relatedDocuments: decoratedDocs.filter(
        (d) =>
          d.projectName &&
          d.projectName.toLowerCase().includes(proj.title.toLowerCase().slice(0, 12)),
      ),
    }));

    const decoratedResume = activeResume
      ? {
          ...activeResume,
          pdfUrl: appendAccessParams(activeResume.pdfUrl, shareToken, assetPass) || activeResume.pdfUrl,
          downloadUrl:
            appendAccessParams(activeResume.downloadUrl, shareToken, assetPass) ||
            activeResume.downloadUrl,
        }
      : null;

    res.json({
      content: decoratedContent,
      projects: projectsWithDocs,
      activeResume: decoratedResume,
      recentDocuments: decoratedDocs.slice(0, 6),
      totalPublishedDocuments: decoratedDocs.length,
      visibility: res.locals.portfolioVisibility,
    });
  } catch (error) {
    console.error('GET /api/public/site failed:', error);
    res.status(500).json({ error: 'Unable to load portfolio content.' });
  }
});

app.get('/api/public/documents', requirePortfolioAccess, async (req, res) => {
  try {
    const shareToken = res.locals.shareToken as string | undefined;
    const assetPass = res.locals.assetPass as string | undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const project = typeof req.query.project === 'string' ? req.query.project : undefined;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';

    const documents = (await listPublishedDocuments({ category, search, project, sort })).map((d) =>
      decorateDocumentAccess(d, shareToken, assetPass),
    );
    res.json({ documents });
  } catch (error) {
    console.error('GET /api/public/documents failed:', error);
    res.status(500).json({ error: 'Unable to load portfolio documents.' });
  }
});

app.get('/api/public/documents/:id', requirePortfolioAccess, async (req, res) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const shareToken = res.locals.shareToken as string | undefined;
    const assetPass = res.locals.assetPass as string | undefined;
    const document = await getPublishedDocumentById(req.params.id);
    if (!document) {
      res.status(404).json({ error: 'Document not found or not published.' });
      return;
    }
    res.json({ document: decorateDocumentAccess(document, shareToken, assetPass) });
  } catch (error) {
    console.error('GET /api/public/documents/:id failed:', error);
    res.status(500).json({ error: 'Unable to load document.' });
  }
});

app.get('/api/files/public/site-hero', requirePortfolioAccess, async (_req, res) => {
  try {
    const file = await getSiteHeroImageFile();
    if (!file) {
      res.status(404).json({ error: 'Custom hero image not found.' });
      return;
    }
    sendBinaryFile(res, file, false, Boolean(res.locals.isPrivateResponse));
  } catch (error) {
    console.error('GET /api/files/public/site-hero failed:', error);
    res.status(500).json({ error: 'Unable to serve hero image.' });
  }
});

app.get('/api/files/public/:kind/:entityId', requirePortfolioAccess, async (req, res) => {
  try {
    const { kind, entityId } = req.params;
    const allowedKinds = new Set([
      'document-pdf',
      'document-thumb',
      'resume-pdf',
      'project-thumb',
    ]);
    if (!allowedKinds.has(kind) || !isValidUuid(entityId)) {
      res.status(400).json({ error: 'Invalid file request.' });
      return;
    }

    const file = await getPublicFileRecord(kind, entityId);
    if (!file) {
      res.status(404).json({ error: 'File not found or not publicly available.' });
      return;
    }

    const isDownload = req.query.download === '1';
    sendBinaryFile(res, file, isDownload, Boolean(res.locals.isPrivateResponse));
  } catch (error) {
    console.error('GET /api/files/public failed:', error);
    res.status(500).json({ error: 'Unable to serve file.' });
  }
});

app.post('/api/public/contact', contactLimiter, requirePortfolioAccess, async (req, res) => {
  try {
    const parsed = contactFormSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please check your form details.',
      });
      return;
    }

    const saved = await createContactMessage(parsed.data);
    res.status(201).json({ id: saved.id, message: 'Thank you. Your message has been received.' });
  } catch (error) {
    console.error('POST /api/public/contact failed:', error);
    res.status(500).json({ error: 'Unable to submit message. Please try again later.' });
  }
});

// =========================================================================
// PRIVATE ADMIN API ROUTES (Signed Session Token OR Firebase Auth + Admin Role)
// =========================================================================

app.get('/api/admin/auth-config', async (_req, res) => {
  try {
    const envCreds = getConfiguredEnvCredentials();
    const saved = envCreds ? null : await getAdminPasswordCredential();
    res.json({
      googleLoginEnabled: true,
      envPasswordConfigured: Boolean(envCreds),
      hasSavedCredential: Boolean(saved),
      needsFirstRunSetup: !envCreds && !saved,
    });
  } catch (error) {
    console.error('GET /api/admin/auth-config failed:', error);
    res.status(500).json({ error: 'Unable to load authentication options.' });
  }
});

app.post('/api/admin/setup-password', authAttemptLimiter, async (req, res) => {
  try {
    if (getConfiguredEnvCredentials()) {
      res.status(409).json({
        error: 'Admin password is already configured via server environment variables.',
      });
      return;
    }

    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please enter a valid username and password.',
      });
      return;
    }

    const { username, password } = parsed.data;
    const { salt, hash } = hashPassword(password);
    const claimed = await claimInitialAdminPasswordCredential({
      username,
      salt,
      hash,
      updatedAt: new Date().toISOString(),
    });

    if (!claimed) {
      res.status(409).json({
        error: 'Admin credentials have already been created. Please sign in instead.',
      });
      return;
    }

    const email = getPrimaryAdminEmail();
    const token = createAdminSessionToken(username, email);
    res.status(201).json({
      token,
      admin: {
        id: 'local-admin',
        uid: `local-admin:${username.toLowerCase()}`,
        email,
        displayName: username,
        role: 'admin',
      },
    });
  } catch (error) {
    console.error('POST /api/admin/setup-password failed:', error);
    res.status(500).json({ error: 'Unable to set up admin credentials.' });
  }
});

app.post('/api/admin/login', authAttemptLimiter, async (req, res) => {
  try {
    const parsed = z
      .object({
        username: z.string().trim().min(1, 'Username is required.').max(64),
        password: z.string().min(1, 'Password is required.').max(128),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Username and password are required.',
      });
      return;
    }

    const inputUser = parsed.data.username.toLowerCase();
    const inputPass = parsed.data.password;

    const envCreds = getConfiguredEnvCredentials();
    let authenticatedUsername: string | null = null;

    if (envCreds) {
      const userOk = safeCompareStrings(inputUser, envCreds.username.toLowerCase());
      const passOk = safeCompareStrings(inputPass, envCreds.password);
      if (userOk && passOk) {
        authenticatedUsername = envCreds.username;
      }
    } else {
      const saved = await getAdminPasswordCredential();
      if (!saved) {
        res.status(403).json({
          error: 'No password has been set yet. Complete the first-run setup or sign in with Google.',
        });
        return;
      }
      const userOk = safeCompareStrings(inputUser, saved.username.toLowerCase());
      const passOk = verifyPassword(inputPass, saved.salt, saved.hash);
      if (userOk && passOk) {
        authenticatedUsername = saved.username;
      }
    }

    if (!authenticatedUsername) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const email = getPrimaryAdminEmail();
    const token = createAdminSessionToken(authenticatedUsername, email);
    res.json({
      token,
      admin: {
        id: 'local-admin',
        uid: `local-admin:${authenticatedUsername.toLowerCase()}`,
        email,
        displayName: authenticatedUsername,
        role: 'admin',
      },
    });
  } catch (error) {
    console.error('POST /api/admin/login failed:', error);
    res.status(500).json({ error: 'Unable to sign in. Please try again.' });
  }
});

app.post('/api/admin/logout', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/admin/change-password', requireAdmin, authAttemptLimiter, async (req, res) => {
  try {
    if (getConfiguredEnvCredentials()) {
      res.status(409).json({
        error: 'Credentials are controlled by ADMIN_USERNAME / ADMIN_PASSWORD in server settings.',
      });
      return;
    }

    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Please enter a valid username and password.',
      });
      return;
    }

    const { salt, hash } = hashPassword(parsed.data.password);
    await upsertAdminPasswordCredential({
      username: parsed.data.username,
      salt,
      hash,
      updatedAt: new Date().toISOString(),
    });
    res.json({ ok: true, username: parsed.data.username });
  } catch (error) {
    console.error('POST /api/admin/change-password failed:', error);
    res.status(500).json({ error: 'Unable to update admin credentials.' });
  }
});

app.get('/api/admin/me', requireAdmin, (req: AuthRequest, res) => {
  res.json({ admin: req.adminProfile });
});

app.get('/api/admin/access', requireAdmin, async (_req, res) => {
  try {
    const settings = await getPortfolioAccessSettings();
    res.json(settings);
  } catch (error) {
    console.error('GET /api/admin/access failed:', error);
    res.status(500).json({ error: 'Unable to load sharing settings.' });
  }
});

app.patch('/api/admin/access/visibility', requireAdmin, adminMutationLimiter, async (req, res) => {
  try {
    const parsed = z
      .object({ visibility: z.enum(['public', 'private']) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Visibility must be "public" or "private".' });
      return;
    }
    const settings = await setPortfolioVisibility(parsed.data.visibility);
    res.json(settings);
  } catch (error) {
    console.error('PATCH /api/admin/access/visibility failed:', error);
    res.status(500).json({ error: 'Unable to update portfolio visibility.' });
  }
});

app.post('/api/admin/access/share-links', requireAdmin, adminMutationLimiter, async (req, res) => {
  try {
    const parsed = z
      .object({
        label: z.string().trim().min(1, 'Label is required.').max(100),
        accessType: z.enum(['anyone', 'email']),
        allowedEmails: z.array(z.string().trim().email('Enter valid email address(es).')).max(50).default([]),
        expiresAt: z.string().datetime().nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid share link settings.' });
      return;
    }
    if (parsed.data.accessType === 'email' && parsed.data.allowedEmails.length === 0) {
      res.status(400).json({ error: 'Add at least one allowed email address.' });
      return;
    }
    const result = await createShareLink({
      label: parsed.data.label,
      accessType: parsed.data.accessType,
      allowedEmails: parsed.data.allowedEmails,
      expiresAt: parsed.data.expiresAt ?? null,
    });
    res.status(201).json(result);
  } catch (error) {
    console.error('POST /api/admin/access/share-links failed:', error);
    res.status(500).json({ error: 'Unable to create share link.' });
  }
});

app.patch('/api/admin/access/share-links/:id', requireAdmin, adminMutationLimiter, async (req, res) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid share link ID.' });
      return;
    }
    const parsed = z.object({ revoked: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload.' });
      return;
    }
    const settings = await toggleShareLinkRevoked(req.params.id, parsed.data.revoked);
    if (!settings) {
      res.status(404).json({ error: 'Share link not found.' });
      return;
    }
    res.json(settings);
  } catch (error) {
    console.error('PATCH /api/admin/access/share-links/:id failed:', error);
    res.status(500).json({ error: 'Unable to update share link.' });
  }
});

app.delete('/api/admin/access/share-links/:id', requireAdmin, adminMutationLimiter, async (req, res) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid share link ID.' });
      return;
    }
    const settings = await deleteShareLink(req.params.id);
    if (!settings) {
      res.status(404).json({ error: 'Share link not found.' });
      return;
    }
    res.json(settings);
  } catch (error) {
    console.error('DELETE /api/admin/access/share-links/:id failed:', error);
    res.status(500).json({ error: 'Unable to delete share link.' });
  }
});

app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  try {
    const overview = await getAdminOverview();
    res.json(overview);
  } catch (error) {
    console.error('GET /api/admin/overview failed:', error);
    res.status(500).json({ error: 'Unable to load dashboard statistics.' });
  }
});

app.get('/api/admin/files/:fileId', requireAdmin, async (req, res) => {
  try {
    if (!isValidUuid(req.params.fileId)) {
      res.status(400).json({ error: 'Invalid file ID.' });
      return;
    }
    const file = await getStoredFileById(req.params.fileId);
    if (!file) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    sendBinaryFile(res, file, req.query.download === '1', true);
  } catch (error) {
    console.error('GET /api/admin/files failed:', error);
    res.status(500).json({ error: 'Unable to retrieve file.' });
  }
});

app.get('/api/admin/documents', requireAdmin, async (req, res) => {
  try {
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const documents = await listAdminDocuments({ category, status, search });
    res.json({ documents });
  } catch (error) {
    console.error('GET /api/admin/documents failed:', error);
    res.status(500).json({ error: 'Unable to load documents.' });
  }
});

app.post(
  '/api/admin/documents',
  requireAdmin,
  adminMutationLimiter,
  upload.fields([
    { name: 'pdf', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const pdfFile = files?.pdf?.[0];
      const thumbFile = files?.thumbnail?.[0];

      if (!pdfFile) {
        res.status(400).json({ error: 'Please select a PDF, Excel (.xlsx/.xls), or CSV file to upload.' });
        return;
      }

      const safeDocName = sanitizeFilename(pdfFile.originalname);
      const detectedDocMime = detectDocumentMimeFromUpload(pdfFile.buffer, safeDocName);
      if (!detectedDocMime) {
        res.status(400).json({
          error: 'Invalid file content. Only valid PDF, Excel (.xlsx, .xls), or CSV files are allowed.',
        });
        return;
      }

      let validatedThumb: { filename: string; mimeType: string; buffer: Buffer } | null = null;
      if (thumbFile) {
        if (thumbFile.size > 5 * 1024 * 1024) {
          res.status(400).json({ error: 'Thumbnail image must be 5 MB or smaller.' });
          return;
        }
        const mime = detectImageMimeFromBytes(thumbFile.buffer);
        if (!mime) {
          res.status(400).json({ error: 'Thumbnail must be a valid PNG, JPEG, or WebP image.' });
          return;
        }
        validatedThumb = {
          filename: sanitizeFilename(thumbFile.originalname),
          mimeType: mime,
          buffer: thumbFile.buffer,
        };
      }

      const parsedMeta = documentMetadataSchema.safeParse({
        title: req.body.title,
        description: req.body.description ?? '',
        category: req.body.category,
        projectName: req.body.projectName ?? '',
        author: req.body.author || 'Tapas Kumar Ghosh',
        tags: parseTagsField(req.body.tags),
        status: req.body.status || 'draft',
      });

      if (!parsedMeta.success) {
        res.status(400).json({
          error: parsedMeta.error.issues[0]?.message || 'Invalid document metadata.',
        });
        return;
      }

      const created = await createDocumentWithFiles({
        ...parsedMeta.data,
        pdf: {
          filename: safeDocName,
          mimeType: detectedDocMime,
          buffer: pdfFile.buffer,
        },
        thumbnail: validatedThumb,
      });

      res.status(201).json({ document: created });
    } catch (error) {
      console.error('POST /api/admin/documents failed:', error);
      res.status(500).json({ error: 'Failed to upload document.' });
    }
  },
);

app.patch(
  '/api/admin/documents/:id',
  requireAdmin,
  adminMutationLimiter,
  upload.single('thumbnail'),
  async (req, res) => {
    try {
      if (!isValidUuid(req.params.id)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }

      let validatedThumb: { filename: string; mimeType: string; buffer: Buffer } | null = null;
      if (req.file) {
        if (req.file.size > 5 * 1024 * 1024) {
          res.status(400).json({ error: 'Thumbnail image must be 5 MB or smaller.' });
          return;
        }
        const mime = detectImageMimeFromBytes(req.file.buffer);
        if (!mime) {
          res.status(400).json({ error: 'Thumbnail must be a valid PNG, JPEG, or WebP image.' });
          return;
        }
        validatedThumb = {
          filename: sanitizeFilename(req.file.originalname),
          mimeType: mime,
          buffer: req.file.buffer,
        };
      }

      const patchPayload: Record<string, unknown> = {};
      if (req.body.title !== undefined) patchPayload.title = req.body.title;
      if (req.body.description !== undefined) patchPayload.description = req.body.description;
      if (req.body.category !== undefined) patchPayload.category = req.body.category;
      if (req.body.projectName !== undefined) patchPayload.projectName = req.body.projectName;
      if (req.body.author !== undefined) patchPayload.author = req.body.author;
      if (req.body.tags !== undefined) patchPayload.tags = parseTagsField(req.body.tags);
      if (req.body.status !== undefined) patchPayload.status = req.body.status;

      const partialSchema = documentMetadataSchema.partial();
      const parsed = partialSchema.safeParse(patchPayload);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid update data.',
        });
        return;
      }

      const updated = await updateDocumentRecord(req.params.id, parsed.data, validatedThumb);
      if (!updated) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      res.json({ document: updated });
    } catch (error) {
      console.error('PATCH /api/admin/documents/:id failed:', error);
      res.status(500).json({ error: 'Failed to update document.' });
    }
  },
);

app.post(
  '/api/admin/documents/:id/replace-pdf',
  requireAdmin,
  adminMutationLimiter,
  upload.single('pdf'),
  async (req, res) => {
    try {
      if (!isValidUuid(req.params.id)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Please select a replacement PDF, Excel (.xlsx/.xls), or CSV file.' });
        return;
      }
      const safeReplaceName = sanitizeFilename(req.file.originalname);
      const detectedReplaceMime = detectDocumentMimeFromUpload(req.file.buffer, safeReplaceName);
      if (!detectedReplaceMime) {
        res.status(400).json({
          error: 'Invalid file content. Only valid PDF, Excel (.xlsx, .xls), or CSV files are accepted.',
        });
        return;
      }

      const updated = await replaceDocumentPdf(req.params.id, {
        filename: safeReplaceName,
        mimeType: detectedReplaceMime,
        buffer: req.file.buffer,
      });
      if (!updated) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      res.json({ document: updated });
    } catch (error) {
      console.error('POST /api/admin/documents/:id/replace-pdf failed:', error);
      res.status(500).json({ error: 'Failed to replace PDF.' });
    }
  },
);

app.delete(
  '/api/admin/documents/:id',
  requireAdmin,
  adminMutationLimiter,
  async (req, res) => {
    try {
      if (!isValidUuid(req.params.id)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      const deleted = await deleteDocumentAndFiles(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/admin/documents/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete document.' });
    }
  },
);

app.get('/api/admin/projects', requireAdmin, async (_req, res) => {
  try {
    const projects = await listProjects(true);
    res.json({ projects });
  } catch (error) {
    console.error('GET /api/admin/projects failed:', error);
    res.status(500).json({ error: 'Unable to load projects.' });
  }
});

app.post(
  '/api/admin/projects',
  requireAdmin,
  adminMutationLimiter,
  upload.single('thumbnail'),
  async (req, res) => {
    try {
      const parsed = projectInputSchema.safeParse({
        title: req.body.title,
        description: req.body.description,
        industry: req.body.industry,
        contribution: req.body.contribution,
        thumbnailUrl: req.body.thumbnailUrl || null,
        status: req.body.status || 'published',
        displayOrder: req.body.displayOrder !== undefined ? Number(req.body.displayOrder) : 0,
      });
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project data.' });
        return;
      }

      let thumb: { filename: string; mimeType: string; buffer: Buffer } | null = null;
      if (req.file) {
        const mime = detectImageMimeFromBytes(req.file.buffer);
        if (!mime || req.file.size > 5 * 1024 * 1024) {
          res.status(400).json({ error: 'Thumbnail must be a PNG, JPEG, or WebP image (max 5 MB).' });
          return;
        }
        thumb = { filename: sanitizeFilename(req.file.originalname), mimeType: mime, buffer: req.file.buffer };
      }

      const project = await createProject(parsed.data, thumb);
      res.status(201).json({ project });
    } catch (error) {
      console.error('POST /api/admin/projects failed:', error);
      res.status(500).json({ error: 'Failed to create project.' });
    }
  },
);

app.patch(
  '/api/admin/projects/:id',
  requireAdmin,
  adminMutationLimiter,
  upload.single('thumbnail'),
  async (req, res) => {
    try {
      if (!isValidUuid(req.params.id)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      const payload: Record<string, unknown> = {};
      if (req.body.title !== undefined) payload.title = req.body.title;
      if (req.body.description !== undefined) payload.description = req.body.description;
      if (req.body.industry !== undefined) payload.industry = req.body.industry;
      if (req.body.contribution !== undefined) payload.contribution = req.body.contribution;
      if (req.body.thumbnailUrl !== undefined) payload.thumbnailUrl = req.body.thumbnailUrl || null;
      if (req.body.status !== undefined) payload.status = req.body.status;
      if (req.body.displayOrder !== undefined) payload.displayOrder = Number(req.body.displayOrder);

      const parsed = projectInputSchema.partial().safeParse(payload);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project fields.' });
        return;
      }

      let thumb: { filename: string; mimeType: string; buffer: Buffer } | null = null;
      if (req.file) {
        const mime = detectImageMimeFromBytes(req.file.buffer);
        if (!mime || req.file.size > 5 * 1024 * 1024) {
          res.status(400).json({ error: 'Thumbnail must be a PNG, JPEG, or WebP image (max 5 MB).' });
          return;
        }
        thumb = { filename: sanitizeFilename(req.file.originalname), mimeType: mime, buffer: req.file.buffer };
      }

      const project = await updateProject(req.params.id, parsed.data, thumb);
      if (!project) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json({ project });
    } catch (error) {
      console.error('PATCH /api/admin/projects/:id failed:', error);
      res.status(500).json({ error: 'Failed to update project.' });
    }
  },
);

app.delete(
  '/api/admin/projects/:id',
  requireAdmin,
  adminMutationLimiter,
  async (req, res) => {
    try {
      if (!isValidUuid(req.params.id)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      const deleted = await deleteProject(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/admin/projects/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete project.' });
    }
  },
);

app.get('/api/admin/resumes', requireAdmin, async (_req, res) => {
  try {
    const resumes = await listAdminResumes();
    res.json({ resumes });
  } catch (error) {
    console.error('GET /api/admin/resumes failed:', error);
    res.status(500).json({ error: 'Unable to load resume versions.' });
  }
});

app.post(
  '/api/admin/resumes',
  requireAdmin,
  adminMutationLimiter,
  upload.single('pdf'),
  async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please select a resume PDF file.' });
        return;
      }
      if (!isPdfMagicBytes(req.file.buffer)) {
        res.status(400).json({ error: 'Invalid file content. Please upload a valid PDF resume.' });
        return;
      }
      const parsed = resumeMetadataSchema.safeParse({
        title: req.body.title,
        versionLabel: req.body.versionLabel || 'Current',
        status: req.body.status === 'published' ? 'published' : 'draft',
      });
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid resume details.' });
        return;
      }

      const resume = await createResumeUpload({
        ...parsed.data,
        pdf: {
          filename: sanitizeFilename(req.file.originalname),
          buffer: req.file.buffer,
        },
      });
      res.status(201).json({ resume });
    } catch (error) {
      console.error('POST /api/admin/resumes failed:', error);
      res.status(500).json({ error: 'Failed to upload resume.' });
    }
  },
);

app.post(
  '/api/admin/resumes/:id/publish',
  requireAdmin,
  adminMutationLimiter,
  async (req, res) => {
    try {
      if (!isValidUuid(req.params.id)) {
        res.status(400).json({ error: 'Invalid resume ID.' });
        return;
      }
      const resume = await publishResumeVersion(req.params.id);
      if (!resume) {
        res.status(404).json({ error: 'Resume version not found.' });
        return;
      }
      res.json({ resume });
    } catch (error) {
      console.error('POST /api/admin/resumes/:id/publish failed:', error);
      res.status(500).json({ error: 'Failed to publish resume.' });
    }
  },
);

app.delete(
  '/api/admin/resumes/:id',
  requireAdmin,
  adminMutationLimiter,
  async (req, res) => {
    try {
      if (!isValidUuid(req.params.id)) {
        res.status(400).json({ error: 'Invalid resume ID.' });
        return;
      }
      const ok = await deleteResumeVersion(req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'Resume version not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/admin/resumes/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete resume version.' });
    }
  },
);

app.get('/api/admin/settings', requireAdmin, async (_req, res) => {
  try {
    const content = await getSiteContent();
    res.json({ content });
  } catch (error) {
    console.error('GET /api/admin/settings failed:', error);
    res.status(500).json({ error: 'Unable to load website settings.' });
  }
});

app.put('/api/admin/settings', requireAdmin, adminMutationLimiter, async (req, res) => {
  try {
    const parsed = siteContentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid website content.' });
      return;
    }
    const content = await updateSiteContent(parsed.data);
    res.json({ content });
  } catch (error) {
    console.error('PUT /api/admin/settings failed:', error);
    res.status(500).json({ error: 'Failed to save website content.' });
  }
});

app.post(
  '/api/admin/settings/hero-image',
  requireAdmin,
  adminMutationLimiter,
  upload.single('image'),
  async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please select an image file.' });
        return;
      }
      if (req.file.size > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Hero image must be 5 MB or smaller.' });
        return;
      }
      const mime = detectImageMimeFromBytes(req.file.buffer);
      if (!mime) {
        res.status(400).json({ error: 'Hero image must be a valid PNG, JPEG, or WebP file.' });
        return;
      }
      const heroImageUrl = await saveHeroImage({
        filename: sanitizeFilename(req.file.originalname),
        mimeType: mime,
        buffer: req.file.buffer,
      });
      res.json({ heroImageUrl });
    } catch (error) {
      console.error('POST /api/admin/settings/hero-image failed:', error);
      res.status(500).json({ error: 'Failed to upload hero image.' });
    }
  },
);

app.delete(
  '/api/admin/settings/hero-image',
  requireAdmin,
  adminMutationLimiter,
  async (_req, res) => {
    try {
      const heroImageUrl = await resetHeroImage();
      res.json({ heroImageUrl });
    } catch (error) {
      console.error('DELETE /api/admin/settings/hero-image failed:', error);
      res.status(500).json({ error: 'Failed to reset hero image.' });
    }
  },
);

app.get('/api/admin/messages', requireAdmin, async (_req, res) => {
  try {
    const messages = await listContactMessages();
    res.json({ messages });
  } catch (error) {
    console.error('GET /api/admin/messages failed:', error);
    res.status(500).json({ error: 'Unable to load inquiries.' });
  }
});

app.patch('/api/admin/messages/:id', requireAdmin, adminMutationLimiter, async (req, res) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid inquiry ID.' });
      return;
    }
    const isRead = Boolean(req.body?.isRead);
    const updated = await updateContactMessageRead(req.params.id, isRead);
    if (!updated) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    res.json({ message: updated });
  } catch (error) {
    console.error('PATCH /api/admin/messages/:id failed:', error);
    res.status(500).json({ error: 'Failed to update inquiry.' });
  }
});

app.delete('/api/admin/messages/:id', requireAdmin, adminMutationLimiter, async (req, res) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ error: 'Invalid inquiry ID.' });
      return;
    }
    const deleted = await deleteContactMessage(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/admin/messages/:id failed:', error);
    res.status(500).json({ error: 'Failed to delete inquiry.' });
  }
});

// Handle multer upload errors gracefully
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Uploaded file exceeds the 15 MB limit.' });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    next(err);
  },
);

return app;
}
