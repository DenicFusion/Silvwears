import { Link } from 'react-router-dom';
import {
  DEFAULT_DELIVERY_NOTE,
  DEFAULT_MAP_URL,
  DEFAULT_STORE_ADDRESS,
} from '../shared/defaults';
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
        <div className="sw-fcol">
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
        </div>

        <div className="sw-fcol">
          <h4>Quick links</h4>
          <Link to="/#top">Home</Link>
          <Link to="/#about">About</Link>
          <Link to="/#shop">Shop</Link>
          <a href={waHref} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
        </div>

        <div className="sw-fcol">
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
