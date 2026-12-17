import {
  Check,
  Eye,
  Loader2,
  Mail,
  Paperclip,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  countBroadcastAudienceApi,
  fetchBroadcastHistoryApi,
  fileToMailAttachment,
  sendBroadcastApi,
  sendTestBroadcastApi,
  type MailAttachmentUpload,
} from '../../lib/mailApi';
import { buildMailAddress } from '../../shared/domains';
import type { BroadcastAudienceType, MailBroadcast } from '../../shared/mailTypes';

interface BroadcastPanelProps {
  storeName: string;
  adminEmail: string;
  adminName: string;
  fromPrefixes: string[];
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export function BroadcastPanel({
  storeName,
  adminEmail,
  adminName,
  fromPrefixes,
  onToast,
}: BroadcastPanelProps) {
  const [audienceType, setAudienceType] = useState<BroadcastAudienceType>('all');
  const [customEmailsRaw, setCustomEmailsRaw] = useState('');
  const [fromPrefix, setFromPrefix] = useState('hello');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState(
    'Hi {firstName},\n\nWe just dropped fresh arrivals at Silv Wears.\n\nReply to this email if you need any sizing help.'
  );
  const [attachments, setAttachments] = useState<MailAttachmentUpload[]>([]);

  const [countLoading, setCountLoading] = useState(false);
  const [audienceCount, setAudienceCount] = useState<number>(0);
  const [excludedUnsub, setExcludedUnsub] = useState<number>(0);

  const [showPreview, setShowPreview] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [sendingAll, setSendingAll] = useState(false);

  const [history, setHistory] = useState<MailBroadcast[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const parsedCustomEmails = useMemo(() => {
    return customEmailsRaw
      .split(/[\n,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
  }, [customEmailsRaw]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await fetchBroadcastHistoryApi();
      setHistory(res.broadcasts || []);
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not load broadcast history.',
        'err'
      );
    } finally {
      setLoadingHistory(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setCountLoading(true);
      try {
        const res = await countBroadcastAudienceApi({
          audienceType,
          customEmails: parsedCustomEmails,
        });
        if (!active) return;
        setAudienceCount(res.count);
        setExcludedUnsub(res.excludedUnsubscribed);
      } catch {
        if (active) setAudienceCount(0);
      } finally {
        if (active) setCountLoading(false);
      }
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [audienceType, parsedCustomEmails]);

  const handleAttach = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const next: MailAttachmentUpload[] = [];
      for (const f of Array.from(files).slice(0, 4 - attachments.length)) {
        next.push(await fileToMailAttachment(f));
      }
      setAttachments((prev) => [...prev, ...next].slice(0, 4));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Attachment error.', 'err');
    }
  };

  const handleSendTest = async () => {
    if (!subject.trim() || !bodyText.trim()) {
      onToast('Enter both a subject and message body first.', 'err');
      return;
    }
    setSendingTest(true);
    try {
      const res = await sendTestBroadcastApi({
        subject: subject.trim(),
        bodyText: bodyText.trim(),
        fromPrefix,
        audienceType,
        customEmails: parsedCustomEmails,
        attachments,
      });
      onToast(`Test email sent to ${res.sentTo}`, 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send test.', 'err');
    } finally {
      setSendingTest(false);
    }
  };

  const handleSendBroadcast = async () => {
    if (!subject.trim() || !bodyText.trim()) {
      onToast('Subject and message body are required.', 'err');
      return;
    }
    if (audienceCount <= 0) {
      onToast('No eligible recipients in this audience.', 'err');
      return;
    }
    if (!confirmStep) {
      setConfirmStep(true);
      return;
    }

    setSendingAll(true);
    try {
      const res = await sendBroadcastApi({
        subject: subject.trim(),
        bodyText: bodyText.trim(),
        fromPrefix,
        audienceType,
        customEmails: parsedCustomEmails,
        attachments,
      });
      setConfirmStep(false);
      onToast(
        `Broadcast sent to ${res.broadcast.sentCount} recipient(s)${
          res.broadcast.failedCount > 0 ? ` (${res.broadcast.failedCount} failed)` : ''
        }.`,
        res.broadcast.sentCount > 0 ? 'ok' : 'err'
      );
      setHistory((prev) => [res.broadcast, ...prev]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Broadcast send failed.', 'err');
    } finally {
      setSendingAll(false);
    }
  };

  const previewFirstName = adminName?.split(/\s+/)[0] || 'Valued Guest';
  const renderedPreviewText = useMemo(() => {
    if (/\{\{\s*firstName\s*\}\}|\{\s*firstName\s*\}/i.test(bodyText)) {
      return bodyText.replace(
        /\{\{\s*firstName\s*\}\}|\{\s*firstName\s*\}/gi,
        previewFirstName
      );
    }
    return `Hi ${previewFirstName},\n\n${bodyText}`;
  }, [bodyText, previewFirstName]);

  return (
    <div className="min-w-0 space-y-5">
      {/* Composer Card */}
      <section className="rounded-2xl border border-[#252A38] bg-[#12151E] p-4 text-[#F4F2ED] sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#F4F2ED]">
              Customer Broadcast
            </h2>
            <p className="text-xs text-[#9AA0B2]">
              Personalizes <code className="text-[#D8B467]">{'{firstName}'}</code> and includes one-click unsubscribe automatically.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-[#2C3140] bg-[#0D1017] px-3 py-2 text-xs">
            <Users size={14} className="text-[#D8B467]" />
            {countLoading ? (
              <span className="text-[#9AA0B2]">Counting…</span>
            ) : (
              <span>
                <b className="text-[#F4F2ED]">{audienceCount}</b>{' '}
                <span className="text-[#9AA0B2]">
                  {audienceCount === 1 ? 'recipient' : 'recipients'}
                </span>
              </span>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {/* Audience Picker */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[#9AA0B2]">
              Audience
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { id: 'all', label: 'Customers & subscribers', desc: 'Past orders + footer signups' },
                { id: 'active_orders', label: 'Active orders', desc: 'Paid or packed now' },
                { id: 'custom', label: 'Custom list', desc: 'Paste email addresses' },
              ].map((opt) => {
                const selected = audienceType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setAudienceType(opt.id as BroadcastAudienceType);
                      setConfirmStep(false);
                    }}
                    className={`flex min-h-[48px] cursor-pointer flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition ${
                      selected
                        ? 'border-[#D8B467] bg-[#D8B467]/12 text-[#F4F2ED]'
                        : 'border-[#282D3B] bg-[#0D1017] text-[#B7BAC6] hover:border-[#3A4154]'
                    }`}
                  >
                    <span className="text-xs font-bold">{opt.label}</span>
                    <span className="text-[11px] text-[#8E95A8]">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
            {excludedUnsub > 0 && (
              <p className="mt-1.5 text-[11px] text-[#8E95A8]">
                {excludedUnsub} unsubscribed email{excludedUnsub === 1 ? '' : 's'} excluded automatically.
              </p>
            )}
          </div>

          {audienceType === 'custom' && (
            <label className="block text-xs font-semibold text-[#9AA0B2]">
              Recipient emails (comma or line separated)
              <textarea
                rows={3}
                value={customEmailsRaw}
                onChange={(e) => {
                  setCustomEmailsRaw(e.target.value);
                  setConfirmStep(false);
                }}
                placeholder="customer@example.com, guest@example.com"
                className="mt-1.5 w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2.5 text-sm text-[#F4F2ED] placeholder-[#656C80]"
              />
            </label>
          )}

          {/* From + Subject */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-[#9AA0B2]">
              From address
              <select
                value={fromPrefix}
                onChange={(e) => setFromPrefix(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2 text-sm text-[#F4F2ED]"
              >
                {fromPrefixes.map((p) => (
                  <option key={p} value={p}>
                    {buildMailAddress(p)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-[#9AA0B2] sm:col-span-2">
              Subject
              <input
                type="text"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setConfirmStep(false);
                }}
                placeholder="New Capsule Drop · Limited Pieces"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2 text-sm text-[#F4F2ED] placeholder-[#656C80]"
              />
            </label>
          </div>

          {/* Message Body */}
          <label className="block text-xs font-semibold text-[#9AA0B2]">
            Message
            <textarea
              rows={7}
              value={bodyText}
              onChange={(e) => {
                setBodyText(e.target.value);
                setConfirmStep(false);
              }}
              className="mt-1.5 w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2.5 text-sm leading-relaxed text-[#F4F2ED]"
            />
          </label>

          {/* Attachments */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#2C3140] bg-[#0D1017] px-3 py-2 text-xs font-semibold text-[#E5E2DC] hover:border-[#D8B467]">
              <Paperclip size={14} />
              <span>Attach files</span>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleAttach(e.target.files);
                  e.currentTarget.value = '';
                }}
              />
            </label>

            {attachments.map((att, idx) => (
              <span
                key={`${att.filename}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3140] bg-[#181C27] px-2.5 py-1.5 text-xs text-[#E5E2DC]"
              >
                <span className="max-w-[140px] truncate">{att.filename}</span>
                <button
                  type="button"
                  aria-label={`Remove ${att.filename}`}
                  onClick={() =>
                    setAttachments((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="cursor-pointer border-0 bg-transparent p-0 text-[#9AA0B2] hover:text-[#F4F2ED]"
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>

          {/* Action Bar */}
          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => setShowPreview(true)}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#2C3140] bg-[#0D1017] px-4 py-2.5 text-xs font-bold text-[#F4F2ED] hover:border-[#D8B467]"
            >
              <Eye size={14} />
              <span>Preview Email</span>
            </button>

            <button
              type="button"
              disabled={sendingTest || sendingAll}
              onClick={handleSendTest}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#2C3140] bg-[#171B26] px-4 py-2.5 text-xs font-bold text-[#F4F2ED] hover:border-[#D8B467] disabled:opacity-60"
            >
              {sendingTest ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Mail size={14} />
              )}
              <span>Send Test to Me ({adminEmail.split('@')[0]})</span>
            </button>

            {confirmStep ? (
              <div className="flex flex-1 flex-wrap items-center gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmStep(false)}
                  disabled={sendingAll}
                  className="min-h-[44px] cursor-pointer rounded-xl border border-[#2C3140] bg-transparent px-3 py-2 text-xs font-semibold text-[#9AA0B2]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sendingAll}
                  onClick={handleSendBroadcast}
                  className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#D8B467] px-4 py-2.5 text-xs font-extrabold text-[#0F1117] disabled:opacity-60"
                >
                  {sendingAll ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Check size={14} />
                  )}
                  <span>Confirm Send to {audienceCount}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={sendingAll || sendingTest || audienceCount === 0}
                onClick={handleSendBroadcast}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#D8B467] px-5 py-2.5 text-xs font-extrabold text-[#0F1117] sm:ml-auto disabled:opacity-50"
              >
                <Send size={14} />
                <span>Send Broadcast ({audienceCount})</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Broadcast History */}
      <section className="rounded-2xl border border-[#252A38] bg-[#12151E] p-4 text-[#F4F2ED] sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="m-0 font-display text-base font-bold text-[#F4F2ED]">
            Broadcast History
          </h3>
          <button
            type="button"
            onClick={loadHistory}
            className="cursor-pointer rounded-lg border border-[#2C3140] bg-[#0D1017] px-2.5 py-1.5 text-xs font-semibold text-[#B7BAC6]"
          >
            Refresh
          </button>
        </div>

        {loadingHistory ? (
          <div className="flex items-center gap-2 py-6 text-xs text-[#9AA0B2]">
            <Loader2 size={15} className="animate-spin" />
            <span>Loading campaigns…</span>
          </div>
        ) : history.length === 0 ? (
          <p className="py-4 text-xs text-[#8E95A8]">
            No broadcasts sent yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {history.map((b) => (
              <div
                key={b.id}
                className="rounded-xl border border-[#242937] bg-[#0D1017] p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#F4F2ED]">
                      {b.subject}
                    </p>
                    <p className="text-[11px] text-[#8E95A8]">
                      {new Date(b.createdAt).toLocaleString()} ·{' '}
                      {b.audienceType === 'all'
                        ? 'All customers'
                        : b.audienceType === 'active_orders'
                        ? 'Active orders'
                        : 'Custom list'}
                    </p>
                  </div>

                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                      b.status === 'completed'
                        ? 'border-[#2E9E6B]/40 bg-[#2E9E6B]/15 text-[#5BD39C]'
                        : b.status === 'partial'
                        ? 'border-[#D8B467]/40 bg-[#D8B467]/15 text-[#E8C87A]'
                        : 'border-[#D6453D]/40 bg-[#D6453D]/15 text-[#F2766B]'
                    }`}
                  >
                    {b.status === 'completed'
                      ? 'Completed'
                      : b.status === 'partial'
                      ? 'Partial'
                      : 'Failed'}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[#1D2230] pt-2.5 text-xs">
                  <div>
                    <span className="block text-[11px] text-[#8E95A8]">Sent</span>
                    <b className="text-[#F4F2ED]">{b.sentCount}</b>
                  </div>
                  <div>
                    <span className="block text-[11px] text-[#8E95A8]">Failed</span>
                    <b className={b.failedCount > 0 ? 'text-[#F2766B]' : 'text-[#F4F2ED]'}>
                      {b.failedCount}
                    </b>
                  </div>
                  <div>
                    <span className="block text-[11px] text-[#8E95A8]">Opened</span>
                    <b className="text-[#D8B467]">{b.openedCount || 0}</b>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Exact Email Preview Modal */}
      {showPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Email Preview"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowPreview(false)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#2C3140] bg-[#12151E] text-[#F4F2ED] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#252A38] px-4 py-3">
              <div>
                <h3 className="m-0 font-display text-base font-bold text-[#F4F2ED]">
                  Broadcast Preview
                </h3>
                <p className="text-[11px] text-[#8E95A8]">
                  From: {buildMailAddress(fromPrefix)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setShowPreview(false)}
                className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#2C3140] bg-transparent text-[#F4F2ED]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#0D1017] p-4">
              <div className="overflow-hidden rounded-xl border border-[#262B38] bg-[#12151E]">
                <div className="border-b border-[#232735] bg-[#181B23] px-5 py-4">
                  <div className="text-lg font-extrabold tracking-tight text-[#F4F2ED]">
                    {storeName || 'Silv Wears'}
                  </div>
                </div>
                <div className="space-y-4 p-5">
                  <h4 className="m-0 text-base font-bold text-[#D8B467]">
                    {subject.trim() || '(Subject line)'}
                  </h4>
                  <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#E5E2DC]">
                    {renderedPreviewText}
                  </div>
                  <div className="border-t border-[#232735] pt-4 text-[11px] text-[#8E95A8]">
                    Sent by {storeName || 'Silv Wears'} ·{' '}
                    <span className="underline">Unsubscribe</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="border-t border-[#252A38] px-4 py-3 text-right">
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="min-h-[40px] cursor-pointer rounded-xl bg-[#D8B467] px-4 py-2 text-xs font-bold text-[#0F1117]"
              >
                Close preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
