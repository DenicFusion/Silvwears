import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore } from '../lib/StoreContext';

export function WelcomeModal() {
  const { settings, loading } = useStore();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const triggeredRef = useRef(false);

  const suppressBanner =
    pathname.startsWith('/checkout') || pathname.startsWith('/request');

  const modal = settings.welcomeModal;
  const hasContent = Boolean(
    modal &&
      (modal.title?.trim() || modal.message?.trim() || modal.image?.trim())
  );

  // Trigger once on fresh storefront visits, never over payment checkout/request pages
  useEffect(() => {
    if (suppressBanner) {
      triggeredRef.current = true;
      setOpen(false);
      return;
    }
    if (loading || triggeredRef.current) return;
    triggeredRef.current = true;
    if (modal?.enabled && hasContent) {
      setOpen(true);
    }
  }, [loading, modal?.enabled, hasContent, suppressBanner]);

  // Lock body scroll and listen for Escape while open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open || !modal || suppressBanner) return null;

  const hasImage = Boolean(modal.image?.trim());
  const title = modal.title?.trim() || `Welcome to ${settings.storeName}`;
  const message = modal.message?.trim() || '';
  const buttonText = modal.buttonText?.trim() || 'Start shopping';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#080a14]/70 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
      onClick={() => setOpen(false)}
    >
      <div
        className="relative w-full max-w-[440px] overflow-hidden rounded-[34px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close welcome message"
          className={`absolute top-3.5 right-3.5 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border-0 transition ${
            hasImage
              ? 'bg-[#080814]/70 text-white hover:bg-[#080814]/90'
              : 'bg-[var(--bg)] text-[var(--ink)] hover:opacity-80'
          }`}
        >
          <X size={18} />
        </button>

        {hasImage && (
          <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#12151f]">
            <img
              src={modal.image}
              alt={title}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        )}

        <div className={hasImage ? 'p-6 sm:p-7' : 'p-7 pt-8 sm:p-8'}>
          {!hasImage && (
            <p className="mb-2 text-xs font-semibold tracking-wide text-[var(--muted)]">
              {settings.storeName}
            </p>
          )}

          <h2
            id="welcome-modal-title"
            className="font-display pr-8 text-[clamp(24px,5vw,32px)] font-extrabold leading-[1.08] [text-wrap:balance]"
          >
            {title}
          </h2>

          {message && (
            <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-[var(--muted)]">
              {message}
            </p>
          )}

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="sw-btn-primary mt-6 w-full py-3.5 text-[15px] transition hover:brightness-110"
          >
            {buttonText}
          </button>
        </div>
      </div>
    </div>
  );
}
