import crypto from 'crypto';
import { MAIL_DOMAIN, PUBLIC_ORIGIN, SUPPORT_EMAIL } from '../../src/shared/domains.js';

export interface ResendAttachmentInput {
  filename: string;
  content: string; // base64 encoded
  content_type?: string;
}

export interface SendResendEmailOptions {
  from?: string;
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  attachments?: ResendAttachmentInput[];
  tags?: Array<{ name: string; value: string }>;
}

export interface ReceivedEmailPayload {
  id: string;
  from: string;
  to: string[];
  cc?: string[];
  reply_to?: string[];
  subject: string;
  html?: string | null;
  text?: string | null;
  headers?: Record<string, string>;
  message_id?: string;
  created_at?: string;
  attachments?: Array<{
    id: string;
    filename?: string;
    content_type?: string;
    content_disposition?: string;
    content_id?: string;
    size?: number;
  }>;
}

export interface ReceivedAttachmentInfo {
  id: string;
  filename?: string;
  size?: number;
  content_type?: string;
  content_disposition?: string;
  content_id?: string;
  download_url?: string;
  expires_at?: string;
}

function getResendApiKey(): string | null {
  const key = process.env.RESEND_API_KEY?.trim();
  return key || null;
}

export function isResendConfigured(): boolean {
  return Boolean(getResendApiKey());
}

/**
 * Verifies Resend / Svix webhooks using svix-id, svix-timestamp, svix-signature headers.
 */
export function verifySvixWebhookSignature(params: {
  rawBody: string | Buffer;
  svixId?: string;
  svixTimestamp?: string;
  svixSignature?: string;
  secret?: string;
}): boolean {
  const secretRaw = (params.secret || process.env.RESEND_WEBHOOK_SECRET || '').trim();
  if (!secretRaw || !params.svixId || !params.svixTimestamp || !params.svixSignature) {
    return false;
  }

  const tsNum = Number(params.svixTimestamp);
  if (!Number.isFinite(tsNum)) {
    return false;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > 300) {
    return false;
  }

  const keyBase64 = secretRaw.startsWith('whsec_') ? secretRaw.slice(6) : secretRaw;
  let secretBytes: Buffer;
  try {
    secretBytes = Buffer.from(keyBase64, 'base64');
  } catch {
    return false;
  }
  if (secretBytes.length === 0) return false;

  const bodyStr = Buffer.isBuffer(params.rawBody)
    ? params.rawBody.toString('utf8')
    : params.rawBody;

  const signedContent = `${params.svixId}.${params.svixTimestamp}.${bodyStr}`;
  const expectedSig = crypto
    .createHmac('sha256', secretBytes)
    .update(signedContent)
    .digest('base64');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  const candidates = params.svixSignature.trim().split(/\s+/);
  for (const entry of candidates) {
    const commaIdx = entry.indexOf(',');
    if (commaIdx === -1) continue;
    const version = entry.slice(0, commaIdx);
    const sigValue = entry.slice(commaIdx + 1);
    if (version !== 'v1' || !sigValue) continue;
    const actualBuf = Buffer.from(sigValue, 'utf8');
    if (
      actualBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(actualBuf, expectedBuf)
    ) {
      return true;
    }
  }

  return false;
}

export async function sendResendEmail(
  options: SendResendEmailOptions
): Promise<{ id: string }> {
  const apiKey = getResendApiKey();
  if (!apiKey) {
    throw new Error(
      'RESEND_API_KEY is not configured in environment variables.'
    );
  }

  const fromAddress = options.from?.trim() || `Silv Wears <${SUPPORT_EMAIL}>`;

  const body: Record<string, unknown> = {
    from: fromAddress,
    to: options.to,
    subject: options.subject,
    text: options.text,
  };

  if (options.cc && options.cc.length > 0) body.cc = options.cc;
  if (options.replyTo) body.reply_to = options.replyTo;
  if (options.html) body.html = options.html;
  if (options.headers && Object.keys(options.headers).length > 0) {
    body.headers = options.headers;
  }
  if (options.attachments && options.attachments.length > 0) {
    body.attachments = options.attachments;
  }
  if (options.tags && options.tags.length > 0) {
    body.tags = options.tags.map((t) => ({
      name: t.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
      value: t.value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
    }));
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => null)) as {
    id?: string;
    message?: string;
    name?: string;
  } | null;

  if (!res.ok || !data?.id) {
    throw new Error(
      data?.message || `Resend send failed (HTTP ${res.status})`
    );
  }

  return { id: data.id };
}

