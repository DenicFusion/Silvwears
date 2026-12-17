import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';

// Ephemeral in-memory fallback ONLY if ENCRYPTION_KEY env var is not configured yet.
// Never hardcoded; regenerated each process boot and surfaced as a warning in Admin Settings.
let ephemeralKey: Buffer | null = null;

function getMasterKey(): { key: Buffer; isEphemeral: boolean } {
  const raw = process.env.ENCRYPTION_KEY?.trim();
  if (raw && raw.length >= 16) {
    // Derive exact 32-byte key using SHA-256 so both 64-char hex and strong passphrases work cleanly
    const key = crypto.createHash('sha256').update(raw, 'utf8').digest();
    return { key, isEphemeral: false };
  }
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (saRaw && saRaw.length >= 64) {
    // Derive a persistent 32-byte vault key from the private Firebase service account secret on Vercel
    const key = crypto
      .createHmac('sha256', 'silv-wears-korapay-vault-v1')
      .update(saRaw, 'utf8')
      .digest();
    return { key, isEphemeral: false };
  }
  if (!ephemeralKey) {
    ephemeralKey = crypto.randomBytes(32);
  }
  return { key: ephemeralKey, isEphemeral: true };
}

export function isUsingEphemeralEncryptionKey(): boolean {
  return getMasterKey().isEphemeral;
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
}

export function encryptSecret(plaintext: string): EncryptedPayload {
  const { key } = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptSecret(payload: EncryptedPayload): string {
  const { key } = getMasterKey();
  const iv = Buffer.from(payload.iv, 'base64');
  const authTag = Buffer.from(payload.authTag, 'base64');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskSecretKey(secretKey: string): string {
  const trimmed = secretKey.trim();
  if (trimmed.length <= 8) return '••••••••';
  const last4 = trimmed.slice(-4);
  const prefixMatch = trimmed.match(/^(sk_(?:live|test)_|pk_(?:live|test)_|whsec_|re_|AIza)/i);
  const prefix = prefixMatch ? prefixMatch[1] : `${trimmed.slice(0, 4)}_`;
  return `${prefix}••••${last4}`;
}

export function verifyKorapayWebhookSignature(
  payloadData: unknown,
  receivedSignature: string | undefined,
  secretKey: string
): boolean {
  if (!receivedSignature || !payloadData || !secretKey) {
    return false;
  }
  const computedHex = crypto
    .createHmac('sha256', secretKey)
    .update(JSON.stringify(payloadData))
    .digest('hex');

  const expectedBuf = Buffer.from(computedHex, 'utf8');
  const actualBuf = Buffer.from(receivedSignature.trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
