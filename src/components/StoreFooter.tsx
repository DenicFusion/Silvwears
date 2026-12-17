import { CheckCircle2, Download, Mail, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { subscribeEmailNotifications } from '../lib/api';
import {
  DEFAULT_DELIVERY_NOTE,
  DEFAULT_MAP_URL,
  DEFAULT_STORE_ADDRESS,
} from '../shared/defaults';
import { SUPPORT_EMAIL } from '../shared/domains';
import {
  safeHttpUrl,
  sanitizeDigits,
  type SeasonalThemeId,
  type SocialLinks,
} from '../shared/types';
import { BrandMark, SocialIconsRow } from './BrandMark';

interface StoreFooterProps {
  storeName?: string;
  whatsappNumber?: string;
  storeAddress?: string;
  deliveryNote?: string;
  mapUrl?: string;
  showMapLink?: boolean;
  social?: SocialLinks;
  seasonalTheme?: SeasonalThemeId;
  decorHeaderFooter?: boolean;
  seasonalEnabled?: boolean;
}

const SEASON_FOOTER_ROW: Partial<Record<SeasonalThemeId, string>> = {
  christmas: '🎁 ❄ 🎄 ❄ 🎁',
  halloween: '🦇 🎃 🕸️ 🎃 🦇',
  valentine: '💗 🌹 💗 🌹 💗',
  easter: '🥚 🐣 🌷 🐣 🥚',
  eid: '🌙 ✨ 🕌 ✨ 🌙',
  new_year: '🎉 ✨ 🎆 ✨ 🎉',
  black_friday: '🏷️ ★ 🏷️ ★ 🏷️',
  independence_day: '🇳🇬 ✨ 🇳🇬 ✨ 🇳🇬',
};

export function StoreFooter({
  storeName = 'Silv Wears',
  whatsappNumber = '',
  storeAddress = DEFAULT_STORE_ADDRESS,
  deliveryNote = DEFAULT_DELIVERY_NOTE,
  mapUrl = DEFAULT_MAP_URL,
  showMapLink = true,
  social,
  seasonalTheme = 'off',
  decorHeaderFooter = false,
  seasonalEnabled = true,
}: StoreFooterProps) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [subMessage, setSubMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const parts = storeName.trim().split(/\s+/);
  const firstWord = parts[0] || 'Silv';
  const restWords = parts.slice(1).join(' ') || 'Wears';
  const waDigits = sanitizeDigits(whatsappNumber);
  const waHref = `https://wa.me/${waDigits}`;

  const addressLines = storeAddress
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const cleanDeliveryNote = deliveryNote.trim();
  const safeMapHref = showMapLink ? safeHttpUrl(mapUrl) : null;

  const effectiveTheme = seasonalEnabled ? seasonalTheme : 'off';
  const showChristmasDrift =
    decorHeaderFooter && effectiveTheme === 'christmas';
  const seasonalRow =
    decorHeaderFooter && effectiveTheme !== 'off'
      ? SEASON_FOOTER_ROW[effectiveTheme]
      : undefined;

  const handleSubscribe = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSubMessage({
        type: 'err',
        text: 'Enter a valid email address.',
      });
      return;
    }

    setSubmitting(true);
    setSubMessage(null);
    try {
      const res = await subscribeEmailNotifications({ email: cleanEmail });
      setEmail('');
      setSubMessage({
        type: 'ok',
        text: res.message || "You're subscribed for drops and restock alerts.",
      });
    } catch (err) {
      setSubMessage({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Could not subscribe right now. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer
      id="contact"
      className={`sw-footer relative ${showChristmasDrift ? 'sw-footer-xmas' : ''}`}
    >
      {seasonalRow && (
        <div
          aria-hidden="true"
          className="pt-3.5 text-center text-[20px] tracking-[6px] select-none"
        >
          {seasonalRow}
        </div>
      )}

      <div className="sw-footer-wrap">
        <div className="sw-fcol min-w-0">
          <div className="sw-fbrand">
            <BrandMark
              seasonalTheme={seasonalEnabled ? seasonalTheme : 'off'}
              decorHeaderFooter={decorHeaderFooter}
            />
            <span>
              {firstWord}
              <i>{restWords}</i>
            </span>
          </div>
          <p style={{ marginTop: 12, maxWidth: '34ch' }}>
            Clothing and accessories for women, men and kids.
          </p>
          <SocialIconsRow whatsappNumber={whatsappNumber} social={social} />

          <div className="mt-5 max-w-sm">
            <p className="mb-1.5 text-xs font-semibold text-[var(--ink)]">
              Get drop &amp; restock notifications
            </p>
            <form
              onSubmit={handleSubscribe}
              className="flex flex-col gap-2 sm:flex-row sm:items-center"
            >
              <label htmlFor="sw-footer-subscribe-email" className="sr-only">
                Email address for drop and restock notifications
              </label>
              <input
                id="sw-footer-subscribe-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="sw-input min-h-[44px] w-full flex-1 px-4 text-sm"
              />
              <button
                type="submit"
                disabled={submitting}
                className="sw-btn-primary min-h-[44px] shrink-0 whitespace-nowrap px-5"
              >
                {submitting ? 'Saving…' : 'Subscribe'}
              </button>
            </form>
            {subMessage && (
              <p
                role="status"
                className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${
                  subMessage.type === 'ok'
                    ? 'text-[#2E9E6B]'
                    : 'text-[#D6453D]'
                }`}
              >
                {subMessage.type === 'ok' && (
                  <CheckCircle2 size={14} className="shrink-0" />
                )}
                <span>{subMessage.text}</span>
              </p>
            )}
          </div>
        </div>

        <div className="sw-fcol min-w-0">
          <h4>Quick links &amp; support</h4>
          <Link to="/#top">Home</Link>
          <Link to="/#about">About</Link>
          <Link to="/#shop">Shop</Link>
          <a href={waHref} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="inline-flex! items-center gap-1.5 break-all text-[var(--ink)] underline-offset-4 hover:underline"
          >
            <Mail size={14} className="shrink-0 text-[var(--accent)]" />
            <span>{SUPPORT_EMAIL}</span>
          </a>
          <div className="pt-2">
            <a
              href="/api/contact.vcf"
              download="silv-wears-support.vcf"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-2,rgba(255,255,255,0.05))] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] no-underline transition hover:border-[var(--accent)]"
            >
              <UserPlus size={14} className="shrink-0 text-[var(--accent)]" />
              <span className="whitespace-nowrap">Save support contact (.vcf)</span>
              <Download size={13} className="shrink-0 text-[var(--ink-soft)]" />
            </a>
          </div>
        </div>

        <div className="sw-fcol min-w-0">
          <h4>Visit and delivery</h4>
          {addressLines.length > 0 && (
            <p>
              {addressLines.map((line, i) => (
                <span key={`${line}-${i}`}>
                  {i > 0 && <br />}
                  {line}
                </span>
              ))}
            </p>
          )}
          {cleanDeliveryNote && <p>{cleanDeliveryNote}</p>}
          {safeMapHref && (
            <a
              href={safeMapHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open in Maps
            </a>
          )}
        </div>

        <div className="sw-fbar">
          <span>© 2026 {storeName}</span>
          <div className="flex flex-wrap items-center gap-4">
            <span>Clothing &amp; accessories</span>
            <Link to="/privacy" className="text-inherit no-underline hover:underline">
              Privacy
            </Link>
            <Link to="/terms" className="text-inherit no-underline hover:underline">
              Terms
            </Link>
            <Link to="/refunds" className="text-inherit no-underline hover:underline">
              Refunds
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
