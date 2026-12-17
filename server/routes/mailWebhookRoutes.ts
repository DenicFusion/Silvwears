import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { Router, type Request, type Response } from 'express';
import { PUBLIC_ORIGIN, SUPPORT_EMAIL } from '../../src/shared/domains.js';
import {
  extractEmailDisplayText,
  makeEmailSnippet,
  decodeHtmlEntities,
} from '../../src/shared/emailText.js';
import type {
  MailAttachmentMeta,
  MailMessage,
  MailSentRecord,
  MailThread,
} from '../../src/shared/mailTypes.js';
import { adminDb } from '../firebaseAdmin.js';
import {
  findOrCreateInboundThread,
  normalizeMessageIdHeader,
  notifyInboundMailTargets,
  parseEmailHeaderAddress,
  parseReferencesHeader,
} from '../mail/mailService.js';
import {
  detectMagicFileType,
  resolveSafeAttachmentFilename,
} from '../mail/mimeMagic.js';
import {
  fetchResendReceivedAttachments,
  fetchResendReceivedEmail,
  verifySvixWebhookSignature,
  verifyUnsubscribeToken,
} from '../mail/resendClient.js';
import { createRateLimiter, handleServerError } from '../middleware.js';
import { recordActivity } from '../storeService.js';

export const mailWebhookRouter = Router();

const unsubscribeLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 30,
  keyPrefix: 'mail-unsub',
});

function getRawBodyText(req: Request): string {
  const raw = (req as Request & { rawBody?: Buffer }).rawBody;
  if (raw) return raw.toString('utf8');
  return JSON.stringify(req.body || {});
}

async function resolveInboundAttachments(
  emailId: string,
  metaList: Array<{
    id: string;
    filename?: string;
    content_type?: string;
    content_id?: string;
    size?: number;
  }>
): Promise<MailAttachmentMeta[]> {
  if (!Array.isArray(metaList) || metaList.length === 0) return [];

  const detailed = await fetchResendReceivedAttachments(emailId).catch(() => []);
  const byId = new Map(detailed.map((d) => [d.id, d]));

  const out: MailAttachmentMeta[] = [];

  for (let i = 0; i < metaList.length; i++) {
    const item = metaList[i];
    const info = byId.get(item.id);
    const rawFilename = info?.filename || item.filename || '';
    const declaredMime = info?.content_type || item.content_type || 'application/octet-stream';
    const downloadUrl = info?.download_url;
    let sizeBytes = Number(info?.size || item.size || 0);
    let bufferForMagic: Buffer | null = null;
    let inlineDataUrl: string | undefined;

    if (downloadUrl && downloadUrl.startsWith('https://')) {
      try {
        const res = await fetch(downloadUrl);
        if (res.ok) {
          const arr = new Uint8Array(await res.arrayBuffer());
          const buf = Buffer.from(arr);
          sizeBytes = buf.length;
          bufferForMagic = buf.subarray(0, 8192);
          // Cache compact thumbnails/small files directly so preview works instantly offline/after signed URL expiry
          if (buf.length > 0 && buf.length <= 220 * 1024) {
            const detectedSmall = detectMagicFileType(buf, declaredMime, rawFilename);
            inlineDataUrl = `data:${detectedSmall.mimeType};base64,${buf.toString('base64')}`;
          }
        }
      } catch {
        // Fallback safely to declared metadata
      }
    }

    const detected = bufferForMagic
      ? detectMagicFileType(bufferForMagic, declaredMime, rawFilename)
      : detectMagicFileType(Buffer.alloc(0), declaredMime, rawFilename);

    const filename = resolveSafeAttachmentFilename(rawFilename, detected, i + 1);

    out.push({
      id: item.id || `att-${crypto.randomBytes(4).toString('hex')}`,
      filename,
      contentType: detected.mimeType,
      sizeBytes: Math.max(0, sizeBytes),
      resendAttachmentId: item.id,
      ...(downloadUrl ? { downloadUrl } : {}),
      ...(item.content_id || info?.content_id
        ? { contentId: item.content_id || info?.content_id }
        : {}),
      ...(inlineDataUrl ? { inlineDataUrl } : {}),
      isImage: detected.isImage,
    });
  }

  return out;
}

