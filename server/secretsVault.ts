import {
  ADMIN_ORIGIN,
  MAIL_DOMAIN,
  PUBLIC_ORIGIN,
  SUPPORT_EMAIL,
  WEBMAIL_ORIGIN,
} from '../src/shared/domains.js';
import type {
  AdminIntegrationsSummary,
  IntegrationSecretFieldState,
  StorePublicSettings,
} from '../src/shared/types.js';
import {
  decryptSecret,
  encryptSecret,
  isUsingEphemeralEncryptionKey,
  maskSecretKey,
} from './crypto.js';
import {
  adminDb,
  firebaseProjectId,
  getFirebaseInitError,
} from './firebaseAdmin.js';

export type SecretFieldKey =
  | 'korapaySecret'
  | 'resendApiKey'
  | 'resendWebhookSecret'
  | 'geminiApiKey'
  | 'vapidPrivateKey'
  | 'unsubscribeSecret'
  | 'cronSecret';

interface VaultEntry {
  ciphertext: string;
  iv: string;
  authTag: string;
  masked: string;
  updatedAt: number;
}

interface SecretsDocData {
  korapaySecretCiphertext?: string;
  korapaySecretIv?: string;
  korapaySecretAuthTag?: string;
  korapaySecretMasked?: string;
  vault?: Partial<Record<SecretFieldKey, VaultEntry>>;
  geminiModel?: string;
  vapidPublicKey?: string;
  vapidSubject?: string;
  updatedAt?: number;
  updatedBy?: string;
}

const CACHE_TTL_MS = 30_000;
let cachedDoc: { data: SecretsDocData; loadedAt: number } | null = null;

export function invalidateSecretsCache(): void {
  cachedDoc = null;
}

async function readSecretsDoc(): Promise<SecretsDocData> {
  const now = Date.now();
  if (cachedDoc && now - cachedDoc.loadedAt < CACHE_TTL_MS) {
    return cachedDoc.data;
  }
  try {
    const snap = await adminDb.collection('settings').doc('secrets').get();
    const data = snap.exists ? ((snap.data() as SecretsDocData) || {}) : {};
    cachedDoc = { data, loadedAt: now };
    return data;
  } catch {
    return {};
  }
}

function decryptVaultEntry(entry: VaultEntry | undefined): string | null {
  if (!entry || !entry.ciphertext || !entry.iv || !entry.authTag) return null;
  try {
    const val = decryptSecret({
      ciphertext: entry.ciphertext,
      iv: entry.iv,
      authTag: entry.authTag,
    }).trim();
    return val || null;
  } catch {
    return null;
  }
}

export async function getVaultSecretOnly(field: SecretFieldKey): Promise<string | null> {
  const doc = await readSecretsDoc();
  const entry = doc.vault?.[field];
  const fromVault = decryptVaultEntry(entry);
  if (fromVault) return fromVault;

  if (
    field === 'korapaySecret' &&
    doc.korapaySecretCiphertext &&
    doc.korapaySecretIv &&
    doc.korapaySecretAuthTag
  ) {
    try {
      const legacy = decryptSecret({
        ciphertext: doc.korapaySecretCiphertext,
        iv: doc.korapaySecretIv,
        authTag: doc.korapaySecretAuthTag,
      }).trim();
      return legacy || null;
    } catch {
      return null;
    }
  }

  return null;
}

export async function getResolvedSecret(
  field: SecretFieldKey,
  envNames: string[]
): Promise<string | null> {
  const vaultVal = await getVaultSecretOnly(field);
  if (vaultVal) return vaultVal;

  for (const name of envNames) {
    const envVal = process.env[name]?.trim();
    if (envVal) return envVal;
  }
  return null;
}

export async function getVaultConfigValue(
  key: 'geminiModel' | 'vapidPublicKey' | 'vapidSubject',
  envNames: string[]
): Promise<string> {
  const doc = await readSecretsDoc();
  const raw = doc[key];
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  for (const name of envNames) {
    const envVal = process.env[name]?.trim();
    if (envVal) return envVal;
  }
  return '';
}

