import type {
  CannedReply,
  MailBroadcast,
  MailDraft,
  MailFilter,
  MailMessage,
  MailSentRecord,
  MailTeamMember,
  MailThread,
} from '../shared/mailTypes';
import { auth } from './firebaseClient';

export interface MailAttachmentUpload {
  filename: string;
  contentType: string;
  base64: string;
  sizeBytes?: number;
}

export interface MailSessionInfo {
  authenticated: boolean;
  email: string;
  uid: string;
  name: string;
  isOwner: boolean;
  role: 'owner' | 'team';
  storeName: string;
  mailDomain: string;
  supportEmail: string;
  fromPrefixes: string[];
  vapidPublicKey: string;
  teamMembers: MailTeamMember[];
}

export interface MailThreadsResponse {
  threads: MailThread[];
  counts: {
    totalOpen: number;
    unread: number;
    stale: number;
  };
  teamMembers: MailTeamMember[];
  cannedReplies: CannedReply[];
}

export interface MailThreadDetailResponse {
  thread: MailThread;
  messages: MailMessage[];
  draft: MailDraft | null;
}

async function mailFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in required.');
  }
  const token = await user.getIdToken();
  const res = await fetch(`/api/admin/mail${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });

  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json')
    ? await res.json().catch(() => null)
    : await res
        .text()
        .then((t) => (t ? JSON.parse(t) : null))
        .catch(() => null);

  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (HTTP ${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return data as T;
}

export async function fileToMailAttachment(file: File): Promise<MailAttachmentUpload> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error(`"${file.name}" exceeds the 4 MB attachment limit.`);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] || '' : result;
      if (!base64) {
        reject(new Error(`Could not read "${file.name}".`));
        return;
      }
      resolve({
        filename: file.name || 'attachment',
        contentType: file.type || 'application/octet-stream',
        base64,
        sizeBytes: file.size,
      });
    };
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export async function fetchMailSession(): Promise<MailSessionInfo> {
  return mailFetch('/me', { cache: 'no-store' });
}

export async function fetchMailThreads(
  filter: MailFilter,
  q: string
): Promise<MailThreadsResponse> {
  const params = new URLSearchParams();
  params.set('filter', filter);
  if (q.trim()) params.set('q', q.trim());
  return mailFetch(`/threads?${params.toString()}`, { cache: 'no-store' });
}

export async function fetchMailThreadDetail(
  threadId: string
): Promise<MailThreadDetailResponse> {
  return mailFetch(`/threads/${encodeURIComponent(threadId)}`, { cache: 'no-store' });
}

export async function syncInboundMailMessage(
  messageId: string
): Promise<{ message: MailMessage; thread?: MailThread | null }> {
  return mailFetch(`/messages/${encodeURIComponent(messageId)}/sync`, {
    method: 'POST',
  });
}

export async function patchMailThread(
  threadId: string,
  updates: {
    status?: 'open' | 'closed';
    unread?: boolean;
    starred?: boolean;
    assignedToEmail?: string | null;
  }
): Promise<{ thread: MailThread }> {
  return mailFetch(`/threads/${encodeURIComponent(threadId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function sendMailReply(
  threadId: string,
  payload: {
    body: string;
    fromPrefix?: string;
    attachments?: MailAttachmentUpload[];
  }
): Promise<{ message: MailMessage; thread: MailThread }> {
  return mailFetch(`/threads/${encodeURIComponent(threadId)}/reply`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function composeNewMail(payload: {
  to: string;
  subject: string;
  body: string;
  fromPrefix?: string;
  attachments?: MailAttachmentUpload[];
}): Promise<{ thread: MailThread; message: MailMessage }> {
  return mailFetch('/compose', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchMailDraft(key: string): Promise<{ draft: MailDraft | null }> {
  return mailFetch(`/drafts/${encodeURIComponent(key)}`, { cache: 'no-store' });
}

export async function saveMailDraft(
  key: string,
  payload: { to?: string; subject?: string; fromPrefix?: string; body: string }
): Promise<{ draft: MailDraft }> {
  return mailFetch(`/drafts/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteMailDraft(key: string): Promise<{ ok: boolean }> {
  return mailFetch(`/drafts/${encodeURIComponent(key)}`, {
    method: 'DELETE',
  });
}

export async function fetchMailAttachmentBlob(
  msgId: string,
  attId: string,
  disposition: 'inline' | 'attachment' = 'inline'
): Promise<{ blob: Blob; contentType: string; filename: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const token = await user.getIdToken();
  const res = await fetch(
    `/api/admin/mail/attachments/${encodeURIComponent(msgId)}/${encodeURIComponent(attId)}?disposition=${disposition}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    throw new Error('Could not load attachment.');
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const nameMatch = cd.match(/filename="([^"]+)"/i);
  return {
    blob,
    contentType: res.headers.get('content-type') || blob.type || 'application/octet-stream',
    filename: nameMatch?.[1] || 'attachment',
  };
}

export async function createCannedReply(payload: {
  title: string;
  shortcut?: string;
  body: string;
}): Promise<{ cannedReply: CannedReply }> {
  return mailFetch('/canned', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateCannedReply(
  id: string,
  payload: { title: string; shortcut?: string; body: string }
): Promise<{ cannedReply: CannedReply }> {
  return mailFetch(`/canned/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteCannedReply(id: string): Promise<{ ok: boolean }> {
  return mailFetch(`/canned/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchSentEmails(): Promise<{ sent: MailSentRecord[] }> {
  return mailFetch('/sent', { cache: 'no-store' });
}

export async function deleteSentEmail(id: string): Promise<{ ok: boolean }> {
  return mailFetch(`/sent/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function savePushSubscriptionApi(sub: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}): Promise<{ ok: boolean; id: string }> {
  return mailFetch('/push/subscribe', {
    method: 'POST',
    body: JSON.stringify(sub),
  });
}

export async function removePushSubscriptionApi(
  endpoint: string
): Promise<{ ok: boolean }> {
  return mailFetch('/push/unsubscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  });
}

export async function inviteTeamMemberApi(payload: {
  email: string;
  name: string;
}): Promise<{ member: MailTeamMember }> {
  return mailFetch('/team/invite', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function toggleTeamMemberApi(
  id: string,
  active: boolean
): Promise<{ member: MailTeamMember }> {
  return mailFetch(`/team/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
}

export async function revokeTeamMemberApi(id: string): Promise<{ ok: boolean }> {
  return mailFetch(`/team/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function countBroadcastAudienceApi(payload: {
  audienceType: 'all' | 'active_orders' | 'custom';
  customEmails: string[];
}): Promise<{
  count: number;
  excludedUnsubscribed: number;
  sample: Array<{ email: string; firstName: string }>;
}> {
  return mailFetch('/broadcast/count', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendTestBroadcastApi(payload: {
  subject: string;
  bodyText: string;
  fromPrefix: string;
  audienceType: 'all' | 'active_orders' | 'custom';
  customEmails: string[];
  attachments?: MailAttachmentUpload[];
}): Promise<{ ok: boolean; sentTo: string; resendId: string }> {
  return mailFetch('/broadcast/test', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendBroadcastApi(payload: {
  subject: string;
  bodyText: string;
  fromPrefix: string;
  audienceType: 'all' | 'active_orders' | 'custom';
  customEmails: string[];
  attachments?: MailAttachmentUpload[];
}): Promise<{ broadcast: MailBroadcast }> {
  return mailFetch('/broadcast/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchBroadcastHistoryApi(): Promise<{
  broadcasts: MailBroadcast[];
}> {
  return mailFetch('/broadcast/history', { cache: 'no-store' });
}
