import crypto from 'crypto';
import { MAIL_DOMAIN, PUBLIC_ORIGIN, SUPPORT_EMAIL } from '../../src/shared/domains.js';
import { getResolvedSecret } from '../secretsVault.js';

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

async function getResendApiKeyAsync(): Promise<string | null> {
  return getResolvedSecret('resendApiKey', ['RESEND_API_KEY']);
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export async function isResendConfiguredAsync(): Promise<boolean> {
  return Boolean(await getResendApiKeyAsync());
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

export async function verifySvixWebhookSignatureAsync(params: {
  rawBody: string | Buffer;
  svixId?: string;
  svixTimestamp?: string;
  svixSignature?: string;
  secret?: string;
}): Promise<boolean> {
  const resolved =
    (params.secret || '').trim() ||
    (await getResolvedSecret('resendWebhookSecret', ['RESEND_WEBHOOK_SECRET'])) ||
    '';
  return verifySvixWebhookSignature({
    ...params,
    secret: resolved,
  });
}

export async function testResendConnection(
  overrideApiKey?: string
): Promise<{ ok: boolean; message: string; details?: string }> {
  const apiKey = (overrideApiKey || '').trim() || (await getResendApiKeyAsync());
  if (!apiKey) {
    return {
      ok: false,
      message: 'No Resend API key saved yet. Enter your re_... key first.',
    };
  }

  try {
    const res = await fetch('https://api.resend.com/domains', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });

    const json = (await res.json().catch(() => null)) as {
      data?: Array<{ name?: string; status?: string; region?: string }>;
      message?: string;
    } | null;

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message:
          json?.message ||
          `Resend rejected this API key (HTTP ${res.status}). Check your key in Resend → API Keys.`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        message: json?.message || `Resend returned HTTP ${res.status}.`,
      };
    }

    const domains = Array.isArray(json?.data) ? json.data : [];
    const mailDomainEntry = domains.find(
      (d) => (d.name || '').toLowerCase() === MAIL_DOMAIN.toLowerCase()
    );
    if (mailDomainEntry) {
      const status = String(mailDomainEntry.status || 'unknown');
      return {
        ok: true,
        message: `Resend API connected (${MAIL_DOMAIN}: ${status}).`,
        details: `${domains.length} domain(s) found on account.`,
      };
    }

    return {
      ok: true,
      message: 'Resend API key verified.',
      details:
        domains.length > 0
          ? `Domains found: ${domains.map((d) => d.name).filter(Boolean).join(', ')} (add ${MAIL_DOMAIN} in Resend → Domains if not added yet).`
          : `No domains added yet — add ${MAIL_DOMAIN} in Resend → Domains.`,
    };
  } catch {
    return {
      ok: false,
      message: 'Could not reach Resend API. Check network connectivity.',
    };
  }
}

export async function testResendWebhookConfig(
  overrideSecret?: string
): Promise<{ ok: boolean; message: string; details?: string }> {
  const secretRaw =
    (overrideSecret || '').trim() ||
    (await getResolvedSecret('resendWebhookSecret', ['RESEND_WEBHOOK_SECRET'])) ||
    '';
  if (!secretRaw) {
    return {
      ok: false,
      message: 'No Resend Webhook Signing Secret saved yet (whsec_...).',
    };
  }

  const keyBase64 = secretRaw.startsWith('whsec_') ? secretRaw.slice(6) : secretRaw;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(keyBase64, 'base64');
  } catch {
    return {
      ok: false,
      message: 'Invalid signing secret format (expected whsec_ followed by base64).',
    };
  }

  if (bytes.length < 16) {
    return {
      ok: false,
      message:
        'Signing secret looks too short. Copy the full whsec_... secret from your Resend Webhook settings.',
    };
  }

  // Self-verify a synthetic SVIX payload to confirm crypto verification works cleanly
  const ts = String(Math.floor(Date.now() / 1000));
  const id = 'msg_test_verify';
  const body = JSON.stringify({ type: 'email.sent', data: { email_id: 'test' } });
  const sig = crypto
    .createHmac('sha256', bytes)
    .update(`${id}.${ts}.${body}`)
    .digest('base64');

  const ok = verifySvixWebhookSignature({
    rawBody: body,
    svixId: id,
    svixTimestamp: ts,
    svixSignature: `v1,${sig}`,
    secret: secretRaw,
  });

  return ok
    ? {
        ok: true,
        message: 'Resend webhook signing secret verified (HMAC-SHA256 SVIX ready).',
        details: `Decoded ${bytes.length}-byte secret key cleanly.`,
      }
    : {
        ok: false,
        message: 'Could not verify webhook signature with this secret.',
      };
}

