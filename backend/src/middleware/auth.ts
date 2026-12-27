import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyAdminSessionToken } from '../lib/admin-session.ts';
import { db } from '../db/index.ts';
import { isMongoEnabled } from '../db/mongo.ts';
import { findOrUpsertAdminProfile } from '../db/mongo-repository.ts';
import { adminProfiles } from '../db/schema.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminProfile?: {
    id: string;
    uid: string;
    email: string;
    displayName: string;
    role: string;
  };
}

function getConfiguredAdminEmails(): Set<string> {
  const configured = process.env['ADMIN_EMAIL'] || 'tapas.ghosh4154@gmail.com';
  return new Set(
    configured
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token.' });
    return;
  }

  const sessionPayload = verifyAdminSessionToken(token);
  if (sessionPayload) {
    req.adminProfile = {
      id: 'local-admin',
      uid: sessionPayload.uid,
      email: sessionPayload.email,
      displayName: sessionPayload.name,
      role: 'admin',
    };
    next();
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session.' });
    return;
  }

  const email = (decoded.email ?? '').trim().toLowerCase();
  if (!email || !decoded.email_verified) {
    res.status(403).json({ error: 'Forbidden: Verified administrator email is required.' });
    return;
  }

  try {
    const allowedEmails = getConfiguredAdminEmails();
    const isAllowlisted = allowedEmails.has(email);

    let profile:
      | { id: string; uid: string; email: string; displayName: string; role: string }
      | null
      | undefined;

    if (isMongoEnabled()) {
      profile = await findOrUpsertAdminProfile({
        uid: decoded.uid,
        email,
        displayName: decoded.name ?? 'Administrator',
        isAllowlisted,
      });
    } else {
      const existingRows = await db
        .select()
        .from(adminProfiles)
        .where(eq(adminProfiles.uid, decoded.uid))
        .limit(1);

      profile = existingRows[0];

      if (!profile && isAllowlisted) {
        const inserted = await db
          .insert(adminProfiles)
          .values({
            uid: decoded.uid,
            email,
            displayName: decoded.name ?? 'Administrator',
            role: 'admin',
          })
          .onConflictDoUpdate({
            target: adminProfiles.uid,
            set: {
              email,
              displayName: decoded.name ?? 'Administrator',
              role: 'admin',
            },
          })
          .returning();
        profile = inserted[0];
      } else if (profile && isAllowlisted && profile.role !== 'admin') {
        const updated = await db
          .update(adminProfiles)
          .set({ role: 'admin', email })
          .where(eq(adminProfiles.uid, decoded.uid))
          .returning();
        profile = updated[0];
      }
    }

    if (!profile || profile.role !== 'admin') {
      console.warn(`Rejected unauthorized /admin access attempt for email: ${email}`);
      res.status(403).json({
        error: `Forbidden: "${email}" is not authorized to access the admin dashboard.`,
      });
      return;
    }

    req.user = decoded;
    req.adminProfile = {
      id: profile.id,
      uid: profile.uid,
      email: profile.email,
      displayName: profile.displayName,
      role: profile.role,
    };
    next();
  } catch (error) {
    console.error('Admin authorization check failed:', error);
    res.status(500).json({ error: 'Failed to verify administrator permissions.' });
  }
};
