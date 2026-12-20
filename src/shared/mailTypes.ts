export type MailThreadStatus = 'open' | 'closed';

export type MailFilter = 'all' | 'open' | 'closed' | 'assigned_to_me' | 'starred';

export interface MailAttachmentMeta {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  resendAttachmentId?: string;
  downloadUrl?: string;
  contentId?: string;
  inlineDataUrl?: string;
  isImage?: boolean;
}

export interface MailMessage {
  id: string;
  threadId: string;
  direction: 'inbound' | 'outbound';
  from: string;
  fromName?: string;
  to: string[];
  cc?: string[];
  subject: string;
  textBody: string;
  htmlBody?: string;
  rfcMessageId?: string;
  inReplyTo?: string;
  references?: string[];
  resendEmailId?: string;
  bodyFetchError?: string;
  attachments: MailAttachmentMeta[];
  sentByEmail?: string;
  createdAt: number;
}

export interface MailThread {
  id: string;
  subject: string;
  snippet: string;
  customerEmail: string;
  customerName?: string;
  status: MailThreadStatus;
  unread: boolean;
  starred: boolean;
  assignedToEmail?: string | null;
  assignedToName?: string | null;
  messageCount: number;
  lastDirection: 'inbound' | 'outbound';
  lastCustomerMessageAt?: number;
  lastMessageAt: number;
  lastRfcMessageId?: string;
  rfcReferences?: string[];
  stale?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CannedReply {
  id: string;
  title: string;
  shortcut?: string;
  body: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface MailDraft {
  id: string;
  threadId: string;
  to?: string;
  subject?: string;
  fromPrefix?: string;
  body: string;
  updatedBy: string;
  updatedAt: number;
}

export type SentDeliveryStatus =
  | 'sent'
  | 'delivered'
  | 'opened'
  | 'bounced'
  | 'complained'
  | 'failed';

export interface MailSentRecord {
  id: string;
  resendEmailId: string;
  from: string;
  to: string[];
  subject: string;
  snippet: string;
  kind:
    | 'reply'
    | 'compose'
    | 'broadcast'
    | 'order_confirmation'
    | 'review_followup'
    | 'welcome'
    | 'other';
  threadId?: string | null;
  broadcastId?: string | null;
  orderNo?: string | null;
  status: SentDeliveryStatus;
  openCount: number;
  deliveredAt?: number | null;
  openedAt?: number | null;
  sentByEmail?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MailSubscriber {
  id: string;
  email: string;
  name?: string;
  active: boolean;
  source: 'footer' | 'checkout' | 'admin';
  createdAt: number;
  updatedAt: number;
}

export interface MailTeamMember {
  id: string;
  email: string;
  name: string;
  role: 'owner' | 'team';
  active: boolean;
  invitedBy: string;
  createdAt: number;
  updatedAt: number;
}

export type BroadcastAudienceType = 'all' | 'active_orders' | 'custom';

export interface MailBroadcast {
  id: string;
  subject: string;
  bodyText: string;
  audienceType: BroadcastAudienceType;
  customEmails?: string[];
  fromAddress: string;
  attachmentNames?: string[];
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  openedCount: number;
  status: 'completed' | 'partial' | 'failed';
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface PushSubscriptionRecord {
  id: string;
  email: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
  host?: string;
  createdAt: number;
  updatedAt: number;
}
