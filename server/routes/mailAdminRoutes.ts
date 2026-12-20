import crypto from 'crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  ALLOWED_FROM_PREFIXES,
  buildMailAddress,
  MAIL_DOMAIN,
  SUPPORT_EMAIL,
  WEBMAIL_ORIGIN,
} from '../../src/shared/domains.js';
import { makeEmailSnippet, normalizeEmailPlainText } from '../../src/shared/emailText.js';
import type {
  CannedReply,
  MailAttachmentMeta,
  MailBroadcast,
  MailDraft,
  MailFilter,
  MailMessage,
  MailSentRecord,
  MailTeamMember,
  MailThread,
} from '../../src/shared/mailTypes.js';
import { adminDb } from '../firebaseAdmin.js';
import {
  buildBrandedEmailHtml,
  computeIsThreadStale,
  recordSentEmail,
  resolveBroadcastRecipients,
} from '../mail/mailService.js';
import {
  detectMagicFileType,
  resolveSafeAttachmentFilename,
} from '../mail/mimeMagic.js';
import {
  getPublicVapidKeyAsync,
  removePushSubscription,
  savePushSubscription,
  sendPushNotificationToEmails,
} from '../mail/pushService.js';
import { hydrateInboundMessageFromResend } from '../mail/inboundHydrator.js';
import {
  buildUnsubscribeUrlAsync,
  fetchResendReceivedAttachments,
  isResendConfiguredAsync,
  sendResendEmail,
  type ResendAttachmentInput,
} from '../mail/resendClient.js';
import {
  getAdminAllowlist,
  handleServerError,
  requireAdmin,
  requireTeamOrAdmin,
  type AdminRequest,
} from '../middleware.js';
import { getPublicSettings, recordActivity } from '../storeService.js';

export const mailAdminRouter = Router();

// All mail routes accept authenticated Store Owners OR active Team Members
mailAdminRouter.use(requireTeamOrAdmin);

const attachmentUploadSchema = z.object({
  filename: z.string().trim().min(1).max(160),
  contentType: z.string().trim().max(120).optional().default('application/octet-stream'),
  base64: z
    .string()
    .trim()
    .min(1)
    .max(6_500_000, 'Attachment is too large (max ~4.5 MB encoded).'),
});

