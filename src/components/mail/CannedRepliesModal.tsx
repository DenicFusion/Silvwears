import { Edit2, Loader2, Plus, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  createCannedReply,
  deleteCannedReply,
  updateCannedReply,
} from '../../lib/mailApi';
import type { CannedReply } from '../../shared/mailTypes';

interface CannedRepliesModalProps {
  open: boolean;
  replies: CannedReply[];
  onChange: (next: CannedReply[]) => void;
  onInsert?: (body: string) => void;
  onClose: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}

export function CannedRepliesModal({
  open,
  replies,
  onChange,
  onInsert,
  onClose,
  onToast,
}: CannedRepliesModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [shortcut, setShortcut] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const startEdit = (item: CannedReply) => {
    setEditingId(item.id);
    setTitle(item.title);
    setShortcut(item.shortcut || '');
    setBody(item.body);
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setShortcut('');
    setBody('');
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSaving(true);
    try {
      if (editingId) {
        const res = await updateCannedReply(editingId, {
          title: title.trim(),
          shortcut: shortcut.trim(),
          body: body.trim(),
        });
        onChange(replies.map((r) => (r.id === editingId ? res.cannedReply : r)));
        onToast('Canned reply updated.', 'ok');
      } else {
        const res = await createCannedReply({
          title: title.trim(),
          shortcut: shortcut.trim(),
          body: body.trim(),
        });
        onChange([res.cannedReply, ...replies]);
        onToast('Canned reply added.', 'ok');
      }
      resetForm();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed.', 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCannedReply(id);
      onChange(replies.filter((r) => r.id !== id));
      if (editingId === id) resetForm();
      onToast('Canned reply removed.', 'ok');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'err');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Canned replies"
      className="fixed inset-0 z-[130] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[#2C3140] bg-[#12151E] text-[#F4F2ED] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#252A38] px-4 py-3">
          <h2 className="m-0 font-display text-base font-extrabold text-[#F4F2ED]">
            Canned Replies
          </h2>
          <button
            type="button"
            aria-label="Close canned replies"
            onClick={onClose}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#2C3140] bg-transparent text-[#F4F2ED]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <form
            onSubmit={handleSave}
            className="space-y-3 rounded-xl border border-[#252A38] bg-[#0D1017] p-3.5"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-[#9AA0B2] sm:col-span-2">
                Template Title
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Delivery ETA"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#282D3B] bg-[#12151E] px-2.5 py-1.5 text-sm text-[#F4F2ED]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#9AA0B2]">
                Tag (optional)
                <input
                  type="text"
                  value={shortcut}
                  onChange={(e) => setShortcut(e.target.value)}
                  placeholder="/eta"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#282D3B] bg-[#12151E] px-2.5 py-1.5 text-sm text-[#F4F2ED]"
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-[#9AA0B2]">
              Reply Text
              <textarea
                rows={4}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Thank you for reaching out. Your order is being prepared for dispatch..."
                className="mt-1 w-full rounded-lg border border-[#282D3B] bg-[#12151E] px-2.5 py-2 text-sm text-[#F4F2ED]"
              />
            </label>

            <div className="flex items-center justify-end gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[38px] cursor-pointer rounded-lg border border-[#2C3140] bg-transparent px-3 py-1.5 text-xs font-semibold text-[#9AA0B2]"
                >
                  Cancel edit
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#D8B467] px-3.5 py-1.5 text-xs font-bold text-[#0F1117]"
              >
                {saving ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Plus size={13} />
                )}
                <span>{editingId ? 'Save Changes' : 'Add Template'}</span>
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {replies.length === 0 ? (
              <p className="text-xs text-[#8E95A8]">
                No canned replies saved yet.
              </p>
            ) : (
              replies.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-[#242937] bg-[#0D1017] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-[#F4F2ED]">
                        {r.title}
                      </span>
                      {r.shortcut && (
                        <span className="ml-2 text-[11px] text-[#D8B467]">
                          {r.shortcut}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {onInsert && (
                        <button
                          type="button"
                          onClick={() => {
                            onInsert(r.body);
                            onClose();
                          }}
                          className="cursor-pointer rounded-lg bg-[#D8B467]/15 px-2.5 py-1 text-[11px] font-bold text-[#D8B467]"
                        >
                          Insert
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Edit ${r.title}`}
                        onClick={() => startEdit(r)}
                        className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[#282D3B] bg-transparent text-[#9AA0B2]"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${r.title}`}
                        onClick={() => handleDelete(r.id)}
                        className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[#D6453D]/40 bg-transparent text-[#F2766B]"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap text-xs text-[#9AA0B2]">
                    {r.body}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
