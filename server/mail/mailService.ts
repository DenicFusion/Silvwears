import crypto from 'crypto';
import {
  buildMailAddress,
  PUBLIC_ORIGIN,
  SUPPORT_EMAIL,
  WEBMAIL_ORIGIN,
} from '../../src/shared/domains.js';
import {
  decodeHtmlEntities,
  normalizeThreadSubject,
} from '../../src/shared/emailText.js';
import type {
  BroadcastAudienceType,
  MailSentRecord,
  MailSubscriber,
  MailTeamMember,
  MailThread,
} from '../../src/shared/mailTypes.js';
import { formatMoney, type Order } from '../../src/shared/types.js';
import { adminDb } from '../firebaseAdmin.js';
import { getAdminAllowlist } from '../middleware.js';
import { getPublicSettings } from '../storeService.js';
import { sendPushNotificationToEmails } from './pushService.js';
import {
  buildOrderReviewUrlAsync,
  buildUnsubscribeUrlAsync,
  isResendConfiguredAsync,
  sendResendEmail,
} from './resendClient.js';

export const STALE_THREAD_HOURS = 48;
export const STALE_THREAD_MS = STALE_THREAD_HOURS * 60 * 60 * 1000;

export function parseEmailHeaderAddress(raw: string): {
  email: string;
  name: string;
} {
  const clean = decodeHtmlEntities(String(raw || '')).trim();
  const angleMatch = clean.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (angleMatch) {
    const name = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    const email = angleMatch[2].trim().toLowerCase();
    return { email, name: name || email.split('@')[0] || email };
  }
  const simpleMatch = clean.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const email = (simpleMatch?.[1] || clean).trim().toLowerCase();
  return { email, name: email.split('@')[0] || email };
}

export function normalizeMessageIdHeader(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/^<+|>+$/g, '')
    .slice(0, 240);
}

export function parseReferencesHeader(raw?: string | string[] | null): string[] {
  if (!raw) return [];
  const text = Array.isArray(raw) ? raw.join(' ') : String(raw);
  const ids: string[] = [];
  for (const part of text.split(/\s+/)) {
    const norm = normalizeMessageIdHeader(part);
    if (norm && norm.includes('@') && !ids.includes(norm)) {
      ids.push(norm);
    }
  }
  return ids.slice(-20);
}

export function computeIsThreadStale(
  thread: Pick<MailThread, 'status' | 'lastDirection' | 'lastMessageAt'>,
  now: number = Date.now()
): boolean {
  if (thread.status !== 'open') return false;
  if (thread.lastDirection !== 'inbound') return false;
  return now - (thread.lastMessageAt || 0) >= STALE_THREAD_MS;
}

export async function getAllNotifyTargets(): Promise<string[]> {
  const targets = new Set<string>(getAdminAllowlist());
  try {
    const snap = await adminDb
      .collection('mail_team_members')
      .where('active', '==', true)
      .get();
    for (const d of snap.docs) {
      const m = d.data() as MailTeamMember;
      if (m.email) targets.add(m.email.toLowerCase());
    }
  } catch {
    // non-fatal
  }
  return Array.from(targets);
}

export async function notifyInboundMailTargets(params: {
  threadId: string;
  assignedToEmail?: string | null;
  fromDisplay: string;
  subject: string;
  snippet: string;
}): Promise<void> {
  const targets = params.assignedToEmail
    ? Array.from(new Set([...getAdminAllowlist(), params.assignedToEmail.toLowerCase()]))
    : await getAllNotifyTargets();

  await sendPushNotificationToEmails(targets, {
    title: `New message from ${params.fromDisplay}`,
    body: `${params.subject} — ${params.snippet}`.slice(0, 140),
    threadId: params.threadId,
    url: `${WEBMAIL_ORIGIN}/?thread=${encodeURIComponent(params.threadId)}`,
    tag: `inbound-${params.threadId}`,
  }).catch(() => {});
}