function buildFromHeader(storeName: string, prefix?: string): {
  header: string;
  address: string;
} {
  const safePrefix = ALLOWED_FROM_PREFIXES.includes(
    (prefix || '').toLowerCase() as (typeof ALLOWED_FROM_PREFIXES)[number]
  )
    ? (prefix || 'support').toLowerCase()
    : 'support';
  const address = buildMailAddress(safePrefix);
  const cleanBrand = (storeName || 'Silv Wears').replace(/[<>"]/g, '').trim() || 'Silv Wears';
  return {
    header: `${cleanBrand} <${address}>`,
    address,
  };
}

function parseOutboundAttachments(
  rawList: Array<{ filename: string; contentType?: string; base64: string }>
): {
  resendAttachments: ResendAttachmentInput[];
  metaList: MailAttachmentMeta[];
} {
  const resendAttachments: ResendAttachmentInput[] = [];
  const metaList: MailAttachmentMeta[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    const cleanB64 = item.base64.replace(/^data:[^;]+;base64,/, '').trim();
    const buf = Buffer.from(cleanB64, 'base64');
    const detected = detectMagicFileType(buf, item.contentType, item.filename);
    const safeFilename = resolveSafeAttachmentFilename(item.filename, detected, i + 1);

    resendAttachments.push({
      filename: safeFilename,
      content: buf.toString('base64'),
      content_type: detected.mimeType,
    });

    metaList.push({
      id: `att-${crypto.randomBytes(4).toString('hex')}`,
      filename: safeFilename,
      contentType: detected.mimeType,
      sizeBytes: buf.length,
      ...(buf.length <= 220 * 1024
        ? {
            inlineDataUrl: `data:${detected.mimeType};base64,${buf.toString('base64')}`,
          }
        : {}),
      isImage: detected.isImage,
    });
  }

  return { resendAttachments, metaList };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// GET /api/admin/mail/me
mailAdminRouter.get('/me', async (req: AdminRequest, res: Response) => {
  try {
    const [teamSnap, settings, vapidPublicKey] = await Promise.all([
      adminDb.collection('mail_team_members').get(),
      getPublicSettings().catch(() => null),
      getPublicVapidKeyAsync(),
    ]);
    const teamMembers = teamSnap.docs
      .map((d) => ({ ...(d.data() as MailTeamMember), id: d.id }))
      .sort((a, b) => a.email.localeCompare(b.email));

    res.json({
      authenticated: true,
      email: req.adminEmail,
      uid: req.adminUid,
      name: req.adminName || req.adminEmail,
      isOwner: Boolean(req.isOwner),
      role: req.userRole || 'team',
      storeName: settings?.storeName || 'Silv Wears',
      mailDomain: MAIL_DOMAIN,
      supportEmail: SUPPORT_EMAIL,
      fromPrefixes: [...ALLOWED_FROM_PREFIXES],
      vapidPublicKey,
      teamMembers,
    });
  } catch (err) {
    handleServerError(res, err, 'Could not load webmail session.');
  }
});

// GET /api/admin/mail/threads
mailAdminRouter.get('/threads', async (req: AdminRequest, res: Response) => {
  try {
    const filter = (String(req.query.filter || 'all').trim().toLowerCase() ||
      'all') as MailFilter;
    const q = String(req.query.q || '').trim().toLowerCase();
    const myEmail = (req.adminEmail || '').toLowerCase();
    const now = Date.now();

    const [threadSnap, teamSnap, cannedSnap] = await Promise.all([
      adminDb
        .collection('mail_threads')
        .orderBy('lastMessageAt', 'desc')
        .limit(300)
        .get(),
      adminDb.collection('mail_team_members').get(),
      adminDb.collection('mail_canned_replies').orderBy('updatedAt', 'desc').get(),
    ]);

    let threads: MailThread[] = threadSnap.docs.map((d) => {
      const t = { ...(d.data() as MailThread), id: d.id };
      return {
        ...t,
        stale: computeIsThreadStale(t, now),
      };
    });

    // Team members only see threads assigned to them or unassigned open threads; owners see everything
    if (!req.isOwner) {
      threads = threads.filter(
        (t) =>
          (t.assignedToEmail && t.assignedToEmail.toLowerCase() === myEmail) ||
          (!t.assignedToEmail && t.status === 'open')
      );
    }

    const totalOpenCount = threads.filter((t) => t.status === 'open').length;
    const unreadCount = threads.filter((t) => t.unread).length;
    const staleCount = threads.filter((t) => t.stale).length;

    if (filter === 'open') {
      threads = threads.filter((t) => t.status === 'open');
    } else if (filter === 'closed') {
      threads = threads.filter((t) => t.status === 'closed');
    } else if (filter === 'assigned_to_me') {
      threads = threads.filter(
        (t) => (t.assignedToEmail || '').toLowerCase() === myEmail
      );
    } else if (filter === 'starred') {
      threads = threads.filter((t) => t.starred);
    }

    if (q) {
      threads = threads.filter((t) =>
        `${t.subject} ${t.customerName || ''} ${t.customerEmail} ${t.snippet}`
          .toLowerCase()
          .includes(q)
      );
    }

    const teamMembers = teamSnap.docs
      .map((d) => ({ ...(d.data() as MailTeamMember), id: d.id }))
      .sort((a, b) => a.email.localeCompare(b.email));
    const cannedReplies = cannedSnap.docs.map((d) => ({
      ...(d.data() as CannedReply),
      id: d.id,
    }));

    res.json({
      threads,
      counts: {
        totalOpen: totalOpenCount,
        unread: unreadCount,
        stale: staleCount,
      },
      teamMembers,
      cannedReplies,
    });
  } catch (err) {
    handleServerError(res, err, 'Could not load inbox threads.');
  }
});

// GET /api/admin/mail/threads/:id
mailAdminRouter.get('/threads/:id', async (req: AdminRequest, res: Response) => {
  const threadId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(threadId)) {
    res.status(400).json({ error: 'Invalid thread ID.' });
    return;
  }

  try {
    const threadRef = adminDb.collection('mail_threads').doc(threadId);
    const threadSnap = await threadRef.get();
    if (!threadSnap.exists) {
      res.status(404).json({ error: 'Thread not found.' });
      return;
    }

    const thread = { ...(threadSnap.data() as MailThread), id: threadSnap.id };
    const myEmail = (req.adminEmail || '').toLowerCase();

    if (
      !req.isOwner &&
      thread.assignedToEmail &&
      thread.assignedToEmail.toLowerCase() !== myEmail
    ) {
      res.status(403).json({ error: 'This thread is assigned to another team member.' });
      return;
    }

    const [msgsSnap, draftSnap] = await Promise.all([
      adminDb
        .collection('mail_messages')
        .where('threadId', '==', threadId)
        .get(),
      adminDb.collection('mail_drafts').doc(threadId).get(),
    ]);

    let messages = msgsSnap.docs
      .map((d) => ({ ...(d.data() as MailMessage), id: d.id }))
      .sort((a, b) => a.createdAt - b.createdAt);

    // Auto-hydrate any empty inbound messages if Resend API key is configured
    const emptyInbound = messages
      .filter((m) => m.direction === 'inbound' && m.resendEmailId && !m.textBody && !m.htmlBody)
      .slice(0, 3);
    if (emptyInbound.length > 0 && (await isResendConfiguredAsync())) {
      const hydratedMap = new Map<string, MailMessage>();
      for (const m of emptyInbound) {
        const resHydrate = await hydrateInboundMessageFromResend(m).catch(() => null);
        if (resHydrate?.message) {
          hydratedMap.set(m.id, resHydrate.message);
          if (resHydrate.thread?.snippet) {
            thread.snippet = resHydrate.thread.snippet;
          }
        }
      }
      if (hydratedMap.size > 0) {
        messages = messages.map((m) => hydratedMap.get(m.id) || m);
      }
    }

    if (thread.unread) {
      await threadRef.update({ unread: false, updatedAt: Date.now() }).catch(() => {});
      thread.unread = false;
    }

    thread.stale = computeIsThreadStale(thread);
    const draft = draftSnap.exists
      ? ({ ...(draftSnap.data() as MailDraft), id: draftSnap.id } as MailDraft)
      : null;

    res.json({ thread, messages, draft });
  } catch (err) {
    handleServerError(res, err, 'Could not load conversation.');
  }
});

// POST /api/admin/mail/messages/:id/sync — manually reload an inbound message body from Resend
mailAdminRouter.post('/messages/:id/sync', async (req: AdminRequest, res: Response) => {
  const msgId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(msgId)) {
    res.status(400).json({ error: 'Invalid message ID.' });
    return;
  }

  try {
    const msgRef = adminDb.collection('mail_messages').doc(msgId);
    const msgSnap = await msgRef.get();
    if (!msgSnap.exists) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }

    const msg = { ...(msgSnap.data() as MailMessage), id: msgSnap.id };
    if (msg.threadId) {
      const threadSnap = await adminDb.collection('mail_threads').doc(msg.threadId).get();
      if (threadSnap.exists) {
        const thread = threadSnap.data() as MailThread;
        const myEmail = (req.adminEmail || '').toLowerCase();
        if (
          !req.isOwner &&
          thread.assignedToEmail &&
          thread.assignedToEmail.toLowerCase() !== myEmail
        ) {
          res.status(403).json({ error: 'This thread is assigned to another team member.' });
          return;
        }
      }
    }

    const hydrated = await hydrateInboundMessageFromResend(msg);
    if (!hydrated.ok) {
      res.status(hydrated.status >= 400 && hydrated.status < 500 ? hydrated.status : 502).json({
        error:
          hydrated.errorMessage ||
          'Could not fetch inbound email body from Resend.',
        message: hydrated.message,
      });
      return;
    }

    res.json({
      message: hydrated.message,
      thread: hydrated.thread || null,
    });
  } catch (err) {
    handleServerError(res, err, 'Could not reload message from Resend.');
  }
});

