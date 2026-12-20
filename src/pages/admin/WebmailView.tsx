import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BellOff,
  Bookmark,
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  Megaphone,
  Paperclip,
  PenSquare,
  RefreshCw,
  Search,
  Send,
  Star,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BrandMark } from '../../components/BrandMark';
import { AttachmentCards } from '../../components/mail/AttachmentCards';
import { BroadcastPanel } from '../../components/mail/BroadcastPanel';
import { CannedRepliesModal } from '../../components/mail/CannedRepliesModal';
import { ComposeMailModal } from '../../components/mail/ComposeMailModal';
import { MailTeamPanel } from '../../components/mail/MailTeamPanel';
import { SafeEmailBody } from '../../components/mail/SafeEmailBody';
import {
  deleteSentEmail,
  fetchMailSession,
  fetchMailThreadDetail,
  fetchMailThreads,
  fetchSentEmails,
  fileToMailAttachment,
  patchMailThread,
  removePushSubscriptionApi,
  saveMailDraft,
  savePushSubscriptionApi,
  sendMailReply,
  syncInboundMailMessage,
  type MailAttachmentUpload,
  type MailSessionInfo,
} from '../../lib/mailApi';
import {
  getActivePushSubscription,
  isWebPushSupported,
  subscribeBrowserWebPush,
  unsubscribeBrowserWebPush,
} from '../../lib/pwa';
import { buildMailAddress } from '../../shared/domains';
import type {
  CannedReply,
  MailFilter,
  MailMessage,
  MailSentRecord,
  MailTeamMember,
  MailThread,
} from '../../shared/mailTypes';

export type WebmailSection = 'inbox' | 'sent' | 'broadcast' | 'team';