export async function findOrCreateInboundThread(params: {
  customerEmail: string;
  customerName: string;
  subject: string;
  snippet: string;
  inReplyTo?: string;
  references?: string[];
  rfcMessageId?: string;
  createdAt: number;
}): Promise<{ threadId: string; existingThread: MailThread | null }> {
  const candidateRefs = Array.from(
    new Set(
      [
        ...(params.inReplyTo ? [normalizeMessageIdHeader(params.inReplyTo)] : []),
        ...(params.references || []).map(normalizeMessageIdHeader),
      ].filter(Boolean)
    )
  ).slice(0, 10);

  if (candidateRefs.length > 0) {
    // 1. Match via thread rfcReferences array-contains-any
    const byThreadRef = await adminDb
      .collection('mail_threads')
      .where('rfcReferences', 'array-contains-any', candidateRefs)
      .limit(1)
      .get();
    if (!byThreadRef.empty) {
      const doc = byThreadRef.docs[0];
      return {
        threadId: doc.id,
        existingThread: { ...(doc.data() as MailThread), id: doc.id },
      };
    }

    // 2. Fallback: look up mail_messages by rfcMessageId
    const byMsgRef = await adminDb
      .collection('mail_messages')
      .where('rfcMessageId', 'in', candidateRefs)
      .limit(1)
      .get();
    if (!byMsgRef.empty) {
      const msgThreadId = (byMsgRef.docs[0].data() as { threadId?: string }).threadId;
      if (msgThreadId) {
        const tSnap = await adminDb.collection('mail_threads').doc(msgThreadId).get();
        if (tSnap.exists) {
          return {
            threadId: tSnap.id,
            existingThread: { ...(tSnap.data() as MailThread), id: tSnap.id },
          };
        }
      }
    }
  }

  // 3. Fallback match by customerEmail + normalized subject
  const cleanSubjectNorm = normalizeThreadSubject(params.subject).toLowerCase();
  const byEmail = await adminDb
    .collection('mail_threads')
    .where('customerEmail', '==', params.customerEmail.toLowerCase())
    .limit(25)
    .get();

  const matchingDoc = byEmail.docs
    .map((d) => ({ ...(d.data() as MailThread), id: d.id }))
    .sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0))
    .find(
      (t) => normalizeThreadSubject(t.subject).toLowerCase() === cleanSubjectNorm
    );

  if (matchingDoc) {
    return { threadId: matchingDoc.id, existingThread: matchingDoc };
  }

  const newId = `thr-${crypto.randomBytes(6).toString('hex')}`;
  return { threadId: newId, existingThread: null };
}