const patchThreadSchema = z.object({
  status: z.enum(['open', 'closed']).optional(),
  unread: z.boolean().optional(),
  starred: z.boolean().optional(),
  assignedToEmail: z.string().trim().max(160).nullable().optional(),
});

// PATCH /api/admin/mail/threads/:id
mailAdminRouter.patch('/threads/:id', async (req: AdminRequest, res: Response) => {
  const threadId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(threadId)) {
    res.status(400).json({ error: 'Invalid thread ID.' });
    return;
  }

  const parsed = patchThreadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid thread update.' });
    return;
  }

  try {
    const threadRef = adminDb.collection('mail_threads').doc(threadId);
    const snap = await threadRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Thread not found.' });
      return;
    }

    const prev = { ...(snap.data() as MailThread), id: snap.id };
    const now = Date.now();
    const updates: Partial<MailThread> = { updatedAt: now };

    if (parsed.data.status !== undefined) {
      updates.status = parsed.data.status;
    }
    if (parsed.data.unread !== undefined) {
      updates.unread = parsed.data.unread;
    }
    if (parsed.data.starred !== undefined) {
      updates.starred = parsed.data.starred;
    }

    let newlyAssignedEmail: string | null = null;
    if (parsed.data.assignedToEmail !== undefined) {
      const nextEmail = parsed.data.assignedToEmail
        ? parsed.data.assignedToEmail.toLowerCase()
        : null;
      if (!nextEmail) {
        updates.assignedToEmail = null;
        updates.assignedToName = null;
      } else {
        let assignedName = nextEmail.split('@')[0];
        if (!getAdminAllowlist().includes(nextEmail)) {
          const teamQ = await adminDb
            .collection('mail_team_members')
            .where('email', '==', nextEmail)
            .where('active', '==', true)
            .limit(1)
            .get();
          if (teamQ.empty) {
            res.status(400).json({ error: 'Assignee must be an active team member or owner.' });
            return;
          }
          assignedName = (teamQ.docs[0].data() as MailTeamMember).name || assignedName;
        }
        updates.assignedToEmail = nextEmail;
        updates.assignedToName = assignedName;
        if (prev.assignedToEmail?.toLowerCase() !== nextEmail) {
          newlyAssignedEmail = nextEmail;
        }
      }
    }

    await threadRef.update(updates);
    const updated: MailThread = {
      ...prev,
      ...updates,
      stale: computeIsThreadStale({ ...prev, ...updates }),
    };

    if (newlyAssignedEmail && newlyAssignedEmail !== req.adminEmail?.toLowerCase()) {
      await sendPushNotificationToEmails([newlyAssignedEmail], {
        title: `Thread assigned to you`,
        body: `${updated.subject} (${updated.customerName || updated.customerEmail})`,
        threadId,
        url: `${WEBMAIL_ORIGIN}/?thread=${encodeURIComponent(threadId)}`,
        tag: `assign-${threadId}`,
      }).catch(() => {});
    }

    res.json({ thread: updated });
  } catch (err) {
    handleServerError(res, err, 'Could not update thread.');
  }
});

const replySchema = z.object({
  body: z.string().trim().min(1, 'Write a reply message.').max(40_000),
  fromPrefix: z.string().trim().max(32).optional(),
  attachments: z.array(attachmentUploadSchema).max(6).optional().default([]),
});