// POST /api/inbound-email — Resend inbound webhook (email.received)
mailWebhookRouter.post('/inbound-email', async (req: Request, res: Response) => {
  try {
    const rawBody = getRawBodyText(req);
    const svixId = req.headers['svix-id'] as string | undefined;
    const svixTimestamp = req.headers['svix-timestamp'] as string | undefined;
    const svixSignature = req.headers['svix-signature'] as string | undefined;

    if (
      !verifySvixWebhookSignature({
        rawBody,
        svixId,
        svixTimestamp,
        svixSignature,
      })
    ) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    let payload: {
      type?: string;
      created_at?: string;
      data?: {
        email_id?: string;
        from?: string;
        to?: string[];
        cc?: string[];
        subject?: string;
        message_id?: string;
        attachments?: Array<{
          id: string;
          filename?: string;
          content_type?: string;
          content_id?: string;
          size?: number;
        }>;
      };
    };

    try {
      payload = JSON.parse(rawBody);
    } catch {
      res.status(400).json({ error: 'Invalid webhook JSON.' });
      return;
    }

    if (payload.type !== 'email.received' || !payload.data?.email_id) {
      res.status(200).json({ received: true, ignored: true });
      return;
    }

    const emailId = String(payload.data.email_id).trim();
    const dedupeKey = `inbound_${svixId || emailId}`
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 120);
    const dedupeRef = adminDb.collection('mail_webhook_events').doc(dedupeKey);
    const emailDedupeRef = adminDb
      .collection('mail_webhook_events')
      .doc(`email_${emailId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}`);

    const [svixDup, emailDup] = await Promise.all([
      dedupeRef.get(),
      emailDedupeRef.get(),
    ]);
    if (svixDup.exists || emailDup.exists) {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }

    // Fetch full inbound message content from Resend Receiving API
    const fullEmail = await fetchResendReceivedEmail(emailId);
    const rawFrom = fullEmail?.from || payload.data.from || '';
    const sender = parseEmailHeaderAddress(rawFrom);

    // Ignore bounce loops from our own support sender if any
    if (sender.email === SUPPORT_EMAIL.toLowerCase()) {
      await emailDedupeRef.set({ emailId, processedAt: Date.now(), type: 'self_ignored' });
      res.status(200).json({ received: true, ignored: 'self_sender' });
      return;
    }

    const headersLower: Record<string, string> = {};
    for (const [k, v] of Object.entries(fullEmail?.headers || {})) {
      headersLower[k.toLowerCase()] = String(v);
    }

    const rfcMessageId = normalizeMessageIdHeader(
      fullEmail?.message_id ||
        payload.data.message_id ||
        headersLower['message-id']
    );

    if (rfcMessageId) {
      const existingRfc = await adminDb
        .collection('mail_messages')
        .where('rfcMessageId', '==', rfcMessageId)
        .limit(1)
        .get();
      if (!existingRfc.empty) {
        await emailDedupeRef.set({ emailId, processedAt: Date.now(), type: 'rfc_dup' });
        res.status(200).json({ received: true, duplicate: true });
        return;
      }
    }

    const inReplyTo = normalizeMessageIdHeader(headersLower['in-reply-to']);
    const references = parseReferencesHeader(headersLower['references']);
    const subject =
      decodeHtmlEntities(fullEmail?.subject || payload.data.subject || '').trim() ||
      '(No subject)';

    const textBody = extractEmailDisplayText(fullEmail?.text, fullEmail?.html);
    const snippet = makeEmailSnippet(fullEmail?.text, fullEmail?.html) || '(No preview)';
    const createdAt = payload.created_at
      ? Date.parse(payload.created_at) || Date.now()
      : Date.now();

    const attachments = await resolveInboundAttachments(
      emailId,
      fullEmail?.attachments || payload.data.attachments || []
    );

    const { threadId, existingThread } = await findOrCreateInboundThread({
      customerEmail: sender.email,
      customerName: sender.name,
      subject,
      snippet,
      inReplyTo,
      references,
      rfcMessageId,
      createdAt,
    });

    const msgId = `msg-${crypto.randomBytes(6).toString('hex')}`;
    const toList = Array.isArray(fullEmail?.to)
      ? fullEmail.to
      : Array.isArray(payload.data.to)
      ? payload.data.to
      : [SUPPORT_EMAIL];

    const messageDoc: MailMessage = {
      id: msgId,
      threadId,
      direction: 'inbound',
      from: sender.email,
      fromName: sender.name,
      to: toList.map((a) => parseEmailHeaderAddress(a).email),
      ...(Array.isArray(fullEmail?.cc) && fullEmail.cc.length > 0
        ? { cc: fullEmail.cc.map((a) => parseEmailHeaderAddress(a).email) }
        : {}),
      subject,
      textBody,
      ...(fullEmail?.html ? { htmlBody: fullEmail.html } : {}),
      ...(rfcMessageId ? { rfcMessageId } : {}),
      ...(inReplyTo ? { inReplyTo } : {}),
      ...(references.length > 0 ? { references } : {}),
      resendEmailId: emailId,
      attachments,
      createdAt,
    };

    const nextRefs = Array.from(
      new Set([
        ...(existingThread?.rfcReferences || []),
        ...references,
        ...(inReplyTo ? [inReplyTo] : []),
        ...(rfcMessageId ? [rfcMessageId] : []),
      ])
    ).slice(-30);

    const now = Date.now();
    const threadDoc: MailThread = existingThread
      ? {
          ...existingThread,
          snippet,
          status: 'open',
          unread: true,
          messageCount: (existingThread.messageCount || 1) + 1,
          lastDirection: 'inbound',
          lastCustomerMessageAt: createdAt,
          lastMessageAt: Math.max(existingThread.lastMessageAt || 0, createdAt),
          ...(rfcMessageId ? { lastRfcMessageId: rfcMessageId } : {}),
          rfcReferences: nextRefs,
          stale: false,
          updatedAt: now,
        }
      : {
          id: threadId,
          subject,
          snippet,
          customerEmail: sender.email,
          customerName: sender.name,
          status: 'open',
          unread: true,
          starred: false,
          assignedToEmail: null,
          assignedToName: null,
          messageCount: 1,
          lastDirection: 'inbound',
          lastCustomerMessageAt: createdAt,
          lastMessageAt: createdAt,
          ...(rfcMessageId ? { lastRfcMessageId: rfcMessageId } : {}),
          rfcReferences: nextRefs,
          stale: false,
          createdAt,
          updatedAt: now,
        };

    const batch = adminDb.batch();
    batch.set(adminDb.collection('mail_threads').doc(threadId), threadDoc);
    batch.set(adminDb.collection('mail_messages').doc(msgId), messageDoc);
    batch.set(dedupeRef, { emailId, threadId, processedAt: now, type: 'inbound' });
    batch.set(emailDedupeRef, { emailId, threadId, processedAt: now, type: 'inbound' });
    await batch.commit();

    await notifyInboundMailTargets({
      threadId,
      assignedToEmail: threadDoc.assignedToEmail,
      fromDisplay: sender.name || sender.email,
      subject,
      snippet,
    });

    await recordActivity(
      sender.email,
      'mail.inbound',
      `Received email "${subject}" (${attachments.length} attachment(s))`
    );

    res.status(200).json({ received: true, threadId, messageId: msgId });
  } catch (err) {
    handleServerError(res, err, 'Could not process inbound email webhook.');
  }
});