export function escapeHtmlForEmail(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildBrandEmailLogoLockup(storeName: string): string {
  const escapedBrand = escapeHtmlForEmail(storeName || 'Silv Wears');
  const logoSrc = escapeHtmlForEmail(`${PUBLIC_ORIGIN}/favicon-192x192.png`);
  const storeHref = escapeHtmlForEmail(PUBLIC_ORIGIN);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
    <tr>
      <td width="42" style="width:42px;padding-right:10px;vertical-align:middle;">
        <a href="${storeHref}" style="display:block;text-decoration:none;">
          <img src="${logoSrc}" alt="${escapedBrand}" width="32" height="32" style="display:block;width:32px;height:32px;max-width:32px;border-radius:8px;border:0;outline:none;text-decoration:none;" />
        </a>
      </td>
      <td style="vertical-align:middle;">
        <a href="${storeHref}" style="color:#FFFFFF;text-decoration:none;font-size:18px;font-weight:800;letter-spacing:-0.02em;white-space:nowrap;">
          ${escapedBrand}
        </a>
      </td>
    </tr>
  </table>`;
}

export function buildBrandedEmailHtml(params: {
  storeName: string;
  heading?: string;
  bodyText: string;
  ctaLabel?: string;
  ctaUrl?: string;
  unsubscribeUrl?: string;
}): string {
  const escapedBrand = escapeHtmlForEmail(params.storeName || 'Silv Wears');
  const brandLockup = buildBrandEmailLogoLockup(params.storeName || 'Silv Wears');
  const escapedHeading = params.heading ? escapeHtmlForEmail(params.heading) : '';
  const paragraphs = params.bodyText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 14px;color:#E6EAF2;font-size:15px;line-height:1.6;">${escapeHtmlForEmail(p).replace(/\n/g, '<br />')}</p>`
    )
    .join('');

  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin:22px 0 8px;">
           <a href="${escapeHtmlForEmail(params.ctaUrl)}" style="display:inline-block;background:#8D9BFF;color:#111522;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
             ${escapeHtmlForEmail(params.ctaLabel)}
           </a>
         </div>`
      : '';

  const unsubBlock = params.unsubscribeUrl
    ? `<p style="margin:12px 0 0;font-size:12px;color:#8E96AB;">
         Don&rsquo;t want store updates? <a href="${escapeHtmlForEmail(params.unsubscribeUrl)}" style="color:#8D9BFF;text-decoration:underline;">Unsubscribe in one click</a>.
       </p>`
    : '';

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#0D101B;color:#EEF0F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:580px;margin:0 auto;background:#161B2B;border:1px solid #2A3248;border-radius:18px;overflow:hidden;">
      <div style="padding:18px 24px;border-bottom:1px solid #2A3248;">
        ${brandLockup}
      </div>
      <div style="padding:24px;">
        ${escapedHeading ? `<h1 style="margin:0 0 14px;font-size:20px;line-height:1.25;color:#FFFFFF;">${escapedHeading}</h1>` : ''}
        ${paragraphs}
        ${ctaBlock}
      </div>
      <div style="padding:16px 24px;background:#111522;border-top:1px solid #2A3248;font-size:12px;color:#8E96AB;">
        <p style="margin:0;">
          Sent by ${escapedBrand} &middot; Need help? <a href="mailto:${escapeHtmlForEmail(SUPPORT_EMAIL)}" style="color:#8D9BFF;text-decoration:none;">${escapeHtmlForEmail(SUPPORT_EMAIL)}</a> &middot; <a href="${escapeHtmlForEmail(PUBLIC_ORIGIN)}" style="color:#8D9BFF;text-decoration:none;">Visit store</a>
        </p>
        ${unsubBlock}
      </div>
    </div>
  </body>
</html>`;
}

function formatDeliveryAddressForEmail(order: Order): string {
  const addr = order.deliveryAddress;
  if (addr) {
    const parts = [
      addr.street,
      addr.city,
      addr.lga ? `${addr.lga} LGA` : '',
      addr.state ? `${addr.state} State` : '',
    ].filter(Boolean);
    const base = parts.join(', ');
    return addr.landmark ? `${base} (Landmark: ${addr.landmark})` : base;
  }
  return order.note?.trim() || '';
}