// POST /api/admin/mail/threads/:id/reply — reply with proper In-Reply-To & References headers
mailAdminRouter.post('/threads/:id/reply', async (req: AdminRequest, res: Response) => {
  const threadId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(threadId)) {
    res.status(400).json({ error: 'Invalid thread ID.' });
    return;
  }

  const parsed = replySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reply.' });
    return;
  }

  try {
    const threadRef = adminDb.collection('mail_threads').doc(threadId);
    const [threadSnap, settings] = await Promise.all([
      threadRef.get(),
      getPublicSettings(),
    ]);
    if (!threadSnap.exists) {
      res.status(404).json({ error: 'Thread not found.' });
      return;
    }

    const thread = { ...(threadSnap.data() as MailThread), id: threadSnap.id };
    const cleanBody = normalizeEmailPlainText(parsed.data.body);
    const replySubject = /^re:/i.test(thread.subject)
      ? thread.subject
      : `Re: ${thread.subject}`;

    const from = buildFromHeader(settings.storeName, parsed.data.fromPrefix || 'support');
    const { resendAttachments, metaList } = parseOutboundAttachments(
      parsed.data.attachments
    );

    const existingRefs = Array.isArray(thread.rfcReferences)
      ? thread.rfcReferences
      : [];
    const inReplyToId = thread.lastRfcMessageId || existingRefs[existingRefs.length - 1];
    const headers: Record<string, string> = {};
    if (inReplyToId) {
      headers['In-Reply-To'] = `<${inReplyToId.replace(/^<|>$/g, '')}>`;
      const refChain = Array.from(new Set([...existingRefs, inReplyToId]))
        .map((r) => `<${r.replace(/^<|>$/g, '')}>`)
        .join(' ');
      if (refChain) headers['References'] = refChain;
    }

    const html = buildBrandedEmailHtml({
      storeName: settings.storeName,
      bodyText: cleanBody,
    });

    const sent = await sendResendEmail({
      from: from.header,
      to: [thread.customerEmail],
      replyTo: from.address,
      subject: replySubject,
      text: cleanBody,
      html,
      headers,
      attachments: resendAttachments,
      tags: [
        { name: 'kind', value: 'reply' },
        { name: 'thread_id', value: threadId },
      ],
    });

    const now = Date.now();
    const msgId = `msg-${crypto.randomBytes(6).toString('hex')}`;
    const snippet = makeEmailSnippet(cleanBody);
    const outRfcId = `${sent.id}@${MAIL_DOMAIN}`;

    const newMsg: MailMessage = {
      id: msgId,
      threadId,
      direction: 'outbound',
      from: from.address,
      fromName: settings.storeName,
      to: [thread.customerEmail],
      subject: replySubject,
      textBody: cleanBody,
      rfcMessageId: outRfcId,
      ...(inReplyToId ? { inReplyTo: inReplyToId } : {}),
      references: [...existingRefs, ...(inReplyToId ? [inReplyToId] : [])],
      resendEmailId: sent.id,
      attachments: metaList,
      sentByEmail: req.adminEmail,
      createdAt: now,
    };

    const nextRefs = Array.from(new Set([...existingRefs, outRfcId])).slice(-30);
    const updatedThread: Partial<MailThread> = {
      snippet,
      unread: false,
      stale: false,
      messageCount: (thread.messageCount || 1) + 1,
      lastDirection: 'outbound',
      lastMessageAt: now,
      lastRfcMessageId: outRfcId,
      rfcReferences: nextRefs,
      updatedAt: now,
    };

    const batch = adminDb.batch();
    batch.set(adminDb.collection('mail_messages').doc(msgId), newMsg);
    batch.update(threadRef, updatedThread);
    batch.delete(adminDb.collection('mail_drafts').doc(threadId));
    await batch.commit();

    await recordSentEmail({
      resendEmailId: sent.id,
      from: from.address,
      to: [thread.customerEmail],
      subject: replySubject,
      snippet,
      kind: 'reply',
      threadId,
      status: 'sent',
      openCount: 0,
      sentByEmail: req.adminEmail,
      createdAt: now,
      updatedAt: now,
    });

    await recordActivity(
      req.adminEmail!,
      'mail.reply',
      `Replied to ${thread.customerEmail} (${replySubject})`
    );

    res.status(201).json({
      message: newMsg,
      thread: { ...thread, ...updatedThread },
    });
  } catch (err) {
    handleServerError(res, err, 'Could not send reply.');
  }
});

const composeSchema = z.object({
  to: z.string().trim().email('Enter a valid recipient email.').max(160),
  subject: z.string().trim().min(1, 'Subject is required.').max(200),
  body: z.string().trim().min(1, 'Write a message body.').max(40_000),
  fromPrefix: z.string().trim().max(32).optional(),
  attachments: z.array(attachmentUploadSchema).max(6).optional().default([]),
});

