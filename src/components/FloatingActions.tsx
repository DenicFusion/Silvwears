import { ArrowUp, MessageCircle, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { sanitizeDigits } from '../shared/types';
import { WhatsAppIcon } from './BrandMark';

interface FloatingActionsProps {
  storeName: string;
  whatsappNumber?: string;
  whatsappEnabled?: boolean;
}

export function FloatingActions({
  storeName,
  whatsappNumber = '',
  whatsappEnabled = true,
}: FloatingActionsProps) {
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const sendLinkRef = useRef<HTMLAnchorElement>(null);

  const waDigits = sanitizeDigits(whatsappNumber);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 340);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!chatOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setChatOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chatOpen]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const trimmed = draft.trim();
  const defaultGreeting = `Hi ${storeName}, I'd like to ask about an item.`;
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(trimmed || defaultGreeting)}`
    : '#contact';

  return (
    <div className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+18px)] z-[35] flex flex-col items-end gap-3">
      {chatOpen && (
        <div
          className="w-[min(332px,calc(100vw-32px))] overflow-hidden rounded-[22px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl"
          role="dialog"
          aria-label="Chat with us"
        >
          <div className="relative bg-[var(--accent)] px-4 py-3.5 text-[var(--aink)]">
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              aria-label="Close chat"
              className="absolute top-3 right-3 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-0 bg-black/15 text-current transition hover:bg-black/25"
            >
              <X size={15} />
            </button>
            <p className="pr-8 text-[17px] font-extrabold leading-tight">
              👋 Hi there!
            </p>
            <p className="mt-0.5 text-[13px] opacity-90">Send us a message.</p>
          </div>

          <div className="space-y-3 p-4">
            <p className="text-[14px] leading-relaxed text-[var(--muted)]">
              We&rsquo;ll get back to you as soon as possible.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendLinkRef.current?.click();
              }}
              className="flex items-center gap-1.5 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-1.5"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type your message..."
                aria-label="Message for WhatsApp"
                className="min-w-0 flex-1 border-0 bg-transparent px-2.5 py-1.5 text-[14px] text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <a
                ref={sendLinkRef}
                href={waHref}
                target={waDigits ? '_blank' : undefined}
                rel={waDigits ? 'noopener noreferrer' : undefined}
                onClick={() => {
                  if (!waDigits) setChatOpen(false);
                }}
                aria-label="Send message on WhatsApp"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--aink)] no-underline transition hover:brightness-110"
              >
                <Send size={16} />
              </a>
            </form>

            <div className="flex items-center justify-end gap-1.5 text-[11px] font-medium text-[var(--muted)]">
              <span>Powered by WhatsApp</span>
              <span className="text-[#25D366]">
                <WhatsAppIcon size={14} />
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="flex w-[54px] flex-col items-center gap-2.5">
        {showScrollTop && !chatOpen && (
          <button
            type="button"
            onClick={scrollToTop}
            aria-label="Scroll to top"
            className="flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-full border-0 bg-[var(--accent)] text-[var(--aink)] shadow-lg transition duration-200 hover:-translate-y-0.5 hover:brightness-110"
          >
            <ArrowUp size={20} strokeWidth={2.4} />
          </button>
        )}

        {whatsappEnabled && (
          <button
            type="button"
            onClick={() => setChatOpen((prev) => !prev)}
            aria-label={chatOpen ? 'Close WhatsApp chat' : 'Open WhatsApp chat'}
            aria-expanded={chatOpen}
            className="flex h-[54px] w-[54px] cursor-pointer items-center justify-center rounded-full border-0 bg-[var(--accent)] text-[var(--aink)] shadow-xl transition duration-200 hover:scale-105 hover:brightness-110"
          >
            {chatOpen ? (
              <X size={23} strokeWidth={2.4} />
            ) : (
              <MessageCircle size={24} className="fill-current" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
