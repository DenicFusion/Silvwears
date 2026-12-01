import { cert, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import fs from 'fs';
import path from 'path';

interface AppletFirebaseConfig {
  projectId: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

function loadAppletConfig(): AppletFirebaseConfig {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    return JSON.parse(raw) as AppletFirebaseConfig;
  }
  return {
    projectId:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      '',
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || '(default)',
    storageBucket:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      process.env.VITE_FIREBASE_STORAGE_BUCKET ||
      '',
  };
}

function parseServiceAccount(raw: string): Record<string, string> {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, string>;
  }
  // Support base64-encoded service account JSON as well
  const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
  return JSON.parse(decoded) as Record<string, string>;
}

const appletConfig = loadAppletConfig();

function getAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const serviceAccountEnv = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (serviceAccountEnv) {
    const parsed = parseServiceAccount(serviceAccountEnv);
    if (parsed.private_key && parsed.private_key.includes('\\n')) {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return initializeApp({
      credential: cert(parsed),
      projectId: parsed.project_id || appletConfig.projectId,
      storageBucket:
        appletConfig.storageBucket || `${parsed.project_id}.firebasestorage.app`,
    });
  }

  // Application Default Credentials (AI Studio preview / GCP runtime)
  return initializeApp({
    projectId: appletConfig.projectId,
    storageBucket: appletConfig.storageBucket,
  });
}

export const adminApp = getAdminApp();

const configuredDbId =
  process.env.FIRESTORE_DATABASE_ID?.trim() || appletConfig.firestoreDatabaseId?.trim();

export const adminDb =
  configuredDbId && configuredDbId !== '(default)'
    ? getFirestore(adminApp, configuredDbId)
    : getFirestore(adminApp);

export const adminAuth = getAuth(adminApp);
export const adminStorage = getStorage(adminApp);
export const firebaseProjectId = appletConfig.projectId;
export const firebaseStorageBucket = appletConfig.storageBucket || '';

export function isVercelMissingCredentialsError(err: unknown): boolean {
  if (!process.env.VERCEL || process.env.FIREBASE_SERVICE_ACCOUNT?.trim()) {
    return false;
  }
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as { message?: unknown }).message || '');
  return (
    msg.includes('Could not load the default credentials') ||
    msg.includes('Unable to detect a Project Id') ||
    msg.includes('metadata') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('UNAUTHENTICATED')
  );
}

export function isFirestoreIamError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown };
  const msg = String(e.message || '');
  return (
    e.code === 7 ||
    e.code === 'PERMISSION_DENIED' ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('Could not load the default credentials')
  );
}