// POST /api/admin/mail/compose — compose a new email & thread
mailAdminRouter.post('/compose', async (req: AdminRequest, res: Response) => {
  const parsed = composeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
    return;
  }

  try {
    const settings = await getPublicSettings();
    const toEmail = parsed.data.to.trim().toLowerCase();
    const subject = parsed.data.subject.trim();
    const cleanBody = normalizeEmailPlainText(parsed.data.body);
    const from = buildFromHeader(settings.storeName, parsed.data.fromPrefix || 'support');
    const { resendAttachments, metaList } = parseOutboundAttachments(
      parsed.data.attachments
    );

    const html = buildBrandedEmailHtml({
      storeName: settings.storeName,
      heading: subject,
      bodyText: cleanBody,
    });

    const sent = await sendResendEmail({
      from: from.header,
      to: [toEmail],
      replyTo: from.address,
      subject,
      text: cleanBody,
      html,
      attachments: resendAttachments,
      tags: [{ name: 'kind', value: 'compose' }],
    });

    const now = Date.now();
    const threadId = `thr-${crypto.randomBytes(6).toString('hex')}`;
    const msgId = `msg-${crypto.randomBytes(6).toString('hex')}`;
    const outRfcId = `${sent.id}@${MAIL_DOMAIN}`;
    const snippet = makeEmailSnippet(cleanBody);

    const newThread: MailThread = {
      id: threadId,
      subject,
      snippet,
      customerEmail: toEmail,
      customerName: toEmail.split('@')[0],
      status: 'open',
      unread: false,
      starred: false,
      assignedToEmail: req.isOwner ? null : req.adminEmail || null,
      assignedToName: req.isOwner ? null : req.adminName || null,
      messageCount: 1,
      lastDirection: 'outbound',
      lastMessageAt: now,
      lastRfcMessageId: outRfcId,
      rfcReferences: [outRfcId],
      stale: false,
      createdAt: now,
      updatedAt: now,
    };

    const newMsg: MailMessage = {
      id: msgId,
      threadId,
      direction: 'outbound',
      from: from.address,
      fromName: settings.storeName,
      to: [toEmail],
      subject,
      textBody: cleanBody,
      rfcMessageId: outRfcId,
      references: [outRfcId],
      resendEmailId: sent.id,
      attachments: metaList,
      sentByEmail: req.adminEmail,
      createdAt: now,
    };

    const batch = adminDb.batch();
    batch.set(adminDb.collection('mail_threads').doc(threadId), newThread);
    batch.set(adminDb.collection('mail_messages').doc(msgId), newMsg);
    batch.delete(adminDb.collection('mail_drafts').doc('__compose__'));
    await batch.commit();

    await recordSentEmail({
      resendEmailId: sent.id,
      from: from.address,
      to: [toEmail],
      subject,
      snippet,
      kind: 'compose',
      threadId,
      status: 'sent',
      openCount: 0,
      sentByEmail: req.adminEmail,
      createdAt: now,
      updatedAt: now,
    });

    await recordActivity(
      req.adminEmail!,
      'mail.compose',
      `Sent email to ${toEmail}: "${subject}"`
    );

    res.status(201).json({ thread: newThread, message: newMsg });
  } catch (err) {
    handleServerError(res, err, 'Could not send email.');
  }
});

// Drafts autosave (per threadId or '__compose__')
const draftSchema = z.object({
  to: z.string().trim().max(160).optional().default(''),
  subject: z.string().trim().max(200).optional().default(''),
  fromPrefix: z.string().trim().max(32).optional().default('support'),
  body: z.string().max(40_000),
});

mailAdminRouter.get('/drafts/:key', async (req: AdminRequest, res: Response) => {
  const key = String(req.params.key || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key)) {
    res.status(400).json({ error: 'Invalid draft key.' });
    return;
  }
  const snap = await adminDb.collection('mail_drafts').doc(key).get();
  res.json({ draft: snap.exists ? snap.data() : null });
});

mailAdminRouter.put('/drafts/:key', async (req: AdminRequest, res: Response) => {
  const key = String(req.params.key || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key)) {
    res.status(400).json({ error: 'Invalid draft key.' });
    return;
  }
  const parsed = draftSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid draft payload.' });
    return;
  }

  try {
    const draft: MailDraft = {
      id: key,
      threadId: key,
      to: parsed.data.to,
      subject: parsed.data.subject,
      fromPrefix: parsed.data.fromPrefix,
      body: parsed.data.body,
      updatedBy: req.adminEmail || 'team',
      updatedAt: Date.now(),
    };
    await adminDb.collection('mail_drafts').doc(key).set(draft);
    res.json({ draft });
  } catch (err) {
    handleServerError(res, err, 'Could not save draft.');
  }
});

mailAdminRouter.delete('/drafts/:key', async (req: AdminRequest, res: Response) => {
  const key = String(req.params.key || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key)) {
    res.status(400).json({ error: 'Invalid draft key.' });
    return;
  }
  await adminDb.collection('mail_drafts').doc(key).delete().catch(() => {});
  res.json({ ok: true });
});

// GET /api/admin/mail/attachments/:msgId/:attId — preview or download attachment safely
mailAdminRouter.get(
  '/attachments/:msgId/:attId',
  async (req: AdminRequest, res: Response) => {
    const msgId = String(req.params.msgId || '').trim();
    const attId = String(req.params.attId || '').trim();
    const disposition =
      String(req.query.disposition || 'inline').toLowerCase() === 'attachment'
        ? 'attachment'
        : 'inline';

    if (
      !/^[a-zA-Z0-9_-]{1,80}$/.test(msgId) ||
      !/^[a-zA-Z0-9_-]{1,120}$/.test(attId)
    ) {
      res.status(400).json({ error: 'Invalid attachment reference.' });
      return;
    }

    try {
      const msgSnap = await adminDb.collection('mail_messages').doc(msgId).get();
      if (!msgSnap.exists) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }
      const msg = msgSnap.data() as MailMessage;
      const att = (msg.attachments || []).find((a) => a.id === attId);
      if (!att) {
        res.status(404).json({ error: 'Attachment not found.' });
        return;
      }

      let fileBuf: Buffer | null = null;
      if (att.inlineDataUrl && att.inlineDataUrl.startsWith('data:')) {
        const b64 = att.inlineDataUrl.split(',')[1] || '';
        fileBuf = Buffer.from(b64, 'base64');
      } else if (msg.resendEmailId && att.resendAttachmentId) {
        const list = await fetchResendReceivedAttachments(msg.resendEmailId);
        const match = list.find((a) => a.id === att.resendAttachmentId);
        const url = match?.download_url || att.downloadUrl;
        if (url && url.startsWith('https://')) {
          const fetched = await fetch(url);
          if (fetched.ok) {
            fileBuf = Buffer.from(new Uint8Array(await fetched.arrayBuffer()));
          }
        }
      } else if (att.downloadUrl && att.downloadUrl.startsWith('https://')) {
        const fetched = await fetch(att.downloadUrl);
        if (fetched.ok) {
          fileBuf = Buffer.from(new Uint8Array(await fetched.arrayBuffer()));
        }
      }

      if (!fileBuf) {
        res.status(404).json({ error: 'Attachment file could not be retrieved.' });
        return;
      }

      const detected = detectMagicFileType(fileBuf, att.contentType, att.filename);
      const safeName = resolveSafeAttachmentFilename(att.filename, detected, 1);

      // Force attachment disposition on SVG/HTML so scripts cannot execute inline
      const safeDisposition =
        detected.mimeType === 'image/svg+xml' || detected.mimeType === 'text/html'
          ? 'attachment'
          : disposition;

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', detected.mimeType);
      res.setHeader('Content-Length', String(fileBuf.length));
      res.setHeader(
        'Content-Disposition',
        `${safeDisposition}; filename="${safeName.replace(/"/g, '')}"`
      );
      res.send(fileBuf);
    } catch (err) {
      handleServerError(res, err, 'Could not load attachment.');
    }
  }
);

