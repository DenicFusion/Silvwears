import { cert, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';
import fs from 'fs';
import path from 'path';

interface AppletFirebaseConfig {
  projectId: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}

function loadAppletConfig(): AppletFirebaseConfig {
  const candidates: string[] = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  try {
    if (typeof __dirname !== 'undefined') {
      candidates.push(path.resolve(__dirname, '../firebase-applet-config.json'));
    }
  } catch {
    // Ignore in pure ESM
  }
  try {
    const metaUrl = import.meta?.url;
    if (typeof metaUrl === 'string' && metaUrl) {
      candidates.push(new URL('../firebase-applet-config.json', metaUrl).pathname);
    }
  } catch {
    // Ignore in CJS
  }

  for (const configPath of candidates) {
    try {
      if (fs.existsSync(configPath)) {
        const raw = fs.readFileSync(configPath, 'utf-8');
        return JSON.parse(raw) as AppletFirebaseConfig;
      }
    } catch {
      // Try next candidate
    }
  }
  return {
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || '',
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || '(default)',
    storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  };
}

function unwrapOuterQuotes(value: string): string {
  const t = value.trim();
  if (
    (t.startsWith("'") && t.endsWith("'")) ||
    (t.startsWith('"') && t.endsWith('"'))
  ) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function parseServiceAccountJsonText(text: string): Record<string, string> {
  try {
    return JSON.parse(text) as Record<string, string>;
  } catch {
    // Recover if literal newlines were pasted inside the JSON string (common on mobile)
    const sanitized = text.replace(/\r?\n/g, '\\n');
    return JSON.parse(sanitized) as Record<string, string>;
  }
}

function parseServiceAccount(raw: string): Record<string, string> {
  const trimmed = unwrapOuterQuotes(raw);
  if (trimmed.startsWith('-----BEGIN')) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT contains only the PEM private key instead of the full service account JSON file. Paste the entire JSON file contents downloaded from Firebase Console → Project Settings → Service Accounts.'
    );
  }
  if (trimmed.startsWith('{')) {
    return parseServiceAccountJsonText(trimmed);
  }
  // Support base64-encoded service account JSON
  const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
  if (!decoded.startsWith('{')) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT is not valid JSON or base64-encoded service account JSON.'
    );
  }
  return parseServiceAccountJsonText(decoded);
}

const appletConfig = loadAppletConfig();

let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;
let cachedAuth: Auth | null = null;
let cachedStorage: Storage | null = null;
let initError: Error | null = null;

function ensureAdminApp(): App {
  if (cachedApp) return cachedApp;
  if (initError) throw initError;

  try {
    if (getApps().length > 0) {
      cachedApp = getApp();
      return cachedApp;
    }

    const serviceAccountEnv = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
    if (serviceAccountEnv) {
      const parsed = parseServiceAccount(serviceAccountEnv);
      if (!parsed.client_email || !parsed.private_key) {
        throw new Error(
          'FIREBASE_SERVICE_ACCOUNT JSON is missing client_email or private_key.'
        );
      }
      if (parsed.private_key.includes('\\n')) {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      cachedApp = initializeApp({
        credential: cert(parsed),
        projectId: parsed.project_id || appletConfig.projectId,
        storageBucket:
          appletConfig.storageBucket || `${parsed.project_id}.firebasestorage.app`,
      });
      return cachedApp;
    }

    if (process.env.VERCEL) {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT environment variable is not set in Vercel. Paste the full JSON file from Firebase Console → Project Settings → Service Accounts into Vercel Environment Variables and redeploy.'
      );
    }

    // Application Default Credentials (AI Studio preview / GCP runtime)
    cachedApp = initializeApp({
      projectId: appletConfig.projectId,
      storageBucket: appletConfig.storageBucket,
    });
    return cachedApp;
  } catch (err) {
    initError = err instanceof Error ? err : new Error(String(err));
    throw initError;
  }
}

function getDbInstance(): Firestore {
  if (cachedDb) return cachedDb;
  const app = ensureAdminApp();
  const configuredDbId =
    process.env.FIRESTORE_DATABASE_ID?.trim() || appletConfig.firestoreDatabaseId?.trim();
  cachedDb =
    configuredDbId && configuredDbId !== '(default)'
      ? getFirestore(app, configuredDbId)
      : getFirestore(app);
  return cachedDb;
}

function getAuthInstance(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(ensureAdminApp());
  return cachedAuth;
}

function getStorageInstance(): Storage {
  if (cachedStorage) return cachedStorage;
  cachedStorage = getStorage(ensureAdminApp());
  return cachedStorage;
}

function createLazyProxy<T extends object>(getter: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      const instance = getter();
      const value = Reflect.get(instance, prop, instance);
      return typeof value === 'function' ? value.bind(instance) : value;
    },
  });
}

export const adminDb: Firestore = createLazyProxy(getDbInstance);
export const adminAuth: Auth = createLazyProxy(getAuthInstance);
export const adminStorage: Storage = createLazyProxy(getStorageInstance);
export const firebaseProjectId = appletConfig.projectId;
export const firebaseStorageBucket = appletConfig.storageBucket || '';

export function getFirebaseInitError(): string | null {
  try {
    ensureAdminApp();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

export function isVercelMissingCredentialsError(err: unknown): boolean {
  if (!process.env.VERCEL) {
    return false;
  }
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null
        ? String((err as { message?: unknown }).message || '')
        : '';
  if (
    msg.includes('FIREBASE_SERVICE_ACCOUNT') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('Unable to detect a Project Id')
  ) {
    return true;
  }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT?.trim()) {
    return (
      msg.includes('metadata') ||
      msg.includes('PERMISSION_DENIED') ||
      msg.includes('UNAUTHENTICATED')
    );
  }
  return false;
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