export async function fetchResendReceivedEmail(
  emailId: string
): Promise<ReceivedEmailPayload | null> {
  const apiKey = getResendApiKey();
  if (!apiKey) return null;

  const res = await fetch(
    `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
    {
      headers: { Authorization: `Bearer ${apiKey}` },
    }
  );
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as ReceivedEmailPayload | null;
  return data;
}

export async function fetchResendReceivedAttachments(
  emailId: string
): Promise<ReceivedAttachmentInfo[]> {
  const apiKey = getResendApiKey();
  if (!apiKey) return [];

  const res = await fetch(
    `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments`,
    {
      headers: { Authorization: `Bearer ${apiKey}` },
    }
  );
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as {
    data?: ReceivedAttachmentInfo[];
  } | null;
  return Array.isArray(data?.data) ? data.data : [];
}

function getUnsubscribeHmacSecret(): string {
  const explicit =
    process.env.UNSUBSCRIBE_SECRET?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (explicit && explicit.length >= 16) return explicit;
  // Deterministic fallback scoped to mail domain (recommend setting ENCRYPTION_KEY / UNSUBSCRIBE_SECRET in prod)
  return `sw-unsub-${MAIL_DOMAIN}-${process.env.FIREBASE_PROJECT_ID || 'local'}`;
}

export function signUnsubscribeToken(email: string): string {
  const cleanEmail = email.trim().toLowerCase();
  const payloadB64 = Buffer.from(cleanEmail, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getUnsubscribeHmacSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyUnsubscribeToken(token: string): string | null {
  const trimmed = String(token || '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getUnsubscribeHmacSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }

  try {
    const email = Buffer.from(payloadB64, 'base64url').toString('utf8').trim().toLowerCase();
    if (!email || !email.includes('@') || email.length > 180) return null;
    return email;
  } catch {
    return null;
  }
}

export function buildUnsubscribeUrl(email: string): string {
  const token = signUnsubscribeToken(email);
  return `${PUBLIC_ORIGIN}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}

export interface OrderReviewTokenPayload {
  orderId: string;
  orderNo: string;
  email: string;
}

export function signOrderReviewToken(payload: OrderReviewTokenPayload): string {
  const clean: OrderReviewTokenPayload = {
    orderId: String(payload.orderId || '').trim(),
    orderNo: String(payload.orderNo || '').trim(),
    email: String(payload.email || '').trim().toLowerCase(),
  };
  const payloadB64 = Buffer.from(JSON.stringify(clean), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getUnsubscribeHmacSecret())
    .update(`rev.${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyOrderReviewToken(
  token: string
): OrderReviewTokenPayload | null {
  const trimmed = String(token || '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getUnsubscribeHmacSecret())
    .update(`rev.${payloadB64}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<OrderReviewTokenPayload>;
    const orderId = String(parsed.orderId || '').trim();
    const orderNo = String(parsed.orderNo || '').trim();
    const email = String(parsed.email || '').trim().toLowerCase();
    if (!orderId || !orderNo || !email || !email.includes('@')) {
      return null;
    }
    return { orderId, orderNo, email };
  } catch {
    return null;
  }
}

export function buildOrderReviewUrl(params: {
  orderId: string;
  orderNo: string;
  email: string;
  stars?: number;
}): string {
  const token = signOrderReviewToken({
    orderId: params.orderId,
    orderNo: params.orderNo,
    email: params.email,
  });
  const starsSuffix =
    params.stars && params.stars >= 1 && params.stars <= 5
      ? `&stars=${Math.round(params.stars)}`
      : '';
  return `${PUBLIC_ORIGIN}/review?token=${encodeURIComponent(token)}${starsSuffix}`;
}
