import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveFirebaseProjectId(): string | undefined {
  const fromEnv = process.env['FIREBASE_PROJECT_ID']?.trim();
  if (fromEnv) return fromEnv;

  const candidatePaths = [
    path.resolve(__dirname, '../../firebase-applet-config.json'),
    path.resolve(__dirname, '../../../firebase-applet-config.json'),
  ];

  for (const configPath of candidatePaths) {
    if (fs.existsSync(configPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
          projectId?: string;
        };
        if (parsed.projectId?.trim()) {
          return parsed.projectId.trim();
        }
      } catch {
        // Ignore malformed optional config file
      }
    }
  }

  return undefined;
}

const projectId = resolveFirebaseProjectId();

const adminApp = getApps().length
  ? getApp()
  : projectId
    ? initializeApp({ projectId })
    : initializeApp();

export const adminAuth = getAuth(adminApp);
