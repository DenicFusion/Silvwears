import { Check, Copy, ExternalLink, Image as ImageIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  adminDeleteItemRequest,
  adminUpdateItemRequestStatus,
} from '../../lib/api';
import type { ItemRequest, ItemRequestStatus } from '../../shared/types';
import type { AdminToastTone } from './AdminProductsTab';

interface AdminRequestsTabProps {
  requests: ItemRequest[];
  onRefresh: () => Promise<void>;
  onToast?: (msg: string, tone?: AdminToastTone) => void;
}

const STATUS_BADGE: Record<ItemRequestStatus, { label: string; cls: string }> = {
  new: {
    label: 'New',
    cls: 'bg-[var(--accent)]/15 text-[var(--accent)]',
  },
  reviewed: {
    label: 'Reviewed',
    cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  },
  resolved: {
    label: 'Resolved',
    cls: 'bg-[#2E9E6B]/15 text-[#2E9E6B]',
  },
};

export function AdminRequestsTab({
  requests,
  onRefresh,
  onToast,
}: AdminRequestsTabProps) {
  const [filter, setFilter] = useState<'all' | ItemRequestStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return requests;
    return requests.filter((r) => (r.status || 'new') === filter);
  }, [requests, filter]);

  const handleStatus = async (id: string, status: ItemRequestStatus) => {
    setBusyId(id);
    try {
      await adminUpdateItemRequestStatus(id, status);
      onToast?.(`Marked request as ${status}.`, 'ok');
      await onRefresh();
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : 'Could not update request status.',
        'err'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setBusyId(id);
    try {
      await adminDeleteItemRequest(id);
      setConfirmDeleteId(null);
      onToast?.('Deleted item request.', 'ok');
      await onRefresh();
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : 'Could not delete request.',
        'err'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (id: string) => {
    const url = `${window.location.origin}/request/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onToast?.('Copy link from the request page.', 'info');
    }
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(['all', 'new', 'reviewed', 'resolved'] as const).map((tab) => {
          const count =
            tab === 'all'
              ? requests.length
              : requests.filter((r) => (r.status || 'new') === tab).length;
          return (
            <button
              key={tab}
              type="button"
              aria-pressed={filter === tab}
              onClick={() => setFilter(tab)}
              className="sw-achip capitalize"
            >
              {tab} ({count})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <p className="sw-admmsg px-0!">
          No shopper item requests yet. When customers upload photos or ask for
          unavailable items on the storefront, they appear here.
        </p>
      ) : (
        filtered.map((req) => {
          const status = req.status || 'new';
          const badge = STATUS_BADGE[status] || STATUS_BADGE.new;
          const isBusy = busyId === req.id;

          return (
            <div key={req.id} className="sw-arow space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                  <code className="text-xs text-[var(--muted)]">{req.id}</code>
                </div>
                <span className="text-xs text-[var(--muted)]">
                  {new Date(req.createdAt).toLocaleString()}
                </span>
              </div>

              <div className="whitespace-pre-line text-sm text-[var(--ink)]">
                {req.message}
              </div>

              {req.searchQuery && (
                <div className="text-xs text-[var(--muted)]">
                  Search query: &ldquo;{req.searchQuery}&rdquo;
                </div>
              )}

              {Array.isArray(req.images) && req.images.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {req.images.map((src, idx) => (
                    <button
                      key={`${req.id}-img-${idx}`}
                      type="button"
                      onClick={() => setPreviewSrc(src)}
                      className="h-16 w-16 cursor-pointer overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--bg)] p-0"
                    >
                      <img
                        src={src}
                        alt={`Request ${req.id} photo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                  <span className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
                    <ImageIcon size={12} />
                    <span>{req.images.length} photo(s)</span>
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  to={`/request/${req.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sw-admx inline-flex items-center gap-1 no-underline"
                >
                  <ExternalLink size={12} />
                  <span>Open link</span>
                </Link>

                <button
                  type="button"
                  onClick={() => handleCopy(req.id)}
                  className="sw-admx inline-flex items-center gap-1"
                >
                  {copiedId === req.id ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedId === req.id ? 'Copied' : 'Copy link'}</span>
                </button>

                {status !== 'reviewed' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleStatus(req.id, 'reviewed')}
                    className="sw-admx"
                  >
                    Mark reviewed
                  </button>
                )}
                {status !== 'resolved' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleStatus(req.id, 'resolved')}
                    className="sw-admp"
                  >
                    Mark resolved
                  </button>
                )}

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleDelete(req.id)}
                  onBlur={() => setConfirmDeleteId(null)}
                  className="sw-admx text-[#D6453D]!"
                >
                  {confirmDeleteId === req.id ? 'Tap again to delete' : 'Delete'}
                </button>
              </div>
            </div>
          );
        })
      )}

      {previewSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewSrc(null)}
        >
          <img
            src={previewSrc}
            alt="Item request full preview"
            referrerPolicy="no-referrer"
            className="max-h-[90vh] max-w-[92vw] rounded-[14px] object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
