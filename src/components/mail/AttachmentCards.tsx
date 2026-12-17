import {
  Download,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchMailAttachmentBlob } from '../../lib/mailApi';
import type { MailAttachmentMeta } from '../../shared/mailTypes';

interface AttachmentCardsProps {
  messageId: string;
  attachments: MailAttachmentMeta[];
}

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getExtBadge(filename: string, contentType: string): string {
  const parts = filename.split('.');
  if (parts.length > 1) {
    return (parts[parts.length - 1] || '').toUpperCase().slice(0, 5);
  }
  const sub = contentType.split('/')[1] || '';
  return sub.toUpperCase().slice(0, 5) || 'FILE';
}

function AttachmentThumbnail({
  messageId,
  att,
}: {
  messageId: string;
  att: MailAttachmentMeta;
}) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(
    att.inlineDataUrl || null
  );

  useEffect(() => {
    if (thumbUrl || !att.isImage) return;
    let cancelled = false;
    let objectUrl: string | null = null;

    fetchMailAttachmentBlob(messageId, att.id, 'inline')
      .then(({ blob }) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setThumbUrl(objectUrl);
      })
      .catch(() => {
        // Fallback silently to icon badge
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [messageId, att.id, att.isImage, thumbUrl]);

  if (att.isImage && thumbUrl) {
    return (
      <img
        src={thumbUrl}
        alt={att.filename}
        className="h-11 w-11 shrink-0 rounded-lg border border-[#2C3140] object-cover"
      />
    );
  }

  const ct = (att.contentType || '').toLowerCase();
  const Icon = att.isImage
    ? ImageIcon
    : ct.includes('pdf') || ct.includes('text') || ct.includes('word')
    ? FileText
    : ct.includes('sheet') || ct.includes('excel') || ct.includes('csv')
    ? FileSpreadsheet
    : ct.includes('zip') || ct.includes('gzip')
    ? FileArchive
    : Paperclip;

  return (
    <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-[#2C3140] bg-[#191D28] text-[#D8B467]">
      <Icon size={16} />
      <span className="mt-0.5 text-[9px] font-bold tracking-wide text-[#9AA0B2]">
        {getExtBadge(att.filename, att.contentType)}
      </span>
    </div>
  );
}

export function AttachmentCards({ messageId, attachments }: AttachmentCardsProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    att: MailAttachmentMeta;
    url: string;
    contentType: string;
    textContent?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview?.url && preview.url.startsWith('blob:')) {
        URL.revokeObjectURL(preview.url);
      }
    };
  }, [preview]);

  if (!attachments || attachments.length === 0) return null;

  const handleDownload = async (att: MailAttachmentMeta) => {
    setError(null);
    setBusyId(`dl-${att.id}`);
    try {
      const { blob, filename } = await fetchMailAttachmentBlob(
        messageId,
        att.id,
        'attachment'
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.filename || filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not download attachment.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePreview = async (att: MailAttachmentMeta) => {
    setError(null);
    setBusyId(`pv-${att.id}`);
    try {
      const { blob, contentType } = await fetchMailAttachmentBlob(
        messageId,
        att.id,
        'inline'
      );
      const ct = (contentType || att.contentType).toLowerCase();
      let textContent: string | undefined;
      if (ct.startsWith('text/') && !ct.includes('html')) {
        textContent = await blob.text();
      }
      const url = URL.createObjectURL(blob);
      setPreview({ att, url, contentType: ct, textContent });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not preview attachment.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const closePreview = () => {
    if (preview?.url && preview.url.startsWith('blob:')) {
      URL.revokeObjectURL(preview.url);
    }
    setPreview(null);
  };

  return (
    <div className="mt-3 space-y-2 border-t border-[#262A36] pt-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E95A8]">
        {attachments.length}{' '}
        {attachments.length === 1 ? 'Attachment' : 'Attachments'}
      </div>

      {error && (
        <p className="text-xs text-[#F2766B]">{error}</p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {attachments.map((att) => {
          const canPreview =
            att.isImage ||
            att.contentType === 'application/pdf' ||
            (att.contentType.startsWith('text/') &&
              !att.contentType.includes('html'));
          return (
            <div
              key={att.id}
              className="flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-[#282D3B] bg-[#12151E] p-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <AttachmentThumbnail messageId={messageId} att={att} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#F4F2ED]">
                    {att.filename}
                  </p>
                  <p className="text-[11px] text-[#8E95A8]">
                    {formatByteSize(att.sizeBytes)}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {canPreview && (
                  <button
                    type="button"
                    aria-label={`Preview ${att.filename}`}
                    disabled={busyId !== null}
                    onClick={() => handlePreview(att)}
                    className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#2C3140] bg-[#181C27] text-[#E5E2DC] hover:border-[#D8B467]"
                  >
                    {busyId === `pv-${att.id}` ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Eye size={14} />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Download ${att.filename}`}
                  disabled={busyId !== null}
                  onClick={() => handleDownload(att)}
                  className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#2C3140] bg-[#181C27] text-[#D8B467] hover:border-[#D8B467]"
                >
                  {busyId === `dl-${att.id}` ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Attachment preview: ${preview.att.filename}`}
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={closePreview}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#2D3242] bg-[#12151E] text-[#F4F2ED] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#262B38] px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#F4F2ED]">
                  {preview.att.filename}
                </p>
                <p className="text-[11px] text-[#8E95A8]">
                  {formatByteSize(preview.att.sizeBytes)} · {preview.contentType}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownload(preview.att)}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-[#D8B467] px-3 py-1.5 text-xs font-bold text-[#0F1117]"
                >
                  <Download size={13} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={closePreview}
                  className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-[#2C3140] bg-transparent text-[#F4F2ED]"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#0C0E14] p-4">
              {preview.att.isImage ? (
                <img
                  src={preview.url}
                  alt={preview.att.filename}
                  className="mx-auto max-h-[70vh] rounded-lg object-contain"
                />
              ) : preview.contentType === 'application/pdf' ? (
                <iframe
                  title={preview.att.filename}
                  src={preview.url}
                  className="h-[68vh] w-full rounded-lg border border-[#262B38] bg-white"
                />
              ) : preview.textContent !== undefined ? (
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#E5E2DC]">
                  {preview.textContent}
                </pre>
              ) : (
                <p className="py-10 text-center text-sm text-[#9AA0B2]">
                  Preview unavailable for this file type. Use Download above.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
