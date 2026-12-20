import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import {
  extractEmailDisplayText,
  makeEmailSnippet,
} from '../../src/shared/emailText.js';
import type {
  MailAttachmentMeta,
  MailMessage,
  MailThread,
} from '../../src/shared/mailTypes.js';
import { adminDb } from '../firebaseAdmin.js';
import { detectMagicFileType, resolveSafeAttachmentFilename } from './mimeMagic.js';
import {
  fetchResendReceivedAttachments,
  fetchResendReceivedEmailDetailed,
} from './resendClient.js';

export async function resolveInboundAttachments(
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
    const declaredMime =
      info?.content_type || item.content_type || 'application/octet-stream';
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
          // Cache compact thumbnails/small files directly so preview works even after signed URL expiry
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

export async function hydrateInboundMessageFromResend(msg: MailMessage): Promise<{
  ok: boolean;
  status: number;
  message: MailMessage;
  thread?: MailThread | null;
  errorMessage?: string;
}> {
  if (msg.direction !== 'inbound' || !msg.resendEmailId) {
    return {
      ok: false,
      status: 400,
      message: msg,
      errorMessage: 'Only inbound Resend messages can be reloaded from Resend.',
    };
  }

  const fetchResult = await fetchResendReceivedEmailDetailed(msg.resendEmailId);
  if (!fetchResult.email) {
    const errText =
      fetchResult.errorMessage ||
      `Could not fetch inbound message body (HTTP ${fetchResult.status}).`;
    await adminDb
      .collection('mail_messages')
      .doc(msg.id)
      .update({ bodyFetchError: errText })
      .catch(() => {});
    return {
      ok: false,
      status: fetchResult.status,
      message: { ...msg, bodyFetchError: errText },
      errorMessage: errText,
    };
  }

  const fullEmail = fetchResult.email;
  const textBody = extractEmailDisplayText(fullEmail.text, fullEmail.html);
  const htmlBody = fullEmail.html || undefined;
  const attachments =
    Array.isArray(msg.attachments) && msg.attachments.length > 0
      ? msg.attachments
      : await resolveInboundAttachments(
          msg.resendEmailId,
          fullEmail.attachments || []
        );

  const snippet = makeEmailSnippet(fullEmail.text, fullEmail.html) || '(No preview)';

  const msgUpdate: Record<string, unknown> = {
    textBody,
    attachments,
    bodyFetchError: FieldValue.delete(),
  };
  if (htmlBody) {
    msgUpdate.htmlBody = htmlBody;
  }

  await adminDb.collection('mail_messages').doc(msg.id).update(msgUpdate);

  const nextMsg: MailMessage = {
    ...msg,
    textBody,
    ...(htmlBody ? { htmlBody } : {}),
    attachments,
  };
  delete nextMsg.bodyFetchError;

  let updatedThread: MailThread | null = null;
  if (msg.threadId) {
    const threadRef = adminDb.collection('mail_threads').doc(msg.threadId);
    const threadSnap = await threadRef.get();
    if (threadSnap.exists) {
      const thread = { ...(threadSnap.data() as MailThread), id: threadSnap.id };
      if (
        thread.snippet === '(No preview)' ||
        msg.createdAt >= (thread.lastMessageAt || 0) - 1000
      ) {
        const now = Date.now();
        await threadRef.update({ snippet, updatedAt: now }).catch(() => {});
        updatedThread = { ...thread, snippet, updatedAt: now };
      } else {
        updatedThread = thread;
      }
    }
  }

  return {
    ok: true,
    status: 200,
    message: nextMsg,
    thread: updatedThread,
  };
}
