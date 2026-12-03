import { Link } from 'react-router-dom';
import {
  sanitizeDigits,
  type SeasonalThemeId,
  type SocialLinks,
} from '../shared/types';
import { BrandMark, SocialIconsRow } from './BrandMark';

interface StoreFooterProps {
  storeName?: string;
  whatsappNumber?: string;
  social?: SocialLinks;
  seasonalTheme?: SeasonalThemeId;
  decorHeaderFooter?: boolean;
  seasonalEnabled?: boolean;
}

export function StoreFooter({
  storeName = 'Silv Wears',
  whatsappNumber = '',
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

  const showChristmasDrift =
    seasonalEnabled && decorHeaderFooter && seasonalTheme === 'christmas';

  return (
    <footer id="contact" className="sw-footer relative">
      {showChristmasDrift && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-3.5 right-0 left-0 h-4 overflow-hidden"
        >
          <svg
            viewBox="0 0 1200 24"
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            <path
              d="M0 24 L0 12 C90 2, 180 18, 280 10 C380 2, 470 18, 580 10 C690 2, 790 18, 900 10 C1010 2, 1110 16, 1200 9 L1200 24 Z"
              fill="var(--surface)"
            />
          </svg>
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
          <p>
            Oluwole, along Saki Road,
            <br />
            Iseyin, Oyo State
          </p>
          <p>Delivery nationwide</p>
          <a
            href="https://www.google.com/maps/search/?api=1&query=Oluwole+Saki+Road+Iseyin+Oyo+State"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open in Maps
          </a>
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