// ---------------- CANNED REPLIES ----------------

const cannedSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(80),
  shortcut: z.string().trim().max(24).optional().default(''),
  body: z.string().trim().min(1, 'Reply body is required').max(10_000),
});

mailAdminRouter.get('/canned', async (_req: AdminRequest, res: Response) => {
  try {
    const snap = await adminDb
      .collection('mail_canned_replies')
      .orderBy('updatedAt', 'desc')
      .get();
    res.json({
      cannedReplies: snap.docs.map((d) => ({ ...(d.data() as CannedReply), id: d.id })),
    });
  } catch (err) {
    handleServerError(res, err, 'Could not load canned replies.');
  }
});

mailAdminRouter.post('/canned', async (req: AdminRequest, res: Response) => {
  const parsed = cannedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid canned reply.' });
    return;
  }

  try {
    const now = Date.now();
    const id = `can-${crypto.randomBytes(4).toString('hex')}`;
    const item: CannedReply = {
      id,
      title: parsed.data.title,
      ...(parsed.data.shortcut ? { shortcut: parsed.data.shortcut } : {}),
      body: parsed.data.body,
      createdBy: req.adminEmail || 'team',
      createdAt: now,
      updatedAt: now,
    };
    await adminDb.collection('mail_canned_replies').doc(id).set(item);
    res.status(201).json({ cannedReply: item });
  } catch (err) {
    handleServerError(res, err, 'Could not save canned reply.');
  }
});

mailAdminRouter.put('/canned/:id', async (req: AdminRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid canned reply ID.' });
    return;
  }
  const parsed = cannedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid canned reply.' });
    return;
  }

  try {
    const ref = adminDb.collection('mail_canned_replies').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Canned reply not found.' });
      return;
    }
    const prev = snap.data() as CannedReply;
    const next: CannedReply = {
      ...prev,
      title: parsed.data.title,
      shortcut: parsed.data.shortcut || undefined,
      body: parsed.data.body,
      updatedAt: Date.now(),
    };
    await ref.set(next);
    res.json({ cannedReply: next });
  } catch (err) {
    handleServerError(res, err, 'Could not update canned reply.');
  }
});

mailAdminRouter.delete('/canned/:id', async (req: AdminRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid canned reply ID.' });
    return;
  }
  await adminDb.collection('mail_canned_replies').doc(id).delete();
  res.json({ ok: true });
});

// ---------------- SENT LIST ----------------

mailAdminRouter.get('/sent', async (req: AdminRequest, res: Response) => {
  try {
    const snap = await adminDb
      .collection('mail_sent')
      .orderBy('createdAt', 'desc')
      .limit(200)
      .get();
    let items = snap.docs.map((d) => ({ ...(d.data() as MailSentRecord), id: d.id }));
    if (!req.isOwner) {
      items = items.filter((item) => item.sentByEmail === req.adminEmail);
    }
    res.json({ sent: items });
  } catch (err) {
    handleServerError(res, err, 'Could not load sent emails.');
  }
});

mailAdminRouter.delete('/sent/:id', async (req: AdminRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid sent item ID.' });
    return;
  }
  try {
    const ref = adminDb.collection('mail_sent').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Sent entry not found.' });
      return;
    }
    const item = snap.data() as MailSentRecord;
    if (!req.isOwner && item.sentByEmail !== req.adminEmail) {
      res.status(403).json({ error: 'Only owners or the sender can remove this entry.' });
      return;
    }
    await ref.delete();
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Could not remove sent entry.');
  }
});

// ---------------- PUSH SUBSCRIPTIONS ----------------

const pushSubSchema = z.object({
  endpoint: z.string().trim().url().max(1000),
  keys: z.object({
    p256dh: z.string().trim().min(10).max(500),
    auth: z.string().trim().min(6).max(200),
  }),
});

mailAdminRouter.post('/push/subscribe', async (req: AdminRequest, res: Response) => {
  const parsed = pushSubSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid push subscription payload.' });
    return;
  }
  try {
    const record = await savePushSubscription({
      email: req.adminEmail!,
      endpoint: parsed.data.endpoint,
      keys: parsed.data.keys,
      userAgent: req.get('user-agent'),
      host: req.get('host'),
    });
    res.status(201).json({ ok: true, id: record.id });
  } catch (err) {
    handleServerError(res, err, 'Could not save push notification subscription.');
  }
});

