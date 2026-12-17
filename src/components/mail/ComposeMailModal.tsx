import { Loader2, Paperclip, Send, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  composeNewMail,
  deleteMailDraft,
  fetchMailDraft,
  fileToMailAttachment,
  saveMailDraft,
  type MailAttachmentUpload,
} from '../../lib/mailApi';
import { buildMailAddress } from '../../shared/domains';
import type { MailThread } from '../../shared/mailTypes';

interface ComposeMailModalProps {
  open: boolean;
  fromPrefixes: string[];
  onClose: () => void;
  onSent: (thread: MailThread) => void;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export function ComposeMailModal({
  open,
  fromPrefixes,
  onClose,
  onSent,
  onToast,
}: ComposeMailModalProps) {
  const [fromPrefix, setFromPrefix] = useState('support');
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<MailAttachmentUpload[]>([]);
  const [sending, setSending] = useState(false);
  const [draftSavedLabel, setDraftSavedLabel] = useState('');
  const [loadedDraft, setLoadedDraft] = useState(false);

  useEffect(() => {
    if (!open) {
      setLoadedDraft(false);
      return;
    }
    let active = true;
    fetchMailDraft('__compose__')
      .then(({ draft }) => {
        if (!active || !draft) return;
        if (draft.to) setTo(draft.to);
        if (draft.subject) setSubject(draft.subject);
        if (draft.fromPrefix) setFromPrefix(draft.fromPrefix);
        if (draft.body) setBody(draft.body);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadedDraft(true);
      });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !loadedDraft) return;
    if (!to.trim() && !subject.trim() && !body.trim()) return;
    const timer = window.setTimeout(() => {
      saveMailDraft('__compose__', { to, subject, fromPrefix, body })
        .then(() => setDraftSavedLabel('Draft saved'))
        .catch(() => {});
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [open, loadedDraft, to, subject, fromPrefix, body]);

  if (!open) return null;

  const handleAttach = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const next: MailAttachmentUpload[] = [];
      for (const f of Array.from(files).slice(0, 6 - attachments.length)) {
        next.push(await fileToMailAttachment(f));
      }
      setAttachments((prev) => [...prev, ...next].slice(0, 6));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Attachment error.', 'err');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!to.trim() || !subject.trim() || !body.trim()) {
      onToast('Recipient, subject, and message are required.', 'err');
      return;
    }
    setSending(true);
    try {
      const res = await composeNewMail({
        to: to.trim(),
        subject: subject.trim(),
        body: body.trim(),
        fromPrefix,
        attachments,
      });
      await deleteMailDraft('__compose__').catch(() => {});
      setTo('');
      setSubject('');
      setBody('');
      setAttachments([]);
      setDraftSavedLabel('');
      onToast(`Email sent to ${res.thread.customerEmail}.`, 'ok');
      onSent(res.thread);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send email.', 'err');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New message"
      className="fixed inset-0 z-[130] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[#2C3140] bg-[#12151E] text-[#F4F2ED] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#252A38] px-4 py-3">
          <div>
            <h2 className="m-0 font-display text-base font-extrabold text-[#F4F2ED]">
              New Email
            </h2>
            {draftSavedLabel && (
              <p className="text-[11px] text-[#8E95A8]">{draftSavedLabel}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close compose"
            onClick={onClose}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#2C3140] bg-transparent text-[#F4F2ED]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          <label className="block text-xs font-semibold text-[#9AA0B2]">
            From
            <select
              value={fromPrefix}
              onChange={(e) => setFromPrefix(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2 text-sm text-[#F4F2ED]"
            >
              {fromPrefixes.map((p) => (
                <option key={p} value={p}>
                  {buildMailAddress(p)}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-semibold text-[#9AA0B2]">
            To
            <input
              type="email"
              required
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="customer@example.com"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2 text-sm text-[#F4F2ED]"
            />
          </label>

          <label className="block text-xs font-semibold text-[#9AA0B2]">
            Subject
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Order update"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2 text-sm text-[#F4F2ED]"
            />
          </label>

          <label className="block text-xs font-semibold text-[#9AA0B2]">
            Message
            <textarea
              rows={7}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your email…"
              className="mt-1 w-full rounded-xl border border-[#282D3B] bg-[#0D1017] px-3 py-2.5 text-sm leading-relaxed text-[#F4F2ED]"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#2C3140] bg-[#0D1017] px-3 py-2 text-xs font-semibold text-[#E5E2DC] hover:border-[#D8B467]">
              <Paperclip size={14} />
              <span>Attach</span>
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3140] bg-[#181C27] px-2.5 py-1 text-xs text-[#E5E2DC]"
              >
                <span className="max-w-[130px] truncate">{att.filename}</span>
                <button
                  type="button"
                  aria-label={`Remove ${att.filename}`}
                  onClick={() =>
                    setAttachments((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="cursor-pointer border-0 bg-transparent p-0 text-[#9AA0B2]"
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#252A38] px-4 py-3 pb-[calc(env(safe-area-inset-bottom,0px)+12px)]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] cursor-pointer rounded-xl border border-[#2C3140] bg-transparent px-4 py-2 text-xs font-semibold text-[#B7BAC6]"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={sending}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#D8B467] px-5 py-2 text-xs font-extrabold text-[#0F1117] disabled:opacity-60"
          >
            {sending ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Send size={14} />
            )}
            <span>Send Email</span>
          </button>
        </div>
      </form>
    </div>
  );
}