function buildFieldState(
  doc: SecretsDocData,
  field: SecretFieldKey,
  envNames: string[]
): IntegrationSecretFieldState {
  const entry = doc.vault?.[field];
  if (entry?.ciphertext && entry?.iv && entry?.authTag) {
    return {
      configured: true,
      source: 'vault',
      masked: entry.masked || '••••••••',
      updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : doc.updatedAt || null,
    };
  }

  if (
    field === 'korapaySecret' &&
    doc.korapaySecretCiphertext &&
    doc.korapaySecretIv &&
    doc.korapaySecretAuthTag
  ) {
    return {
      configured: true,
      source: 'vault',
      masked: doc.korapaySecretMasked || 'sk_••••',
      updatedAt: typeof doc.updatedAt === 'number' ? doc.updatedAt : null,
    };
  }

  for (const name of envNames) {
    const envVal = process.env[name]?.trim();
    if (envVal) {
      return {
        configured: true,
        source: 'env',
        masked: maskSecretKey(envVal),
        updatedAt: null,
      };
    }
  }

  return {
    configured: false,
    source: 'none',
    masked: null,
    updatedAt: null,
  };
}

export async function saveIntegrationsVault(params: {
  adminEmail: string;
  secrets?: Partial<Record<SecretFieldKey, string>>;
  clearSecrets?: SecretFieldKey[];
  config?: {
    geminiModel?: string;
    vapidPublicKey?: string;
    vapidSubject?: string;
  };
}): Promise<{ maskedUpdated: Partial<Record<SecretFieldKey, string>> }> {
  const now = Date.now();
  const existing = await readSecretsDoc();
  const nextVault: Partial<Record<SecretFieldKey, VaultEntry | null>> = {
    ...(existing.vault || {}),
  };

  const maskedUpdated: Partial<Record<SecretFieldKey, string>> = {};
  const topLevelUpdates: Record<string, unknown> = {
    updatedAt: now,
    updatedBy: params.adminEmail,
  };

  for (const fieldToClear of params.clearSecrets || []) {
    delete nextVault[fieldToClear];
    if (fieldToClear === 'korapaySecret') {
      topLevelUpdates.korapaySecretCiphertext = '';
      topLevelUpdates.korapaySecretIv = '';
      topLevelUpdates.korapaySecretAuthTag = '';
      topLevelUpdates.korapaySecretMasked = '';
    }
  }

  for (const [rawKey, rawVal] of Object.entries(params.secrets || {})) {
    const field = rawKey as SecretFieldKey;
    const trimmed = typeof rawVal === 'string' ? rawVal.trim() : '';
    if (!trimmed) continue;

    const encrypted = encryptSecret(trimmed);
    const masked = maskSecretKey(trimmed);
    maskedUpdated[field] = masked;

    nextVault[field] = {
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      masked,
      updatedAt: now,
    };

    if (field === 'korapaySecret') {
      topLevelUpdates.korapaySecretCiphertext = encrypted.ciphertext;
      topLevelUpdates.korapaySecretIv = encrypted.iv;
      topLevelUpdates.korapaySecretAuthTag = encrypted.authTag;
      topLevelUpdates.korapaySecretMasked = masked;
    }
  }

  if (params.config) {
    if (params.config.geminiModel !== undefined) {
      topLevelUpdates.geminiModel = params.config.geminiModel.trim();
    }
    if (params.config.vapidPublicKey !== undefined) {
      topLevelUpdates.vapidPublicKey = params.config.vapidPublicKey.trim();
    }
    if (params.config.vapidSubject !== undefined) {
      topLevelUpdates.vapidSubject = params.config.vapidSubject.trim();
    }
  }

  await adminDb
    .collection('settings')
    .doc('secrets')
    .set(
      {
        ...topLevelUpdates,
        vault: nextVault,
      },
      { merge: true }
    );

  invalidateSecretsCache();
  return { maskedUpdated };
}