mailAdminRouter.post('/push/unsubscribe', async (req: AdminRequest, res: Response) => {
  const endpoint = String(req.body?.endpoint || '').trim();
  if (endpoint) {
    await removePushSubscription(endpoint);
  }
  res.json({ ok: true });
});

// ---------------- OWNER-ONLY TEAM MANAGEMENT ----------------

const inviteTeamSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(160),
  name: z.string().trim().min(1, 'Enter team member name.').max(80),
});

mailAdminRouter.get('/team', requireAdmin, async (_req: AdminRequest, res: Response) => {
  try {
    const snap = await adminDb.collection('mail_team_members').get();
    const team = snap.docs
      .map((d) => ({ ...(d.data() as MailTeamMember), id: d.id }))
      .sort((a, b) => a.email.localeCompare(b.email));
    res.json({ team });
  } catch (err) {
    handleServerError(res, err, 'Could not load team members.');
  }
});

mailAdminRouter.post('/team/invite', requireAdmin, async (req: AdminRequest, res: Response) => {
  const parsed = inviteTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid team member.' });
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();
    if (getAdminAllowlist().includes(email)) {
      res.status(409).json({ error: 'This email is already a store owner.' });
      return;
    }

    const existing = await adminDb
      .collection('mail_team_members')
      .where('email', '==', email)
      .limit(1)
      .get();

    const now = Date.now();
    if (!existing.empty) {
      const ref = existing.docs[0].ref;
      await ref.update({
        name: parsed.data.name,
        active: true,
        updatedAt: now,
      });
      const updated = { ...(existing.docs[0].data() as MailTeamMember), id: ref.id, name: parsed.data.name, active: true, updatedAt: now };
      res.json({ member: updated });
      return;
    }

    const id = `tm-${crypto.randomBytes(4).toString('hex')}`;
    const member: MailTeamMember = {
      id,
      email,
      name: parsed.data.name,
      role: 'team',
      active: true,
      invitedBy: req.adminEmail!,
      createdAt: now,
      updatedAt: now,
    };

    await adminDb.collection('mail_team_members').doc(id).set(member);
    await recordActivity(req.adminEmail!, 'mail.team_invite', `Granted webmail access to ${email}`);
    res.status(201).json({ member });
  } catch (err) {
    handleServerError(res, err, 'Could not invite team member.');
  }
});

mailAdminRouter.patch('/team/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid team member ID.' });
    return;
  }
  const active = typeof req.body?.active === 'boolean' ? req.body.active : undefined;
  if (active === undefined) {
    res.status(400).json({ error: 'Specify active status.' });
    return;
  }

  try {
    const ref = adminDb.collection('mail_team_members').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    const prev = snap.data() as MailTeamMember;
    const now = Date.now();
    await ref.update({ active, updatedAt: now });
    await recordActivity(
      req.adminEmail!,
      'mail.team_toggle',
      `${active ? 'Activated' : 'Paused'} webmail access for ${prev.email}`
    );
    res.json({ member: { ...prev, id, active, updatedAt: now } });
  } catch (err) {
    handleServerError(res, err, 'Could not update team member.');
  }
});

mailAdminRouter.delete('/team/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid team member ID.' });
    return;
  }
  try {
    const ref = adminDb.collection('mail_team_members').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    const prev = snap.data() as MailTeamMember;
    await ref.delete();
    await recordActivity(req.adminEmail!, 'mail.team_revoke', `Revoked webmail access for ${prev.email}`);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Could not revoke team member.');
  }
});

// ---------------- OWNER-ONLY BROADCASTS ----------------

const broadcastCountSchema = z.object({
  audienceType: z.enum(['all', 'active_orders', 'custom']),
  customEmails: z.array(z.string().trim().max(160)).max(2000).optional().default([]),
});

mailAdminRouter.post(
  '/broadcast/count',
  requireAdmin,
  async (req: AdminRequest, res: Response) => {
    const parsed = broadcastCountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audience selection.' });
      return;
    }
    try {
      const result = await resolveBroadcastRecipients(parsed.data);
      res.json({
        count: result.recipients.length,
        excludedUnsubscribed: result.excludedUnsubscribed,
        sample: result.recipients.slice(0, 5),
      });
    } catch (err) {
      handleServerError(res, err, 'Could not calculate audience count.');
    }
  }
);

const broadcastSendSchema = z.object({
  subject: z.string().trim().min(1, 'Subject is required.').max(200),
  bodyText: z.string().trim().min(1, 'Email body is required.').max(40_000),
  fromPrefix: z.string().trim().max(32).optional().default('hello'),
  audienceType: z.enum(['all', 'active_orders', 'custom']).optional().default('all'),
  customEmails: z.array(z.string().trim().max(160)).max(2000).optional().default([]),
  attachments: z.array(attachmentUploadSchema).max(4).optional().default([]),
});

function personalizeBody(template: string, firstName: string): string {
  const cleanName = firstName && firstName !== 'there' ? firstName : 'there';
  if (/\{\{\s*firstName\s*\}\}|\{\s*firstName\s*\}/i.test(template)) {
    return template.replace(/\{\{\s*firstName\s*\}\}|\{\s*firstName\s*\}/gi, cleanName);
  }
  return `Hi ${cleanName},\n\n${template}`;
}