export async function sendResendEmail(
  options: SendResendEmailOptions
): Promise<{ id: string }> {
  const apiKey = await getResendApiKeyAsync();
  if (!apiKey) {
    throw new Error(
      'Resend API key is not configured yet. Add it in Admin → API Keys.'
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
  const apiKey = await getResendApiKeyAsync();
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
  const apiKey = await getResendApiKeyAsync();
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

function getUnsubscribeHmacSecretSync(): string {
  const explicit =
    process.env.UNSUBSCRIBE_SECRET?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (explicit && explicit.length >= 16) return explicit;
  return `sw-unsub-${MAIL_DOMAIN}-${process.env.FIREBASE_PROJECT_ID || 'local'}`;
}

async function getUnsubscribeHmacSecretAsync(): Promise<string> {
  const vaultUnsub = await getResolvedSecret('unsubscribeSecret', ['UNSUBSCRIBE_SECRET']);
  if (vaultUnsub && vaultUnsub.length >= 16) return vaultUnsub;

  const envEnc = process.env.ENCRYPTION_KEY?.trim();
  if (envEnc && envEnc.length >= 16) return envEnc;

  const vaultWebhook = await getResolvedSecret('resendWebhookSecret', [
    'RESEND_WEBHOOK_SECRET',
  ]);
  if (vaultWebhook && vaultWebhook.length >= 16) return vaultWebhook;

  return getUnsubscribeHmacSecretSync();
}

export function signUnsubscribeToken(email: string, secretOverride?: string): string {
  const cleanEmail = email.trim().toLowerCase();
  const payloadB64 = Buffer.from(cleanEmail, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secretOverride || getUnsubscribeHmacSecretSync())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyUnsubscribeToken(
  token: string,
  secretOverride?: string
): string | null {
  const trimmed = String(token || '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  const expected = crypto
    .createHmac('sha256', secretOverride || getUnsubscribeHmacSecretSync())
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

export async function verifyUnsubscribeTokenAsync(token: string): Promise<string | null> {
  const secret = await getUnsubscribeHmacSecretAsync();
  const primary = verifyUnsubscribeToken(token, secret);
  if (primary) return primary;
  return verifyUnsubscribeToken(token);
}

export function buildUnsubscribeUrl(email: string, secretOverride?: string): string {
  const token = signUnsubscribeToken(email, secretOverride);
  return `${PUBLIC_ORIGIN}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}

export async function buildUnsubscribeUrlAsync(email: string): Promise<string> {
  const secret = await getUnsubscribeHmacSecretAsync();
  return buildUnsubscribeUrl(email, secret);
}

export interface OrderReviewTokenPayload {
  orderId: string;
  orderNo: string;
  email: string;
}

export function signOrderReviewToken(
  payload: OrderReviewTokenPayload,
  secretOverride?: string
): string {
  const clean: OrderReviewTokenPayload = {
    orderId: String(payload.orderId || '').trim(),
    orderNo: String(payload.orderNo || '').trim(),
    email: String(payload.email || '').trim().toLowerCase(),
  };
  const payloadB64 = Buffer.from(JSON.stringify(clean), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secretOverride || getUnsubscribeHmacSecretSync())
    .update(`rev.${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyOrderReviewToken(
  token: string,
  secretOverride?: string
): OrderReviewTokenPayload | null {
  const trimmed = String(token || '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0) return null;
  const payloadB64 = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  const expected = crypto
    .createHmac('sha256', secretOverride || getUnsubscribeHmacSecretSync())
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

export async function verifyOrderReviewTokenAsync(
  token: string
): Promise<OrderReviewTokenPayload | null> {
  const secret = await getUnsubscribeHmacSecretAsync();
  const primary = verifyOrderReviewToken(token, secret);
  if (primary) return primary;
  return verifyOrderReviewToken(token);
}

export function buildOrderReviewUrl(
  params: {
    orderId: string;
    orderNo: string;
    email: string;
    stars?: number;
  },
  secretOverride?: string
): string {
  const token = signOrderReviewToken(
    {
      orderId: params.orderId,
      orderNo: params.orderNo,
      email: params.email,
    },
    secretOverride
  );
  const starsSuffix =
    params.stars && params.stars >= 1 && params.stars <= 5
      ? `&stars=${Math.round(params.stars)}`
      : '';
  return `${PUBLIC_ORIGIN}/review?token=${encodeURIComponent(token)}${starsSuffix}`;
}

export async function buildOrderReviewUrlAsync(params: {
  orderId: string;
  orderNo: string;
  email: string;
  stars?: number;
}): Promise<string> {
  const secret = await getUnsubscribeHmacSecretAsync();
  return buildOrderReviewUrl(params, secret);
}