interface WebmailViewProps {
  initialSection?: WebmailSection;
  layoutMode?: 'mobile' | 'desktop';
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

function formatShortTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function WebmailView({
  initialSection = 'inbox',
  layoutMode = 'desktop',
  onToast,
}: WebmailViewProps) {
  const [section, setSection] = useState<WebmailSection>(initialSection);
  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const [session, setSession] = useState<MailSessionInfo | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // Inbox state
  const [filter, setFilter] = useState<MailFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [threads, setThreads] = useState<MailThread[]>([]);
  const [counts, setCounts] = useState({ totalOpen: 0, unread: 0, stale: 0 });
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [teamMembers, setTeamMembers] = useState<MailTeamMember[]>([]);
  const [cannedReplies, setCannedReplies] = useState<CannedReply[]>([]);

  // Active thread state
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('thread');
  });
  const [activeThread, setActiveThread] = useState<MailThread | null>(null);
  const [messages, setMessages] = useState<MailMessage[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [syncingMsgId, setSyncingMsgId] = useState<string | null>(null);

  // Reply state
  const [replyFromPrefix, setReplyFromPrefix] = useState('support');
  const [replyBody, setReplyBody] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<MailAttachmentUpload[]>([]);
  const [sendingReply, setSendingReply] = useState(false);
  const [draftStatus, setDraftStatus] = useState('');
  const [draftHydratedFor, setDraftHydratedFor] = useState<string | null>(null);

  // Sent list state
  const [sentList, setSentList] = useState<MailSentRecord[]>([]);
  const [loadingSent, setLoadingSent] = useState(false);
  const [confirmDeleteSentId, setConfirmDeleteSentId] = useState<string | null>(null);

  // Modals & Push state
  const [composeOpen, setComposeOpen] = useState(false);
  const [cannedModalOpen, setCannedModalOpen] = useState(false);
  const [pushActive, setPushActive] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const loadSession = useCallback(async () => {
    setLoadingSession(true);
    setSessionError(null);
    try {
      const me = await fetchMailSession();
      setSession(me);
      setTeamMembers(me.teamMembers || []);
    } catch (err) {
      setSessionError(
        err instanceof Error ? err.message : 'Could not load webmail session.'
      );
    } finally {
      setLoadingSession(false);
    }
  }, []);

  const loadThreads = useCallback(async () => {
    setLoadingThreads(true);
    try {
      const res = await fetchMailThreads(filter, searchQuery);
      setThreads(res.threads || []);
      setCounts(res.counts || { totalOpen: 0, unread: 0, stale: 0 });
      setTeamMembers(res.teamMembers || []);
      setCannedReplies(res.cannedReplies || []);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not load inbox.',
        'err'
      );
    } finally {
      setLoadingThreads(false);
    }
  }, [filter, searchQuery, onToast]);

  const loadSent = useCallback(async () => {
    setLoadingSent(true);
    try {
      const res = await fetchSentEmails();
      setSentList(res.sent || []);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not load sent emails.',
        'err'
      );
    } finally {
      setLoadingSent(false);
    }
  }, [onToast]);

  const openThread = useCallback(
    async (threadId: string) => {
      setSelectedThreadId(threadId);
      setLoadingDetail(true);
      setDraftHydratedFor(null);
      setDraftStatus('');
      setReplyAttachments([]);
      try {
        const res = await fetchMailThreadDetail(threadId);
        setActiveThread(res.thread);
        setMessages(res.messages || []);
        setReplyBody(res.draft?.body || '');
        if (res.draft?.fromPrefix) {
          setReplyFromPrefix(res.draft.fromPrefix);
        }
        setDraftHydratedFor(threadId);
        // Mark read locally in list immediately
        setThreads((prev) =>
          prev.map((t) => (t.id === threadId ? { ...t, unread: false } : t))
        );
      } catch (err) {
        onToast(
          err instanceof Error ? err.message : 'Could not open thread.',
          'err'
        );
        setSelectedThreadId(null);
      } finally {
        setLoadingDetail(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      loadThreads();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [session, loadThreads]);

  useEffect(() => {
    if (!session || section !== 'sent') return;
    loadSent();
  }, [session, section, loadSent]);

  useEffect(() => {
    if (!session || !selectedThreadId) return;
    if (activeThread?.id !== selectedThreadId) {
      openThread(selectedThreadId);
    }
  }, [session, selectedThreadId, activeThread?.id, openThread]);

  // Check current browser Web Push status
  useEffect(() => {
    if (!isWebPushSupported()) return;
    getActivePushSubscription()
      .then((sub) => setPushActive(Boolean(sub)))
      .catch(() => {});
  }, []);

  // Draft auto-save per thread
  useEffect(() => {
    if (!activeThread || draftHydratedFor !== activeThread.id) return;
    if (!replyBody.trim()) return;
    const timer = window.setTimeout(() => {
      saveMailDraft(activeThread.id, {
        body: replyBody,
        fromPrefix: replyFromPrefix,
      })
        .then(() => setDraftStatus('Draft saved'))
        .catch(() => {});
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [activeThread, draftHydratedFor, replyBody, replyFromPrefix]);

  const handleTogglePush = async () => {
    if (!session) return;
    setPushBusy(true);
    try {
      if (pushActive) {
        const endpoint = await unsubscribeBrowserWebPush();
        if (endpoint) {
          await removePushSubscriptionApi(endpoint).catch(() => {});
        }
        setPushActive(false);
        onToast('Push alerts turned off on this device.', 'info');
      } else {
        const sub = await subscribeBrowserWebPush(session.vapidPublicKey);
        await savePushSubscriptionApi(sub);
        setPushActive(true);
        onToast('Push alerts enabled for new emails & assignments.', 'ok');
      }
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not update push notifications.',
        'err'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handlePatchThread = async (
    thread: MailThread,
    updates: {
      status?: 'open' | 'closed';
      unread?: boolean;
      starred?: boolean;
      assignedToEmail?: string | null;
    }
  ) => {
    try {
      const res = await patchMailThread(thread.id, updates);
      setThreads((prev) =>
        prev.map((t) => (t.id === thread.id ? res.thread : t))
      );
      if (activeThread?.id === thread.id) {
        setActiveThread(res.thread);
      }
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not update conversation.',
        'err'
      );
    }
  };

  const handleSyncMessageBody = async (msgId: string) => {
    setSyncingMsgId(msgId);
    try {
      const res = await syncInboundMailMessage(msgId);
      setMessages((prev) =>
        prev.map((item) => (item.id === msgId ? res.message : item))
      );
      if (res.thread) {
        setActiveThread((prev) => (prev ? { ...prev, ...res.thread } : res.thread!));
        setThreads((prev) =>
          prev.map((t) => (t.id === res.thread!.id ? { ...t, ...res.thread } : t))
        );
      }
      if (res.message.textBody || res.message.htmlBody) {
        onToast('Message content loaded from Resend.', 'ok');
      } else {
        onToast('Synced with Resend, but this message has no body content.', 'info');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not reload message body from Resend.';
      setMessages((prev) =>
        prev.map((item) =>
          item.id === msgId ? { ...item, bodyFetchError: msg } : item
        )
      );
      onToast(msg, 'err');
    } finally {
      setSyncingMsgId(null);
    }
  };

  const handleReplyAttach = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const next: MailAttachmentUpload[] = [];
      for (const f of Array.from(files).slice(0, 6 - replyAttachments.length)) {
        next.push(await fileToMailAttachment(f));
      }
      setReplyAttachments((prev) => [...prev, ...next].slice(0, 6));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Attachment error.', 'err');
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyBody.trim()) return;
    setSendingReply(true);
    try {
      const res = await sendMailReply(activeThread.id, {
        body: replyBody.trim(),
        fromPrefix: replyFromPrefix,
        attachments: replyAttachments,
      });
      setMessages((prev) => [...prev, res.message]);
      setActiveThread(res.thread);
      setThreads((prev) =>
        prev.map((t) => (t.id === res.thread.id ? res.thread : t))
      );
      setReplyBody('');
      setReplyAttachments([]);
      setDraftStatus('');
      onToast('Reply sent.', 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send reply.', 'err');
    } finally {
      setSendingReply(false);
    }
  };

  const handleDeleteSent = async (id: string) => {
    if (confirmDeleteSentId !== id) {
      setConfirmDeleteSentId(id);
      return;
    }
    try {
      await deleteSentEmail(id);
      setSentList((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteSentId(null);
      onToast('Sent log entry deleted.', 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete entry.', 'err');
    }
  };

  const assigneeOptions = useMemo(() => {
    if (!session) return [];
    const list: Array<{ email: string; label: string }> = [
      { email: session.email, label: `${session.name || 'Owner'} (Me)` },
    ];
    for (const m of teamMembers) {
      if (!m.active) continue;
      if (m.email.toLowerCase() === session.email.toLowerCase()) continue;
      list.push({ email: m.email, label: `${m.name} (${m.email})` });
    }
    return list;
  }, [session, teamMembers]);

  if (loadingSession) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#9AA0B2]">
        <Loader2 size={18} className="animate-spin text-[#D8B467]" />
        <span>Loading webmail…</span>
      </div>
    );
  }

  if (sessionError || !session) {
    return (
      <div className="rounded-2xl border border-[#D6453D]/40 bg-[#181216] p-5 text-sm text-[#F2766B]">
        <p className="font-bold">Could not open webmail</p>
        <p className="mt-1 text-xs text-[#E5E2DC]">
          {sessionError || 'Authentication failed.'}
        </p>
      </div>
    );
  }

  const isSplitDesktop = layoutMode === 'desktop';
  const showListPane = isSplitDesktop ? true : !selectedThreadId;
  const showDetailPane = isSplitDesktop ? true : Boolean(selectedThreadId);

  return (
    <div className="min-w-0 max-w-full space-y-4 text-[#F4F2ED]">
      {/* Dark Luxury Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#252A38] bg-[#12151E] p-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSection('inbox')}
            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              section === 'inbox'
                ? 'bg-[#D8B467] text-[#0F1117]'
                : 'bg-transparent text-[#B7BAC6] hover:bg-[#191D28]'
            }`}
          >
            <Inbox size={14} />
            <span>Inbox</span>
            {counts.unread > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  section === 'inbox'
                    ? 'bg-[#0F1117] text-[#D8B467]'
                    : 'bg-[#D8B467] text-[#0F1117]'
                }`}
              >
                {counts.unread}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSection('sent')}
            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              section === 'sent'
                ? 'bg-[#D8B467] text-[#0F1117]'
                : 'bg-transparent text-[#B7BAC6] hover:bg-[#191D28]'
            }`}
          >
            <Send size={14} />
            <span>Sent</span>
          </button>

          {session.isOwner && (
            <>
              <button
                type="button"
                onClick={() => setSection('broadcast')}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                  section === 'broadcast'
                    ? 'bg-[#D8B467] text-[#0F1117]'
                    : 'bg-transparent text-[#B7BAC6] hover:bg-[#191D28]'
                }`}
              >
                <Megaphone size={14} />
                <span>Broadcast</span>
              </button>

              <button
                type="button"
                onClick={() => setSection('team')}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                  section === 'team'
                    ? 'bg-[#D8B467] text-[#0F1117]'
                    : 'bg-transparent text-[#B7BAC6] hover:bg-[#191D28]'
                }`}
              >
                <Users size={14} />
                <span>Team</span>
              </button>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isWebPushSupported() && (
            <button
              type="button"
              disabled={pushBusy}
              onClick={handleTogglePush}
              title={
                pushActive
                  ? 'Push notifications active'
                  : 'Enable push notifications'
              }
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                pushActive
                  ? 'border-[#2E9E6B]/50 bg-[#2E9E6B]/15 text-[#5BD39C]'
                  : 'border-[#2C3140] bg-[#0D1017] text-[#B7BAC6] hover:border-[#D8B467]'
              }`}
            >
              {pushBusy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : pushActive ? (
                <Bell size={14} />
              ) : (
                <BellOff size={14} />
              )}
              <span className="hidden sm:inline">
                {pushActive ? 'Alerts On' : 'Enable Alerts'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setComposeOpen(true)}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#D8B467] px-3.5 py-2 text-xs font-extrabold text-[#0F1117]"
          >
            <PenSquare size={14} />
            <span>Compose</span>
          </button>
        </div>
      </div>

      {/* SECTION: INBOX */}
      {section === 'inbox' && (
        <div
          className={`grid min-w-0 gap-4 ${
            isSplitDesktop ? 'lg:grid-cols-[360px_minmax(0,1fr)]' : 'grid-cols-1'
          }`}
        >
          {/* Left Pane: Search, Filters & Thread List */}
          <div
            className={`min-w-0 flex-col space-y-3 rounded-2xl border border-[#252A38] bg-[#12151E] p-3 ${
              showListPane ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search
                  size={15}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#7E869B]"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search sender, subject…"
                  className="min-h-[42px] w-full rounded-xl border border-[#282D3B] bg-[#0D1017] py-2 pr-3 pl-9 text-sm text-[#F4F2ED] placeholder-[#656C80]"
                />
              </div>

              <button
                type="button"
                aria-label="Refresh inbox"
                disabled={loadingThreads}
                onClick={loadThreads}
                className="grid h-[42px] w-[42px] shrink-0 cursor-pointer place-items-center rounded-xl border border-[#282D3B] bg-[#0D1017] text-[#E5E2DC] hover:border-[#D8B467]"
              >
                <RefreshCw
                  size={15}
                  className={loadingThreads ? 'animate-spin' : ''}
                />
              </button>
            </div>

            {/* Filter Chips */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'open', label: `Open (${counts.totalOpen})` },
                  { id: 'closed', label: 'Closed' },
                  { id: 'assigned_to_me', label: 'Assigned to me' },
                  { id: 'starred', label: 'Starred' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`min-h-[34px] shrink-0 cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    filter === f.id
                      ? 'border-[#D8B467] bg-[#D8B467]/15 text-[#D8B467]'
                      : 'border-[#252A38] bg-[#0D1017] text-[#9AA0B2] hover:text-[#F4F2ED]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Thread List */}
            <div className="max-h-[68vh] space-y-2 overflow-y-auto pr-0.5">
              {loadingThreads && threads.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#9AA0B2]">
                  <Loader2 size={15} className="animate-spin" />
                  <span>Loading conversations…</span>
                </div>
              ) : threads.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#282D3B] p-6 text-center text-xs text-[#8E95A8]">
                  <Mail size={22} className="mx-auto mb-2 opacity-60" />
                  <p>No emails match this filter.</p>
                </div>
              ) : (
                threads.map((t) => {
                  const isSelected = selectedThreadId === t.id;
                  return (
                    <div
                      key={t.id}
                      onClick={() => openThread(t.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openThread(t.id);
                        }
                      }}
                      className={`cursor-pointer rounded-xl border p-3 transition ${
                        isSelected
                          ? 'border-[#D8B467] bg-[#191D28]'
                          : 'border-[#232836] bg-[#0D1017] hover:border-[#363D52]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {t.unread && (
                            <span
                              aria-label="Unread"
                              className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#D8B467]"
                            />
                          )}
                          <span
                            className={`truncate text-xs ${
                              t.unread
                                ? 'font-extrabold text-[#F4F2ED]'
                                : 'font-semibold text-[#D6D3CD]'
                            }`}
                          >
                            {t.customerName || t.customerEmail}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[11px] text-[#8E95A8]">
                            {formatShortTime(t.lastMessageAt)}
                          </span>
                          <button
                            type="button"
                            aria-label={t.starred ? 'Unstar thread' : 'Star thread'}
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePatchThread(t, { starred: !t.starred });
                            }}
                            className="grid h-7 w-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-[#8E95A8] hover:text-[#D8B467]"
                          >
                            <Star
                              size={14}
                              className={
                                t.starred
                                  ? 'fill-[#D8B467] text-[#D8B467]'
                                  : ''
                              }
                            />
                          </button>
                        </div>
                      </div>

                      <p
                        className={`mt-1 truncate text-sm ${
                          t.unread
                            ? 'font-bold text-[#F4F2ED]'
                            : 'font-medium text-[#E5E2DC]'
                        }`}
                      >
                        {t.subject}
                      </p>

                      <p className="mt-0.5 line-clamp-2 text-xs text-[#8E95A8]">
                        {t.snippet}
                      </p>

                      {(t.stale || t.status === 'closed' || t.assignedToName) && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {t.stale && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#E69E3B]/40 bg-[#E69E3B]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#F6BD68]">
                              <Clock size={10} />
                              <span>48h+ awaiting reply</span>
                            </span>
                          )}
                          {t.status === 'closed' && (
                            <span className="rounded-md border border-[#343A4C] bg-[#181C27] px-1.5 py-0.5 text-[10px] font-semibold text-[#9AA0B2]">
                              Closed
                            </span>
                          )}
                          {t.assignedToName && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#2C3140] bg-[#141822] px-1.5 py-0.5 text-[10px] font-semibold text-[#B7BAC6]">
                              <UserCheck size={10} />
                              <span>{t.assignedToName}</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Thread Reader + Reply Composer */}
          <div
            className={`min-w-0 flex-col rounded-2xl border border-[#252A38] bg-[#12151E] ${
              showDetailPane ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!selectedThreadId ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-[#8E95A8]">
                <MailOpen size={28} className="mb-2 opacity-50" />
                <p className="text-sm font-semibold text-[#C8C5BE]">
                  Select a conversation
                </p>
                <p className="mt-1">
                  Pick a thread on the left or compose a new email.
                </p>
              </div>
            ) : loadingDetail ? (
              <div className="flex flex-1 items-center justify-center gap-2 py-16 text-xs text-[#9AA0B2]">
                <Loader2 size={18} className="animate-spin text-[#D8B467]" />
                <span>Opening conversation…</span>
              </div>
            ) : activeThread ? (
              <>
                {/* Thread Header */}
                <div className="space-y-3 border-b border-[#252A38] p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedThreadId(null);
                        setActiveThread(null);
                      }}
                      className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#2C3140] bg-[#0D1017] px-3 py-1.5 text-xs font-bold text-[#F4F2ED] ${
                        isSplitDesktop ? 'lg:hidden' : ''
                      }`}
                    >
                      <ArrowLeft size={14} />
                      <span>Inbox</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                      <button
                        type="button"
                        onClick={() =>
                          handlePatchThread(activeThread, {
                            status:
                              activeThread.status === 'open' ? 'closed' : 'open',
                          })
                        }
                        className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold ${
                          activeThread.status === 'open'
                            ? 'border-[#2E9E6B]/50 bg-[#2E9E6B]/15 text-[#5BD39C]'
                            : 'border-[#3A4154] bg-[#181C27] text-[#B7BAC6]'
                        }`}
                      >
                        <CheckCircle2 size={13} />
                        <span>
                          {activeThread.status === 'open'
                            ? 'Close thread'
                            : 'Reopen thread'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handlePatchThread(activeThread, { unread: true })
                        }
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#2C3140] bg-[#0D1017] px-3 py-1.5 text-xs font-semibold text-[#B7BAC6]"
                      >
                        <Mail size={13} />
                        <span>Mark unread</span>
                      </button>

                      <button
                        type="button"
                        aria-label="Star conversation"
                        onClick={() =>
                          handlePatchThread(activeThread, {
                            starred: !activeThread.starred,
                          })
                        }
                        className="grid h-[38px] w-[38px] cursor-pointer place-items-center rounded-lg border border-[#2C3140] bg-[#0D1017] text-[#8E95A8]"
                      >
                        <Star
                          size={15}
                          className={
                            activeThread.starred
                              ? 'fill-[#D8B467] text-[#D8B467]'
                              : ''
                          }
                        />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h2 className="m-0 break-words font-display text-lg font-extrabold text-[#F4F2ED]">
                        {activeThread.subject}
                      </h2>
                      <p className="truncate text-xs text-[#9AA0B2]">
                        {activeThread.customerName
                          ? `${activeThread.customerName} <${activeThread.customerEmail}>`
                          : activeThread.customerEmail}
                      </p>
                    </div>

                    <select
                      aria-label="Assign thread"
                      value={activeThread.assignedToEmail || ''}
                      onChange={(e) =>
                        handlePatchThread(activeThread, {
                          assignedToEmail: e.target.value || null,
                        })
                      }
                      className="min-h-[38px] max-w-full rounded-lg border border-[#282D3B] bg-[#0D1017] px-2.5 py-1.5 text-xs font-semibold text-[#E5E2DC] sm:w-52"
                    >
                      <option value="">Unassigned</option>
                      {assigneeOptions.map((opt) => (
                        <option key={opt.email} value={opt.email}>
                          Assign: {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Messages History */}
                <div className="max-h-[54vh] space-y-3 overflow-y-auto p-3.5 sm:p-4">
                  {messages.map((m) => {
                    const isOutbound = m.direction === 'outbound';
                    return (
                      <article
                        key={m.id}
                        className={`min-w-0 rounded-xl border p-3.5 ${
                          isOutbound
                            ? 'border-[#D8B467]/30 bg-[#181A20]'
                            : 'border-[#252A38] bg-[#0D1017]'
                        }`}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#222634] pb-2 text-xs">
                          <div className="flex min-w-0 items-center gap-2.5">
                            {isOutbound ? (
                              <BrandMark className="h-7 w-7" />
                            ) : (
                              <span
                                aria-hidden="true"
                                className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[#343B4E] bg-[#181C28] text-[11px] font-bold text-[#E5E2DC]"
                              >
                                {(m.fromName || m.from || '?')
                                  .trim()
                                  .charAt(0)
                                  .toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <span
                                className={`font-bold ${
                                  isOutbound ? 'text-[#D8B467]' : 'text-[#F4F2ED]'
                                }`}
                              >
                                {m.fromName || m.from}
                              </span>
                              <span className="ml-1.5 break-all text-[11px] text-[#8E95A8]">
                                {m.from}
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] text-[#8E95A8]">
                            {new Date(m.createdAt).toLocaleString()}
                          </span>
                        </div>

                        <SafeEmailBody
                          textBody={m.textBody}
                          htmlBody={m.htmlBody}
                        />
                        {!isOutbound && m.resendEmailId && !m.textBody && !m.htmlBody && (
                          <div className="mt-3 flex flex-col gap-2 rounded-lg border border-[#E69E3B]/35 bg-[#E69E3B]/10 p-3 text-xs text-[#F3D19B] sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 items-start gap-2">
                              <AlertCircle size={15} className="mt-0.5 shrink-0 text-[#F6BD68]" />
                              <p className="m-0 leading-relaxed break-words">
                                {m.bodyFetchError ||
                                  'Message content could not be read from Resend yet. Make sure your Resend API key has Full access in Admin → API Keys, then reload.'}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={syncingMsgId === m.id}
                              onClick={() => handleSyncMessageBody(m.id)}
                              className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#D8B467]/50 bg-[#1B1E28] px-3 py-1.5 text-xs font-bold text-[#D8B467] hover:bg-[#232734] disabled:opacity-60"
                            >
                              {syncingMsgId === m.id ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <RefreshCw size={13} />
                              )}
                              <span>
                                {syncingMsgId === m.id ? 'Reloading…' : 'Reload message'}
                              </span>
                            </button>
                          </div>
                        )}
                        <AttachmentCards
                          messageId={m.id}
                          attachments={m.attachments || []}
                        />
                      </article>
                    );
                  })}
                </div>

                {/* Reply Composer */}
                <form
                  onSubmit={handleSendReply}
                  className="space-y-3 border-t border-[#252A38] bg-[#0E1118] p-3.5 sm:p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Reply from alias"
                        value={replyFromPrefix}
                        onChange={(e) => setReplyFromPrefix(e.target.value)}
                        className="min-h-[38px] rounded-lg border border-[#282D3B] bg-[#12151E] px-2.5 py-1.5 text-xs font-semibold text-[#E5E2DC]"
                      >
                        {(session.fromPrefixes || ['support']).map((p) => (
                          <option key={p} value={p}>
                            From: {buildMailAddress(p)}
                          </option>
                        ))}
                      </select>

                      {cannedReplies.length > 0 && (
                        <select
                          aria-label="Insert canned reply"
                          value=""
                          onChange={(e) => {
                            const found = cannedReplies.find(
                              (c) => c.id === e.target.value
                            );
                            if (found) {
                              setReplyBody((prev) =>
                                prev.trim()
                                  ? `${prev.trim()}\n\n${found.body}`
                                  : found.body
                              );
                            }
                          }}
                          className="min-h-[38px] max-w-[180px] rounded-lg border border-[#282D3B] bg-[#12151E] px-2.5 py-1.5 text-xs font-semibold text-[#D8B467]"
                        >
                          <option value="">Insert template…</option>
                          {cannedReplies.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => setCannedModalOpen(true)}
                        className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg border border-[#282D3B] bg-[#12151E] px-2.5 py-1.5 text-xs font-semibold text-[#B7BAC6] hover:border-[#D8B467]"
                      >
                        <Bookmark size={12} />
                        <span>Templates</span>
                      </button>
                    </div>

                    {draftStatus && (
                      <span className="text-[11px] text-[#8E95A8]">
                        {draftStatus}
                      </span>
                    )}
                  </div>

                  <textarea
                    rows={4}
                    required
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={`Reply to ${activeThread.customerEmail}…`}
                    className="w-full rounded-xl border border-[#282D3B] bg-[#12151E] px-3 py-2.5 text-sm leading-relaxed text-[#F4F2ED] placeholder-[#656C80]"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#2C3140] bg-[#12151E] px-3 py-2 text-xs font-semibold text-[#E5E2DC] hover:border-[#D8B467]">
                        <Paperclip size={14} />
                        <span>Attach</span>
                        <input
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            handleReplyAttach(e.target.files);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      {replyAttachments.map((att, idx) => (
                        <span
                          key={`${att.filename}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3140] bg-[#181C27] px-2.5 py-1 text-xs text-[#E5E2DC]"
                        >
                          <span className="max-w-[120px] truncate">
                            {att.filename}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${att.filename}`}
                            onClick={() =>
                              setReplyAttachments((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="cursor-pointer border-0 bg-transparent p-0 text-[#9AA0B2]"
                          >
                            <X size={13} />
                          </button>
                        </span>
                      ))}
                    </div>

                    <button
                      type="submit"
                      disabled={sendingReply || !replyBody.trim()}
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#D8B467] px-5 py-2 text-xs font-extrabold text-[#0F1117] disabled:opacity-50"
                    >
                      {sendingReply ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Send size={14} />
                      )}
                      <span>Send Reply</span>
                    </button>
                  </div>
                </form>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* SECTION: SENT */}
      {section === 'sent' && (
        <section className="rounded-2xl border border-[#252A38] bg-[#12151E] p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="m-0 font-display text-lg font-extrabold text-[#F4F2ED]">
                Sent Emails
              </h2>
              <p className="text-xs text-[#9AA0B2]">
                Delivery & open tracking for replies, broadcasts, and order receipts.
              </p>
            </div>
            <button
              type="button"
              onClick={loadSent}
              disabled={loadingSent}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#2C3140] bg-[#0D1017] px-3 py-1.5 text-xs font-semibold text-[#E5E2DC]"
            >
              <RefreshCw
                size={13}
                className={loadingSent ? 'animate-spin' : ''}
              />
              <span>Refresh</span>
            </button>
          </div>

          {loadingSent && sentList.length === 0 ? (
            <div className="flex items-center gap-2 py-8 text-xs text-[#9AA0B2]">
              <Loader2 size={16} className="animate-spin" />
              <span>Loading sent log…</span>
            </div>
          ) : sentList.length === 0 ? (
            <p className="py-6 text-xs text-[#8E95A8]">No sent emails logged yet.</p>
          ) : (
            <div className="space-y-2.5">
              {sentList.map((item) => {
                const isOpened = item.openCount > 0 || item.status === 'opened';
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#242937] bg-[#0D1017] p-3.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#F4F2ED]">
                          {item.subject}
                        </p>
                        <p className="truncate text-xs text-[#9AA0B2]">
                          To: {item.to.join(', ')} ·{' '}
                          <span className="capitalize">
                            {item.kind.replace('_', ' ')}
                          </span>
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                            isOpened
                              ? 'border-[#D8B467]/50 bg-[#D8B467]/15 text-[#E8C87A]'
                              : item.status === 'delivered'
                              ? 'border-[#2E9E6B]/40 bg-[#2E9E6B]/15 text-[#5BD39C]'
                              : item.status === 'bounced' ||
                                item.status === 'complained' ||
                                item.status === 'failed'
                              ? 'border-[#D6453D]/40 bg-[#D6453D]/15 text-[#F2766B]'
                              : 'border-[#343A4C] bg-[#181C27] text-[#B7BAC6]'
                          }`}
                        >
                          {isOpened
                            ? `Opened (${item.openCount}×)`
                            : item.status === 'delivered'
                            ? 'Delivered · Not opened yet'
                            : item.status === 'bounced'
                            ? 'Bounced'
                            : 'Sent'}
                        </span>

                        <button
                          type="button"
                          aria-label="Delete sent entry"
                          onClick={() => handleDeleteSent(item.id)}
                          onBlur={() => setConfirmDeleteSentId(null)}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-[#2C3140] bg-transparent px-2 text-xs text-[#9AA0B2] hover:border-[#D6453D] hover:text-[#F2766B]"
                        >
                          <Trash2 size={13} />
                          {confirmDeleteSentId === item.id && (
                            <span className="text-[11px] font-bold">Tap</span>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8E95A8]">
                      <span>Sent {new Date(item.createdAt).toLocaleString()}</span>
                      {item.openedAt && (
                        <span className="text-[#D8B467]">
                          Opened {new Date(item.openedAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION: BROADCAST (Owner only) */}
      {section === 'broadcast' && session.isOwner && (
        <BroadcastPanel
          storeName={session.storeName}
          adminEmail={session.email}
          adminName={session.name}
          fromPrefixes={session.fromPrefixes || ['hello', 'support']}
          onToast={onToast}
        />
      )}

      {/* SECTION: TEAM (Owner only) */}
      {section === 'team' && session.isOwner && (
        <MailTeamPanel
          teamMembers={teamMembers}
          onChange={setTeamMembers}
          onToast={onToast}
        />
      )}

      <ComposeMailModal
        open={composeOpen}
        fromPrefixes={session.fromPrefixes || ['support']}
        onClose={() => setComposeOpen(false)}
        onSent={(thr) => {
          setSection('inbox');
          setThreads((prev) => [thr, ...prev]);
          openThread(thr.id);
        }}
        onToast={onToast}
      />

      <CannedRepliesModal
        open={cannedModalOpen}
        replies={cannedReplies}
        onChange={setCannedReplies}
        onInsert={
          activeThread
            ? (text) =>
                setReplyBody((prev) =>
                  prev.trim() ? `${prev.trim()}\n\n${text}` : text
                )
            : undefined
        }
        onClose={() => setCannedModalOpen(false)}
        onToast={onToast}
      />
    </div>
  );
}