mailAdminRouter.post(
  '/broadcast/test',
  requireAdmin,
  async (req: AdminRequest, res: Response) => {
    const parsed = broadcastSendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid broadcast.' });
      return;
    }

    try {
      const settings = await getPublicSettings();
      const targetEmail = req.adminEmail!;
      const from = buildFromHeader(settings.storeName, parsed.data.fromPrefix);
      const { resendAttachments } = parseOutboundAttachments(parsed.data.attachments);
      const firstName = req.adminName?.split(/\s+/)[0] || 'there';
      const personalized = personalizeBody(parsed.data.bodyText, firstName);
      const unsubUrl = await buildUnsubscribeUrlAsync(targetEmail);
      const textWithFooter = `${personalized}\n\n---\nUnsubscribe: ${unsubUrl}`;

      const html = buildBrandedEmailHtml({
        storeName: settings.storeName,
        heading: parsed.data.subject,
        bodyText: personalized,
        unsubscribeUrl: unsubUrl,
      });

      const sent = await sendResendEmail({
        from: from.header,
        to: [targetEmail],
        replyTo: SUPPORT_EMAIL,
        subject: `[TEST] ${parsed.data.subject}`,
        text: textWithFooter,
        html,
        headers: {
          'List-Unsubscribe': `<${unsubUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
        attachments: resendAttachments,
        tags: [{ name: 'kind', value: 'broadcast_test' }],
      });

      res.json({ ok: true, sentTo: targetEmail, resendId: sent.id });
    } catch (err) {
      handleServerError(res, err, 'Could not send test broadcast.');
    }
  }
);

mailAdminRouter.post(
  '/broadcast/send',
  requireAdmin,
  async (req: AdminRequest, res: Response) => {
    const parsed = broadcastSendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid broadcast.' });
      return;
    }

    try {
      const [{ recipients }, settings] = await Promise.all([
        resolveBroadcastRecipients({
          audienceType: parsed.data.audienceType,
          customEmails: parsed.data.customEmails,
        }),
        getPublicSettings(),
      ]);

      if (recipients.length === 0) {
        res.status(400).json({ error: 'No eligible subscribed recipients in this audience.' });
        return;
      }

      const broadcastId = `bc-${crypto.randomBytes(5).toString('hex')}`;
      const from = buildFromHeader(settings.storeName, parsed.data.fromPrefix);
      const { resendAttachments, metaList } = parseOutboundAttachments(
        parsed.data.attachments
      );

      let sentCount = 0;
      let failedCount = 0;
      const batchSize = 5;

      for (let i = 0; i < recipients.length; i += batchSize) {
        const chunk = recipients.slice(i, i + batchSize);
        await Promise.all(
          chunk.map(async (recipient) => {
            try {
              const personalized = personalizeBody(
                parsed.data.bodyText,
                recipient.firstName
              );
              const unsubUrl = await buildUnsubscribeUrlAsync(recipient.email);
              const html = buildBrandedEmailHtml({
                storeName: settings.storeName,
                heading: parsed.data.subject,
                bodyText: personalized,
                unsubscribeUrl: unsubUrl,
              });
              const sent = await sendResendEmail({
                from: from.header,
                to: [recipient.email],
                replyTo: SUPPORT_EMAIL,
                subject: parsed.data.subject,
                text: `${personalized}\n\n---\nUnsubscribe: ${unsubUrl}`,
                html,
                headers: {
                  'List-Unsubscribe': `<${unsubUrl}>`,
                  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                },
                attachments: resendAttachments,
                tags: [
                  { name: 'kind', value: 'broadcast' },
                  { name: 'broadcast_id', value: broadcastId },
                ],
              });
              sentCount++;
              const ts = Date.now();
              await recordSentEmail({
                resendEmailId: sent.id,
                from: from.address,
                to: [recipient.email],
                subject: parsed.data.subject,
                snippet: makeEmailSnippet(personalized),
                kind: 'broadcast',
                broadcastId,
                status: 'sent',
                openCount: 0,
                sentByEmail: req.adminEmail,
                createdAt: ts,
                updatedAt: ts,
              });
            } catch {
              failedCount++;
            }
          })
        );

        if (i + batchSize < recipients.length) {
          await sleep(450);
        }
      }

      const now = Date.now();
      const broadcastDoc: MailBroadcast = {
        id: broadcastId,
        subject: parsed.data.subject,
        bodyText: parsed.data.bodyText,
        audienceType: parsed.data.audienceType,
        fromAddress: from.address,
        attachmentNames: metaList.map((m) => m.filename),
        recipientCount: recipients.length,
        sentCount,
        failedCount,
        openedCount: 0,
        status:
          sentCount === 0
            ? 'failed'
            : failedCount > 0
            ? 'partial'
            : 'completed',
        createdBy: req.adminEmail!,
        createdAt: now,
        updatedAt: now,
      };

      await adminDb.collection('mail_broadcasts').doc(broadcastId).set(broadcastDoc);
      await recordActivity(
        req.adminEmail!,
        'mail.broadcast',
        `Sent broadcast "${parsed.data.subject}" to ${sentCount}/${recipients.length} recipient(s)`
      );

      res.status(201).json({ broadcast: broadcastDoc });
    } catch (err) {
      handleServerError(res, err, 'Could not send broadcast.');
    }
  }
);

mailAdminRouter.get(
  '/broadcast/history',
  requireAdmin,
  async (_req: AdminRequest, res: Response) => {
    try {
      const snap = await adminDb
        .collection('mail_broadcasts')
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get();
      const broadcasts = snap.docs.map((d) => ({
        ...(d.data() as MailBroadcast),
        id: d.id,
      }));
      res.json({ broadcasts });
    } catch (err) {
      handleServerError(res, err, 'Could not load broadcast history.');
    }
  }
);
