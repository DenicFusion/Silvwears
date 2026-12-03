import { Link } from 'react-router-dom';
import { sanitizeDigits, type SocialLinks } from '../shared/types';
import { BrandMark, SocialIconsRow } from './BrandMark';

interface StoreFooterProps {
  storeName?: string;
  whatsappNumber?: string;
  social?: SocialLinks;
}

export function StoreFooter({
  storeName = 'Silv Wears',
  whatsappNumber = '',
  social,
}: StoreFooterProps) {
  const parts = storeName.trim().split(/\s+/);
  const firstWord = parts[0] || 'Silv';
  const restWords = parts.slice(1).join(' ') || 'Wears';
  const waDigits = sanitizeDigits(whatsappNumber);
  const waHref = `https://wa.me/${waDigits}`;

  return (
    <footer id="contact" className="sw-footer">
      <div className="sw-footer-wrap">
        <div className="sw-fcol">
          <div className="sw-fbrand">
            <BrandMark />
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