// POST /api/webhooks/resend — Delivery / Open / Bounce tracking webhook
mailWebhookRouter.post('/webhooks/resend', async (req: Request, res: Response) => {
  try {
    const rawBody = getRawBodyText(req);
    const svixId = req.headers['svix-id'] as string | undefined;
    const svixTimestamp = req.headers['svix-timestamp'] as string | undefined;
    const svixSignature = req.headers['svix-signature'] as string | undefined;

    if (
      !verifySvixWebhookSignature({
        rawBody,
        svixId,
        svixTimestamp,
        svixSignature,
      })
    ) {
      res.status(401).json({ error: 'Invalid Resend webhook signature.' });
      return;
    }

    let payload: {
      type?: string;
      created_at?: string;
      data?: {
        email_id?: string;
        tags?: Record<string, string> | Array<{ name: string; value: string }>;
      };
    };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      res.status(400).json({ error: 'Invalid webhook JSON.' });
      return;
    }

    const eventType = String(payload.type || '');
    const emailId = String(payload.data?.email_id || '').trim();
    if (!eventType || !emailId) {
      res.status(200).json({ received: true });
      return;
    }

    const dedupeId = `ev_${svixId || `${eventType}_${emailId}`}`
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 120);
    const dedupeRef = adminDb.collection('mail_webhook_events').doc(dedupeId);
    if ((await dedupeRef.get()).exists) {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }

    const sentSnap = await adminDb
      .collection('mail_sent')
      .where('resendEmailId', '==', emailId)
      .limit(1)
      .get();

    const now = Date.now();
    const eventTs = payload.created_at ? Date.parse(payload.created_at) || now : now;

    if (!sentSnap.empty) {
      const sentDoc = sentSnap.docs[0];
      const sentData = sentDoc.data() as MailSentRecord;

      const update: Partial<MailSentRecord> = { updatedAt: now };

      if (eventType === 'email.sent' && sentData.status !== 'delivered' && sentData.status !== 'opened') {
        update.status = 'sent';
      } else if (eventType === 'email.delivered') {
        update.deliveredAt = sentData.deliveredAt || eventTs;
        if (sentData.status !== 'opened') {
          update.status = 'delivered';
        }
      } else if (eventType === 'email.opened') {
        const isFirstOpen = (sentData.openCount || 0) === 0;
        update.status = 'opened';
        update.openedAt = sentData.openedAt || eventTs;
        await sentDoc.ref.update({
          ...update,
          openCount: FieldValue.increment(1),
        });

        if (isFirstOpen && sentData.broadcastId) {
          await adminDb
            .collection('mail_broadcasts')
            .doc(sentData.broadcastId)
            .update({
              openedCount: FieldValue.increment(1),
              updatedAt: now,
            })
            .catch(() => {});
        }
        await dedupeRef.set({ emailId, eventType, processedAt: now });
        res.status(200).json({ received: true, updated: true });
        return;
      } else if (eventType === 'email.bounced') {
        update.status = 'bounced';
      } else if (eventType === 'email.complained') {
        update.status = 'complained';
      }

      await sentDoc.ref.update(update);
    }

    await dedupeRef.set({ emailId, eventType, processedAt: now });
    res.status(200).json({ received: true });
  } catch (err) {
    handleServerError(res, err, 'Could not process Resend event webhook.');
  }
});

