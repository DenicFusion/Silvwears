import crypto from 'crypto';
import type * as WebPushNS from 'web-push';
import { SUPPORT_EMAIL, WEBMAIL_ORIGIN } from '../../src/shared/domains.js';
import type { PushSubscriptionRecord } from '../../src/shared/mailTypes.js';
import { adminDb } from '../firebaseAdmin.js';

type WebPushModule = typeof WebPushNS;

let webPushLoader: (() => Promise<WebPushModule>) | null = null;
let cachedWebPush: WebPushModule | null = null;
let vapidConfigured = false;

export function registerWebPushLoader(loader: () => Promise<WebPushModule>): void {
  webPushLoader = loader;
}

async function getWebPush(): Promise<WebPushModule> {
  if (cachedWebPush) return cachedWebPush;
  // Fallback uses runtime Function wrapper so esbuild --format=cjs never converts import() into require()
  const rawMod = webPushLoader
    ? await webPushLoader()
    : await (new Function('return import("web-push")')() as Promise<WebPushModule>);
  const maybeDefault = (rawMod as unknown as { default?: WebPushModule }).default;
  const resolved =
    maybeDefault &&
    typeof (maybeDefault as unknown as { setVapidDetails?: unknown }).setVapidDetails ===
      'function'
      ? maybeDefault
      : rawMod;
  cachedWebPush = resolved;
  return resolved;
}

export function getVapidConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} | null {
  const publicKey =
    process.env.VAPID_PUBLIC_KEY?.trim() ||
    process.env.VITE_VAPID_PUBLIC_KEY?.trim() ||
    '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const subject =
    process.env.VAPID_SUBJECT?.trim() || `mailto:${SUPPORT_EMAIL}`;

  if (!publicKey || !privateKey) {
    return null;
  }

  return { publicKey, privateKey, subject };
}

export function getPublicVapidKey(): string | null {
  const key =
    process.env.VAPID_PUBLIC_KEY?.trim() ||
    process.env.VITE_VAPID_PUBLIC_KEY?.trim() ||
    '';
  return key || null;
}

export async function savePushSubscription(params: {
  email: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
  host?: string;
}): Promise<PushSubscriptionRecord> {
  const now = Date.now();
  const id = crypto
    .createHash('sha256')
    .update(params.endpoint)
    .digest('hex')
    .slice(0, 32);

  const record: PushSubscriptionRecord = {
    id,
    email: params.email.trim().toLowerCase(),
    endpoint: params.endpoint,
    keys: params.keys,
    ...(params.userAgent ? { userAgent: params.userAgent.slice(0, 200) } : {}),
    ...(params.host ? { host: params.host.slice(0, 120) } : {}),
    createdAt: now,
    updatedAt: now,
  };

  await adminDb.collection('push_subscriptions').doc(id).set(record, { merge: true });
  return record;
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  const id = crypto
    .createHash('sha256')
    .update(endpoint)
    .digest('hex')
    .slice(0, 32);
  await adminDb.collection('push_subscriptions').doc(id).delete().catch(() => {});
}

export async function sendPushNotificationToEmails(
  targetEmails: string[],
  payload: {
    title: string;
    body: string;
    url?: string;
    threadId?: string;
    tag?: string;
  }
): Promise<{ sent: number; failed: number }> {
  const cfg = getVapidConfig();
  if (!cfg || targetEmails.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const normalizedTargets = new Set(
    targetEmails.map((e) => e.trim().toLowerCase()).filter(Boolean)
  );
  if (normalizedTargets.size === 0) {
    return { sent: 0, failed: 0 };
  }

  const snap = await adminDb.collection('push_subscriptions').get();
  const matching = snap.docs
    .map((d) => d.data() as PushSubscriptionRecord)
    .filter((sub) => normalizedTargets.has(sub.email?.toLowerCase()));

  if (matching.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const webpush = await getWebPush();
  if (!vapidConfigured) {
    webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
    vapidConfigured = true;
  }

  const messageJson = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url:
      payload.url ||
      (payload.threadId
        ? `${WEBMAIL_ORIGIN}/?thread=${encodeURIComponent(payload.threadId)}`
        : WEBMAIL_ORIGIN),
    tag: payload.tag || (payload.threadId ? `mail-${payload.threadId}` : 'silv-mail'),
    icon: '/pwa/mail-192.png',
    badge: '/pwa/mail-192.png',
  });

  let sent = 0;
  let failed = 0;

  await Promise.all(
    matching.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          messageJson
        );
        sent++;
      } catch (err) {
        failed++;
        const statusCode = (err as { statusCode?: number })?.statusCode;
        // Clean up permanently expired / unsubscribed push endpoints (404 / 410)
        if (statusCode === 404 || statusCode === 410) {
          await adminDb
            .collection('push_subscriptions')
            .doc(sub.id)
            .delete()
            .catch(() => {});
        }
      }
    })
  );

  return { sent, failed };
}
