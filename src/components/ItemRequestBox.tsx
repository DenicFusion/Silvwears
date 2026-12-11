import {
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { createItemRequest } from '../lib/api';
import { uploadRequestPhoto } from '../lib/cloudinary';
import { sanitizeDigits } from '../shared/types';

interface ItemRequestBoxProps {
  storeName: string;
  whatsappNumber?: string;
  title: string;
  message: string;
  buttonText: string;
  prefillMessage: string;
  searchQuery?: string;
  compactTopBorder?: boolean;
}

const MAX_REQUEST_IMAGES = 4;

function generateRequestId(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `req-${hex}`;
}

export function ItemRequestBox({
  storeName,
  whatsappNumber = '',
  title,
  message,
  buttonText,
  prefillMessage,
  searchQuery = '',
  compactTopBorder = false,
}: ItemRequestBoxProps) {
  const [draftId, setDraftId] = useState<string>(() => generateRequestId());
  const [draft, setDraft] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [createdResult, setCreatedResult] = useState<{
    viewPath: string;
    viewUrl: string;
    whatsappUrl: string;
    imageCount: number;
  } | null>(null);

  const waDigits = sanitizeDigits(whatsappNumber);
  const cleanSearch = searchQuery.trim();
  const cleanDraft = draft.trim();
  const hasPayload = Boolean(cleanDraft || cleanSearch || images.length > 0);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const predictedViewPath = `/request/${draftId}`;
  const predictedViewUrl = `${origin}${predictedViewPath}`;

  const previewMsg =
    cleanDraft ||
    (cleanSearch ? `Looking for "${cleanSearch}"` : 'Looking for this item');
  const predictedLines = [
    `Hi ${storeName}, I couldn't find this in your store:`,
    previewMsg,
    images.length > 0
      ? `View uploaded photos (${images.length}): ${predictedViewUrl}`
      : `View request link: ${predictedViewUrl}`,
  ];

  const syncWhatsappUrl = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(predictedLines.join('\n\n'))}`
    : predictedViewPath;

  const directWaHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
        prefillMessage ||
          `Hi ${storeName}, I couldn't find what I'm looking for in the store.`
      )}`
    : '#contact';

  const handleSelectFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);

    const remainingSlots = MAX_REQUEST_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setErrorMsg(`You can upload up to ${MAX_REQUEST_IMAGES} images.`);
      return;
    }

    const picked = Array.from(fileList).slice(0, remainingSlots);
    if (fileList.length > remainingSlots) {
      setErrorMsg(
        `Only ${MAX_REQUEST_IMAGES} images maximum are allowed. Extra photos were skipped.`
      );
    }

    setUploading(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of picked) {
        const url = await uploadRequestPhoto(file);
        uploadedUrls.push(url);
      }
      setImages((prev) => [...prev, ...uploadedUrls].slice(0, MAX_REQUEST_IMAGES));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not attach image. Try a JPEG or PNG photo.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
    setErrorMsg(null);
  };

  const persistRequestInBackground = async () => {
    if (!hasPayload || submitting) return;
    setErrorMsg(null);
    setSubmitting(true);

    const reqId = draftId;
    const msgToSend = cleanDraft;
    const searchToSend = cleanSearch;
    const imgsToSend = [...images];

    try {
      const res = await createItemRequest({
        id: reqId,
        message: msgToSend,
        searchQuery: searchToSend,
        images: imgsToSend,
      });
      setCreatedResult({
        viewPath: res.viewPath,
        viewUrl: res.viewUrl,
        whatsappUrl: res.whatsappUrl,
        imageCount: res.request.images.length,
      });
      setDraft('');
      setImages([]);
      setDraftId(generateRequestId());
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save your request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleImmediateClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (uploading || submitting) {
      e.preventDefault();
      return;
    }
    if (!waDigits) {
      e.preventDefault();
    }
    // Let <a href={syncWhatsappUrl} target="_blank"> open WhatsApp synchronously on click
    // while saving the request & images to Firestore simultaneously.
    void persistRequestInBackground();
  };

  const handleCopyLink = async () => {
    if (!createdResult) return;
    try {
      await navigator.clipboard.writeText(createdResult.viewUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const wrapperClass = compactTopBorder
    ? 'border-t border-[var(--line)] pt-4'
    : 'mx-auto mt-7 w-full max-w-[540px] rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5';

  return (
    <div className={wrapperClass}>
      <h3 className="font-display text-[19px] font-extrabold leading-tight">
        {title}
      </h3>
      <p className="mt-1 mb-3 text-[13.5px] leading-relaxed text-[var(--muted)]">
        {message}
      </p>

      {createdResult ? (
        <div className="space-y-3 rounded-[14px] border border-[var(--line)] bg-[var(--bg)] p-3.5">
          <div className="text-[13px] font-bold text-[var(--ink)]">
            Request link created
            {createdResult.imageCount > 0
              ? ` (${createdResult.imageCount} ${
                  createdResult.imageCount === 1 ? 'photo' : 'photos'
                })`
              : ''}
          </div>

          <div className="flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2">
            <Link
              to={createdResult.viewPath}
              className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--accent)] no-underline hover:underline"
            >
              {createdResult.viewUrl}
            </Link>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)]"
            >
              {copiedLink ? <Check size={12} /> : <Copy size={12} />}
              <span>{copiedLink ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {waDigits && (
              <a
                href={createdResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-[12px] border-0 bg-[var(--accent)] px-4 py-2.5 text-[13.5px] font-bold text-[var(--aink)] no-underline transition hover:brightness-110"
              >
                <Send size={14} />
                <span>Send request</span>
              </a>
            )}
            <Link
              to={createdResult.viewPath}
              className="inline-flex items-center gap-1.5 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--ink)] no-underline transition hover:border-[var(--ink)]"
            >
              <ExternalLink size={14} />
              <span>View request</span>
            </Link>
            <button
              type="button"
              onClick={() => setCreatedResult(null)}
              className="cursor-pointer rounded-[12px] border-0 bg-transparent px-2.5 py-2 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
            >
              Send another
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
          }}
          className="space-y-3"
        >
          <textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            placeholder="Describe the item, size, or color you want…"
            aria-label="Describe the item you are looking for"
            className="w-full resize-none rounded-[12px] border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-[14px] text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
          />

          <div className="space-y-2">
            {images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {images.map((src, idx) => (
                  <div
                    key={`${idx}-${src.slice(0, 24)}`}
                    className="relative h-14 w-14 overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--bg)]"
                  >
                    <img
                      src={src}
                      alt={`Uploaded item ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(idx)}
                      aria-label={`Remove photo ${idx + 1}`}
                      className="absolute top-0.5 right-0.5 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border-0 bg-black/70 text-white"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {images.length < MAX_REQUEST_IMAGES ? (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-dashed border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--ink)]">
                  {uploading ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ImagePlus size={14} />
                  )}
                  <span>
                    {uploading
                      ? 'Uploading…'
                      : `Add photo (optional · ${images.length}/${MAX_REQUEST_IMAGES})`}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploading || submitting}
                    hidden
                    onChange={(e) => {
                      handleSelectFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              ) : (
                <span className="text-xs font-medium text-[var(--muted)]">
                  4/4 photos attached
                </span>
              )}

              {hasPayload ? (
                <a
                  href={syncWhatsappUrl}
                  target={waDigits ? '_blank' : undefined}
                  rel={waDigits ? 'noopener noreferrer' : undefined}
                  onClick={handleImmediateClick}
                  aria-disabled={uploading || submitting}
                  className={`inline-flex items-center justify-center gap-2 rounded-[12px] border-0 bg-[var(--accent)] px-4 py-2.5 text-[13.5px] font-bold text-[var(--aink)] no-underline transition hover:brightness-110 ${
                    uploading || submitting ? 'pointer-events-none opacity-60' : ''
                  }`}
                >
                  {submitting ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  <span>{submitting ? 'Sending…' : buttonText}</span>
                </a>
              ) : (
                <a
                  href={directWaHref}
                  target={waDigits ? '_blank' : undefined}
                  rel={waDigits ? 'noopener noreferrer' : undefined}
                  className="inline-flex items-center justify-center gap-2 rounded-[12px] border-0 bg-[var(--accent)] px-4 py-2.5 text-[13.5px] font-bold text-[var(--aink)] no-underline transition hover:brightness-110"
                >
                  <Send size={14} />
                  <span>{buttonText}</span>
                </a>
              )}
            </div>
          </div>

          {errorMsg && (
            <p className="m-0 text-xs font-semibold text-[#D6453D]">
              {errorMsg}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