function renderUnsubscribeHtml(title: string, message: string, ok: boolean): string {
  const safeTitle = title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safeMsg = message.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#111522" />
    <title>${safeTitle} — Silv Wears</title>
  </head>
  <body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#111522;color:#EEF0F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <main style="max-width:440px;width:100%;background:#1B2133;border:1px solid #2E364C;border-radius:20px;padding:28px;text-align:center;">
      <div style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:${ok ? 'rgba(46,158,107,0.16)' : 'rgba(214,69,61,0.16)'};color:${ok ? '#2E9E6B' : '#E05D56'};font-weight:800;font-size:20px;margin-bottom:14px;">
        ${ok ? '✓' : '!'}
      </div>
      <h1 style="margin:0 0 10px;font-size:22px;line-height:1.2;">${safeTitle}</h1>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#A3ABBE;">${safeMsg}</p>
      <a href="${PUBLIC_ORIGIN}" style="display:inline-block;padding:11px 22px;border-radius:10px;background:#8D9BFF;color:#111522;font-weight:700;font-size:14px;text-decoration:none;">
        Return to Silv Wears
      </a>
    </main>
  </body>
</html>`;
}

// GET & POST /api/unsubscribe — signed one-click broadcast unsubscribe
mailWebhookRouter.get('/unsubscribe', unsubscribeLimiter, async (req: Request, res: Response) => {
  const token = String(req.query.token || '').trim();
  const email = verifyUnsubscribeToken(token);
  if (!email) {
    res
      .status(400)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(
        renderUnsubscribeHtml(
          'Invalid unsubscribe link',
          'This unsubscribe link is expired or invalid.',
          false
        )
      );
    return;
  }

  try {
    const docId = email.replace(/[^a-zA-Z0-9._@-]/g, '_').slice(0, 120);
    await adminDb
      .collection('mail_unsubscribes')
      .doc(docId)
      .set(
        {
          email,
          unsubscribedAt: Date.now(),
          source: 'one_click_link',
        },
        { merge: true }
      );

    res
      .status(200)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(
        renderUnsubscribeHtml(
          'You are unsubscribed',
          `${email} has been removed from broadcast emails. You will still receive essential order receipts.`,
          true
        )
      );
  } catch {
    res
      .status(500)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(
        renderUnsubscribeHtml(
          'Could not process request',
          'Please try the link again in a moment.',
          false
        )
      );
  }
});

mailWebhookRouter.post('/unsubscribe', unsubscribeLimiter, async (req: Request, res: Response) => {
  const token = String(req.query.token || req.body?.token || '').trim();
  const email = verifyUnsubscribeToken(token);
  if (!email) {
    res.status(400).json({ error: 'Invalid unsubscribe token.' });
    return;
  }

  const docId = email.replace(/[^a-zA-Z0-9._@-]/g, '_').slice(0, 120);
  await adminDb
    .collection('mail_unsubscribes')
    .doc(docId)
    .set(
      {
        email,
        unsubscribedAt: Date.now(),
        source: 'rfc8058_one_click',
      },
      { merge: true }
    );
  res.status(200).json({ ok: true, unsubscribed: true });
});