export function buildOrderConfirmationEmailHtml(
  order: Order,
  storeName: string
): string {
  const brand = escapeHtmlForEmail(storeName || 'Silv Wears');
  const firstName = escapeHtmlForEmail(
    order.customerName?.trim().split(/\s+/)[0] || 'there'
  );
  const orderNo = escapeHtmlForEmail(order.orderNo);
  const orderDate = escapeHtmlForEmail(
    new Date(order.createdAt || Date.now()).toLocaleDateString('en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  );
  const paymentLabel = escapeHtmlForEmail(
    order.paymentMethod || 'Confirmed Payment'
  );
  const subtotal = order.subtotalCents ?? order.totalCents;
  const discount = order.discountCents || 0;
  const deliveryLine = formatDeliveryAddressForEmail(order);

  const itemRowsHtml = order.items
    .map((item) => {
      const opts = [
        item.size ? `Size ${item.size}` : '',
        item.color ? item.color : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const lineTotal = formatMoney(item.priceCents * item.qty, order.currency);
      return `<tr>
        <td style="padding:12px 0;border-bottom:1px solid #242B40;vertical-align:top;">
          <div style="font-size:14px;font-weight:600;color:#EEF0F5;">${escapeHtmlForEmail(item.name)}</div>
          ${opts ? `<div style="margin-top:2px;font-size:12px;color:#9AA3B8;">${escapeHtmlForEmail(opts)}</div>` : ''}
        </td>
        <td style="padding:12px 8px;border-bottom:1px solid #242B40;text-align:center;font-size:13px;color:#C7CEE0;vertical-align:top;white-space:nowrap;">
          &times;${item.qty}
        </td>
        <td style="padding:12px 0;border-bottom:1px solid #242B40;text-align:right;font-size:14px;font-weight:600;color:#EEF0F5;vertical-align:top;white-space:nowrap;font-variant-numeric:tabular-nums;">
          ${escapeHtmlForEmail(lineTotal)}
        </td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#0D101B;color:#EEF0F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:600px;margin:0 auto;background:#161B2B;border:1px solid #2A3248;border-radius:18px;overflow:hidden;">
      <table role="presentation" style="width:100%;border-collapse:collapse;border-bottom:1px solid #2A3248;">
        <tr>
          <td style="padding:18px 24px;">
            ${buildBrandEmailLogoLockup(storeName || 'Silv Wears')}
          </td>
          <td style="padding:20px 24px;text-align:right;">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(46,158,107,0.16);border:1px solid rgba(46,158,107,0.45);color:#4ADE80;font-size:11px;font-weight:700;letter-spacing:0.05em;">
              PAYMENT CONFIRMED
            </span>
          </td>
        </tr>
      </table>

      <div style="padding:24px;">
        <h1 style="margin:0 0 8px;font-size:22px;line-height:1.25;color:#FFFFFF;">
          Thank you, ${firstName}.
        </h1>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#B4BCD0;">
          Your payment has been received and order <strong style="color:#FFFFFF;">${orderNo}</strong> is confirmed. We&rsquo;re preparing your pieces now.
        </p>

        <table role="presentation" style="width:100%;border-collapse:collapse;background:#111522;border:1px solid #242B40;border-radius:12px;margin-bottom:20px;">
          <tr>
            <td style="padding:12px 16px;font-size:12px;color:#8E96AB;">
              Order Number<br />
              <strong style="font-size:14px;color:#FFFFFF;font-variant-numeric:tabular-nums;">${orderNo}</strong>
            </td>
            <td style="padding:12px 16px;font-size:12px;color:#8E96AB;">
              Date<br />
              <strong style="font-size:13px;color:#EEF0F5;">${orderDate}</strong>
            </td>
            <td style="padding:12px 16px;font-size:12px;color:#8E96AB;text-align:right;">
              Method<br />
              <strong style="font-size:13px;color:#EEF0F5;">${paymentLabel}</strong>
            </td>
          </tr>
        </table>

        <table role="presentation" style="width:100%;border-collapse:collapse;">
          <thead>
            <tr>
              <th align="left" style="padding:0 0 8px;border-bottom:1px solid #2A3248;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8E96AB;">Item</th>
              <th align="center" style="padding:0 8px 8px;border-bottom:1px solid #2A3248;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8E96AB;">Qty</th>
              <th align="right" style="padding:0 0 8px;border-bottom:1px solid #2A3248;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8E96AB;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>

        <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:12px;">
          ${
            discount > 0
              ? `<tr>
                   <td style="padding:4px 0;font-size:13px;color:#9AA3B8;">Subtotal</td>
                   <td style="padding:4px 0;text-align:right;font-size:13px;color:#C7CEE0;font-variant-numeric:tabular-nums;">${escapeHtmlForEmail(formatMoney(subtotal, order.currency))}</td>
                 </tr>
                 <tr>
                   <td style="padding:4px 0;font-size:13px;color:#4ADE80;">Discount${order.promotionTitle ? ` (${escapeHtmlForEmail(order.promotionTitle)})` : ''}</td>
                   <td style="padding:4px 0;text-align:right;font-size:13px;color:#4ADE80;font-variant-numeric:tabular-nums;">&minus;${escapeHtmlForEmail(formatMoney(discount, order.currency))}</td>
                 </tr>`
              : ''
          }
          <tr>
            <td style="padding:10px 0 0;font-size:15px;font-weight:700;color:#FFFFFF;">Total Paid</td>
            <td style="padding:10px 0 0;text-align:right;font-size:18px;font-weight:800;color:#8D9BFF;font-variant-numeric:tabular-nums;">
              ${escapeHtmlForEmail(formatMoney(order.totalCents, order.currency))}
            </td>
          </tr>
        </table>

        ${
          deliveryLine
            ? `<div style="margin-top:20px;padding:12px 16px;background:#111522;border:1px solid #242B40;border-radius:12px;">
                 <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8E96AB;margin-bottom:4px;">Delivery Details</div>
                 <div style="font-size:13px;line-height:1.5;color:#E6EAF2;">${escapeHtmlForEmail(deliveryLine)}</div>
               </div>`
            : ''
        }

        <div style="margin:24px 0 4px;">
          <a href="${escapeHtmlForEmail(PUBLIC_ORIGIN)}" style="display:inline-block;background:#8D9BFF;color:#111522;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
            Return to ${brand}
          </a>
        </div>
      </div>

      <div style="padding:16px 24px;background:#111522;border-top:1px solid #2A3248;font-size:12px;color:#8E96AB;line-height:1.5;">
        Questions about sizing or delivery? Simply reply to this email or write <a href="mailto:${escapeHtmlForEmail(SUPPORT_EMAIL)}" style="color:#8D9BFF;text-decoration:none;">${escapeHtmlForEmail(SUPPORT_EMAIL)}</a>.
      </div>
    </div>
  </body>
</html>`;
}

export async function buildOrderReviewFollowUpHtmlAsync(
  order: Order,
  storeName: string
): Promise<string> {
  const brand = escapeHtmlForEmail(storeName || 'Silv Wears');
  const firstName = escapeHtmlForEmail(
    order.customerName?.trim().split(/\s+/)[0] || 'there'
  );
  const orderNo = escapeHtmlForEmail(order.orderNo);
  const email = (order.customerEmail || '').trim().toLowerCase();

  const starUrls = await Promise.all(
    [1, 2, 3, 4, 5].map(async (stars) => ({
      stars,
      url: await buildOrderReviewUrlAsync({
        orderId: order.id,
        orderNo: order.orderNo,
        email,
        stars,
      }),
    }))
  );

  const starButtons = starUrls
    .map(({ stars, url }) => {
      return `<td style="padding:0 4px;">
        <a href="${escapeHtmlForEmail(url)}" style="display:inline-block;min-width:44px;padding:10px 8px;border-radius:10px;background:#111522;border:1px solid #353E5C;color:#FBBF24;text-decoration:none;font-size:14px;font-weight:700;text-align:center;">
          ${stars} &#9733;
        </a>
      </td>`;
    })
    .join('');

  const mainReviewUrl = await buildOrderReviewUrlAsync({
    orderId: order.id,
    orderNo: order.orderNo,
    email,
  });

  const itemList = order.items
    .map((item) => {
      const opts = [item.size, item.color].filter(Boolean).join(', ');
      return `<li style="margin:0 0 6px;color:#D6DCEB;font-size:13px;">${item.qty} &times; ${escapeHtmlForEmail(item.name)}${opts ? ` (${escapeHtmlForEmail(opts)})` : ''}</li>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#0D101B;color:#EEF0F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:580px;margin:0 auto;background:#161B2B;border:1px solid #2A3248;border-radius:18px;overflow:hidden;">
      <div style="padding:18px 24px;border-bottom:1px solid #2A3248;">
        ${buildBrandEmailLogoLockup(storeName || 'Silv Wears')}
      </div>

      <div style="padding:24px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8D9BFF;margin-bottom:8px;">
          Order ${orderNo} Delivered
        </div>
        <h1 style="margin:0 0 10px;font-size:21px;line-height:1.25;color:#FFFFFF;">
          How did we do, ${firstName}?
        </h1>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#C7CEE0;">
          We hope you&rsquo;re loving your new pieces from ${brand}. Tap a star below to rate your order in seconds:
        </p>

        <table role="presentation" style="margin:0 auto 20px;border-collapse:collapse;">
          <tr>${starButtons}</tr>
        </table>

        <div style="margin:0 0 20px;padding:14px 16px;background:#111522;border:1px solid #242B40;border-radius:12px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#8E96AB;margin-bottom:8px;">
            Items in your order
          </div>
          <ul style="margin:0;padding-left:18px;">
            ${itemList}
          </ul>
        </div>

        <div style="margin:18px 0 6px;">
          <a href="${escapeHtmlForEmail(mainReviewUrl)}" style="display:inline-block;background:#8D9BFF;color:#111522;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
            Rate &amp; Review Order
          </a>
        </div>
      </div>

      <div style="padding:16px 24px;background:#111522;border-top:1px solid #2A3248;font-size:12px;color:#8E96AB;line-height:1.5;">
        Something not quite right? Reply directly to this email or contact <a href="mailto:${escapeHtmlForEmail(SUPPORT_EMAIL)}" style="color:#8D9BFF;text-decoration:none;">${escapeHtmlForEmail(SUPPORT_EMAIL)}</a> and we&rsquo;ll take care of you.
      </div>
    </div>
  </body>
</html>`;
}

export async function recordSentEmail(
  entry: Omit<MailSentRecord, 'id'>
): Promise<MailSentRecord> {
  const docRef = adminDb.collection('mail_sent').doc();
  const full: MailSentRecord = {
    id: docRef.id,
    ...entry,
  };
  await docRef.set(full);
  return full;
}

export interface ResolvedRecipient {
  email: string;
  firstName: string;
}

export async function resolveBroadcastRecipients(params: {
  audienceType: BroadcastAudienceType;
  customEmails?: string[];
}): Promise<{
  recipients: ResolvedRecipient[];
  excludedUnsubscribed: number;
}> {
  const [ordersSnap, unsubSnap, subscribersSnap] = await Promise.all([
    adminDb.collection('orders').orderBy('createdAt', 'desc').limit(3000).get(),
    adminDb.collection('mail_unsubscribes').get(),
    adminDb
      .collection('mail_subscribers')
      .where('active', '==', true)
      .get()
      .catch(() => ({ docs: [] })),
  ]);

  const unsubscribed = new Set<string>(
    unsubSnap.docs
      .map((d) => String((d.data() as { email?: string }).email || d.id).trim().toLowerCase())
      .filter(Boolean)
  );

  const nameByEmail = new Map<string, string>();
  const activeOrderEmails = new Set<string>();
  const allCustomerEmails = new Set<string>();

  for (const doc of ordersSnap.docs) {
    const order = doc.data() as Order;
    const email = (order.customerEmail || '').trim().toLowerCase();
    if (!email || !email.includes('@')) continue;

    if (!nameByEmail.has(email) && order.customerName) {
      const first = order.customerName.trim().split(/\s+/)[0] || '';
      if (first) nameByEmail.set(email, first);
    }

    if (order.status !== 'Cancelled') {
      allCustomerEmails.add(email);
    }
    if (order.status === 'New' || order.status === 'Paid' || order.status === 'Packed') {
      activeOrderEmails.add(email);
    }
  }

  for (const doc of subscribersSnap.docs) {
    const sub = doc.data() as MailSubscriber;
    const email = (sub.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) continue;
    allCustomerEmails.add(email);
    if (!nameByEmail.has(email) && sub.name) {
      const first = sub.name.trim().split(/\s+/)[0] || '';
      if (first) nameByEmail.set(email, first);
    }
  }

  let rawEmails: string[] = [];
  if (params.audienceType === 'all') {
    rawEmails = Array.from(allCustomerEmails);
  } else if (params.audienceType === 'active_orders') {
    rawEmails = Array.from(activeOrderEmails);
  } else {
    const unique = new Set<string>();
    for (const raw of params.customEmails || []) {
      const clean = String(raw || '').trim().toLowerCase();
      if (clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
        unique.add(clean);
      }
    }
    rawEmails = Array.from(unique);
  }

  let excludedUnsubscribed = 0;
  const recipients: ResolvedRecipient[] = [];

  for (const email of rawEmails) {
    if (unsubscribed.has(email)) {
      excludedUnsubscribed++;
      continue;
    }
    recipients.push({
      email,
      firstName: nameByEmail.get(email) || 'there',
    });
  }

  return { recipients, excludedUnsubscribed };
}

/**
 * Sends a sharp itemized order confirmation email via Resend after payment verification
 * (never blocks checkout if Resend is not yet configured; logs to mail_sent when sent).
 */
export async function sendOrderConfirmationEmail(order: Order): Promise<void> {
  if (!(await isResendConfiguredAsync())) return;
  const email = (order.customerEmail || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return;

  try {
    const settings = await getPublicSettings();
    const storeName = settings.storeName || 'Silv Wears';
    const firstName = order.customerName.trim().split(/\s+/)[0] || 'there';

    const lines = order.items.map((item) => {
      const opts = [item.size, item.color].filter(Boolean).join(', ');
      return `• ${item.qty} × ${item.name}${opts ? ` (${opts})` : ''} — ${formatMoney(item.priceCents * item.qty, order.currency)}`;
    });

    const discountLines =
      (order.discountCents || 0) > 0
        ? [
            `Subtotal: ${formatMoney(order.subtotalCents ?? order.totalCents, order.currency)}`,
            `Discount${order.promotionTitle ? ` (${order.promotionTitle})` : ''}: -${formatMoney(order.discountCents || 0, order.currency)}`,
          ]
        : [];
    const deliveryLine = formatDeliveryAddressForEmail(order);

    const textBody = [
      `Hi ${firstName},`,
      '',
      `Payment confirmed! Thank you for shopping with ${storeName}. Order ${order.orderNo} is now confirmed and being prepared.`,
      '',
      'Order Summary:',
      ...lines,
      '',
      ...discountLines,
      `Total Paid: ${formatMoney(order.totalCents, order.currency)} (${order.paymentMethod})`,
      deliveryLine ? `Delivery: ${deliveryLine}` : '',
      '',
      `Need sizing or delivery help? Reply to this email or contact ${SUPPORT_EMAIL}.`,
      PUBLIC_ORIGIN,
    ]
      .filter((l) => l !== undefined)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    const ordersSender = buildMailAddress('orders');
    const subject = `${storeName} Order ${order.orderNo} Confirmed`;
    const fromHeader = `${storeName} <${ordersSender}>`;

    const html = buildOrderConfirmationEmailHtml(order, storeName);

    const sent = await sendResendEmail({
      from: fromHeader,
      to: [email],
      replyTo: SUPPORT_EMAIL,
      subject,
      text: textBody,
      html,
      tags: [
        { name: 'kind', value: 'order_confirmation' },
        { name: 'order_no', value: order.orderNo },
      ],
    });

    const now = Date.now();
    await recordSentEmail({
      resendEmailId: sent.id,
      from: ordersSender,
      to: [email],
      subject,
      snippet: `Order ${order.orderNo} confirmed (${formatMoney(order.totalCents, order.currency)})`,
      kind: 'order_confirmation',
      orderNo: order.orderNo,
      status: 'sent',
      openCount: 0,
      createdAt: now,
      updatedAt: now,
    });
  } catch {
    // Non-fatal: payment confirmation must never fail if transactional mail errors
  }
}

export async function sendOrderReviewFollowUpEmail(
  order: Order,
  sentByEmail?: string
): Promise<{ sentId: string; to: string }> {
  const email = (order.customerEmail || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('This order does not have a customer email address.');
  }
  if (!(await isResendConfiguredAsync())) {
    throw new Error(
      'Resend API key is not configured yet. Add it in Admin → API Keys.'
    );
  }

  const settings = await getPublicSettings();
  const storeName = settings.storeName || 'Silv Wears';
  const firstName = order.customerName.trim().split(/\s+/)[0] || 'there';
  const reviewUrl = await buildOrderReviewUrlAsync({
    orderId: order.id,
    orderNo: order.orderNo,
    email,
  });

  const textBody = [
    `Hi ${firstName},`,
    '',
    `Your ${storeName} order ${order.orderNo} has been delivered!`,
    '',
    'We hope you love your pieces. Could you spare 10 seconds to leave a 1–5 star rating?',
    reviewUrl,
    '',
    `If anything needs attention, simply reply to this email (${SUPPORT_EMAIL}).`,
  ].join('\n');

  const subject = `How was your ${storeName} order ${order.orderNo}? ★`;
  const fromHeader = `${storeName} <${SUPPORT_EMAIL}>`;
  const html = await buildOrderReviewFollowUpHtmlAsync(order, storeName);

  const sent = await sendResendEmail({
    from: fromHeader,
    to: [email],
    replyTo: SUPPORT_EMAIL,
    subject,
    text: textBody,
    html,
    tags: [
      { name: 'kind', value: 'review_followup' },
      { name: 'order_no', value: order.orderNo },
    ],
  });

  const now = Date.now();
  await recordSentEmail({
    resendEmailId: sent.id,
    from: SUPPORT_EMAIL,
    to: [email],
    subject,
    snippet: `Delivery follow-up & star rating invite for ${order.orderNo}`,
    kind: 'review_followup',
    orderNo: order.orderNo,
    status: 'sent',
    openCount: 0,
    ...(sentByEmail ? { sentByEmail } : {}),
    createdAt: now,
    updatedAt: now,
  });

  return { sentId: sent.id, to: email };
}

export async function sendSubscriberWelcomeEmail(
  email: string,
  name?: string
): Promise<void> {
  if (!(await isResendConfiguredAsync())) return;
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return;

  try {
    const settings = await getPublicSettings();
    const storeName = settings.storeName || 'Silv Wears';
    const firstName = name?.trim().split(/\s+/)[0] || 'there';
    const helloSender = buildMailAddress('hello');
    const unsubUrl = await buildUnsubscribeUrlAsync(cleanEmail);

    const bodyText = [
      `Hi ${firstName},`,
      '',
      `You're on the ${storeName} list. Expect early alerts on new drops, restocks, and private member offers.`,
      '',
      `Need styling or sizing help anytime? Write to ${SUPPORT_EMAIL} or reply directly to this email.`,
    ].join('\n');

    const html = buildBrandedEmailHtml({
      storeName,
      heading: `Welcome to ${storeName}`,
      bodyText,
      ctaLabel: 'Browse Latest Drops',
      ctaUrl: PUBLIC_ORIGIN,
      unsubscribeUrl: unsubUrl,
    });

    const sent = await sendResendEmail({
      from: `${storeName} <${helloSender}>`,
      to: [cleanEmail],
      replyTo: SUPPORT_EMAIL,
      subject: `Welcome to ${storeName} alerts`,
      text: `${bodyText}\n\nUnsubscribe: ${unsubUrl}`,
      html,
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      tags: [{ name: 'kind', value: 'welcome' }],
    });

    const now = Date.now();
    await recordSentEmail({
      resendEmailId: sent.id,
      from: helloSender,
      to: [cleanEmail],
      subject: `Welcome to ${storeName} alerts`,
      snippet: 'Footer notification subscription welcome email',
      kind: 'welcome',
      status: 'sent',
      openCount: 0,
      createdAt: now,
      updatedAt: now,
    });
  } catch {
    // Non-fatal: subscription succeeds even if welcome email fails
  }
}