export async function getFullIntegrationsSummary(params: {
  publicSettings: StorePublicSettings;
  korapayWebhookUrl: string;
  resendWebhookUrl: string;
  cronCleanupUrl: string;
}): Promise<AdminIntegrationsSummary> {
  const doc = await readSecretsDoc();
  const s = params.publicSettings;

  const geminiModel =
    (typeof doc.geminiModel === 'string' && doc.geminiModel.trim()) ||
    process.env.GEMINI_MODEL?.trim() ||
    'gemini-4-hydrogen';

  const vapidPublicKey =
    (typeof doc.vapidPublicKey === 'string' && doc.vapidPublicKey.trim()) ||
    process.env.VAPID_PUBLIC_KEY?.trim() ||
    process.env.VITE_VAPID_PUBLIC_KEY?.trim() ||
    '';

  const vapidSubject =
    (typeof doc.vapidSubject === 'string' && doc.vapidSubject.trim()) ||
    process.env.VAPID_SUBJECT?.trim() ||
    `mailto:${SUPPORT_EMAIL}`;

  const cloudinaryCloudName =
    (s.cloudinaryCloudName || '').trim() ||
    (process.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();

  const cloudinaryUploadPreset =
    (s.cloudinaryUploadPreset || '').trim() ||
    (process.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();

  const firebaseErr = getFirebaseInitError();
  const firebaseAuthMode: AdminIntegrationsSummary['config']['firebaseAuthMode'] =
    firebaseErr
      ? 'unconfigured'
      : process.env.FIREBASE_SERVICE_ACCOUNT?.trim()
        ? 'service_account'
        : 'adc';

  return {
    usingEphemeralEncryptionKey: isUsingEphemeralEncryptionKey(),
    updatedAt: typeof doc.updatedAt === 'number' ? doc.updatedAt : null,
    webhookUrls: {
      korapay: params.korapayWebhookUrl,
      resendAllEvents: params.resendWebhookUrl,
      cronCleanup: params.cronCleanupUrl,
    },
    secrets: {
      korapaySecret: buildFieldState(doc, 'korapaySecret', ['KORAPAY_SECRET_KEY']),
      resendApiKey: buildFieldState(doc, 'resendApiKey', ['RESEND_API_KEY']),
      resendWebhookSecret: buildFieldState(doc, 'resendWebhookSecret', [
        'RESEND_WEBHOOK_SECRET',
      ]),
      geminiApiKey: buildFieldState(doc, 'geminiApiKey', ['GEMINI_API_KEY']),
      vapidPrivateKey: buildFieldState(doc, 'vapidPrivateKey', ['VAPID_PRIVATE_KEY']),
      unsubscribeSecret: buildFieldState(doc, 'unsubscribeSecret', [
        'UNSUBSCRIBE_SECRET',
      ]),
      cronSecret: buildFieldState(doc, 'cronSecret', ['CRON_SECRET']),
    },
    config: {
      korapayEnabled: Boolean(s.korapayEnabled),
      korapayMode: s.korapayMode || 'live',
      korapayPublicKey: s.korapayPublicKey || '',
      geminiModel,
      cloudinaryCloudName,
      cloudinaryUploadPreset,
      vapidPublicKey,
      vapidSubject,
      mailDomain: MAIL_DOMAIN,
      supportEmail: SUPPORT_EMAIL,
      siteOrigin: PUBLIC_ORIGIN,
      adminOrigin: ADMIN_ORIGIN,
      webmailOrigin: WEBMAIL_ORIGIN,
      firebaseProjectId: firebaseProjectId || '',
      firebaseDatabaseId: process.env.FIRESTORE_DATABASE_ID?.trim() || '(default)',
      firebaseAuthMode,
    },
  };
}
