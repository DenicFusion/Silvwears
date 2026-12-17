import { Heart } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ThemeMode } from '../lib/useTheme';
import {
  sanitizeDigits,
  type SeasonalThemeId,
  type SocialLinks,
} from '../shared/types';
import { BrandMark, SocialIconsRow, WhatsAppIcon } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';

interface StoreHeaderProps {
  storeName: string;
  cartCount: number;
  onOpenCart: () => void;
  wishlistCount?: number;
  onOpenWishlist?: () => void;
  onHomeReset?: () => void;
  theme: ThemeMode;
  onSelectTheme: (mode: ThemeMode) => void;
  whatsappNumber?: string;
  social?: SocialLinks;
  showNavLinks?: boolean;
  seasonalTheme?: SeasonalThemeId;
  decorHeaderFooter?: boolean;
  seasonalEnabled?: boolean;
  onToggleSeasonal?: (enabled: boolean) => void;
}

export function StoreHeader({
  storeName,
  cartCount,
  onOpenCart,
  wishlistCount = 0,
  onOpenWishlist,
  onHomeReset,
  theme,
  onSelectTheme,
  whatsappNumber = '',
  social,
  showNavLinks = true,
  seasonalTheme = 'off',
  decorHeaderFooter = false,
  seasonalEnabled = true,
  onToggleSeasonal,
}: StoreHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const parts = storeName.trim().split(/\s+/);
  const firstWord = parts[0] || 'Silv';
  const restWords = parts.slice(1).join(' ') || 'Wears';

  const waDigits = sanitizeDigits(whatsappNumber);
  const waHref = `https://wa.me/${waDigits}`;

  useEffect(() => {
    if (!menuOpen) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  return (
    <>
      <header className="sw-header">
        <div className="sw-pill-bar">
          <Link
            to="/#top"
            onClick={() => onHomeReset?.()}
            className="sw-logo"
            aria-label={`${storeName} home`}
          >
            <BrandMark
              seasonalTheme={seasonalEnabled ? seasonalTheme : 'off'}
              decorHeaderFooter={decorHeaderFooter}
            />
            <span>
              {firstWord}
              <span className="sw-logo-accent">{restWords}</span>
            </span>
          </Link>

          <nav className="flex items-center gap-2" aria-label="Primary">
            {showNavLinks && (
              <>
                <Link
                  to="/#shop"
                  className="mr-1.5 hidden text-[15px] font-medium text-inherit no-underline hover:opacity-75 sm:inline"
                >
                  Shop
                </Link>
                <Link
                  to="/#about"
                  className="mr-1.5 hidden text-[15px] font-medium text-inherit no-underline hover:opacity-75 sm:inline"
                >
                  About
                </Link>
              </>
            )}

            {onOpenWishlist && (
              <button
                type="button"
                onClick={onOpenWishlist}
                aria-label={`Open saved wishlist, ${wishlistCount} items`}
                className="sw-ib"
              >
                <Heart
                  size={17}
                  strokeWidth={2}
                  className={
                    wishlistCount > 0 ? 'fill-[#E11D48] text-[#E11D48]' : ''
                  }
                />
                {wishlistCount > 0 && <b>{wishlistCount}</b>}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Open cart, ${cartCount} items`}
              className="sw-ib"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 8h14l-1 12H6z" />
                <path d="M9 8V6a3 3 0 0 1 6 0v2" />
              </svg>
              <b>{cartCount}</b>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={menuOpen}
              className="sw-ib"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </nav>
        </div>
      </header>

      {/* Left Slide-in Navigation Drawer (root stacking context above sticky header & page content) */}
      <div
        className={`sw-mscrim ${menuOpen ? 'open' : ''}`}
        onClick={() => setMenuOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={`sw-menu ${menuOpen ? 'open' : ''}`}
        aria-label="Menu"
        aria-hidden={!menuOpen}
      >
        <div className="sw-mtop">
          <div className="sw-mbrand">
            <BrandMark
              seasonalTheme={seasonalEnabled ? seasonalTheme : 'off'}
              decorHeaderFooter={decorHeaderFooter}
            />
            <span>
              {firstWord}
              <i>{restWords}</i>
            </span>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
            className="sw-ib"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="sw-mlinks">
          <Link
            to="/#top"
            onClick={() => {
              setMenuOpen(false);
              onHomeReset?.();
            }}
          >
            Home
          </Link>
          <Link to="/#about" onClick={() => setMenuOpen(false)}>
            About
          </Link>
          <Link to="/#shop" onClick={() => setMenuOpen(false)}>
            Shop
          </Link>
          {onOpenWishlist && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenWishlist();
              }}
              className="flex w-full cursor-pointer items-center justify-between border-x-0 border-t-0 border-b border-[var(--line)] bg-transparent py-[15px] text-left font-display text-[26px] font-bold text-inherit"
            >
              <span>Saved items</span>
              {wishlistCount > 0 && (
                <span className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 font-sans text-xs font-bold text-[var(--aink)]">
                  {wishlistCount}
                </span>
              )}
            </button>
          )}
          <Link to="/#contact" onClick={() => setMenuOpen(false)}>
            Contact
          </Link>
        </div>

        <div className="sw-mtheme" role="group" aria-label="Theme">
          <span>Theme</span>
          <div className="sw-mtheme-grp">
            {(['system', 'light', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={theme === mode}
                onClick={() => onSelectTheme(mode)}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {seasonalTheme !== 'off' && onToggleSeasonal && (
          <div className="sw-mtheme" role="group" aria-label="Seasonal effects">
            <span>Seasonal effects</span>
            <div className="sw-mtheme-grp">
              <button
                type="button"
                aria-pressed={seasonalEnabled}
                onClick={() => onToggleSeasonal(true)}
              >
                On
              </button>
              <button
                type="button"
                aria-pressed={!seasonalEnabled}
                onClick={() => onToggleSeasonal(false)}
              >
                Off
              </button>
            </div>
          </div>
        )}

        <PWAInstallButton
          appName={storeName}
          variant="menu"
          onAfterAction={() => setMenuOpen(false)}
        />

        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setMenuOpen(false)}
          className="sw-mwa"
        >
          <WhatsAppIcon size={18} />
          <span>Chat with us on WhatsApp</span>
        </a>

        <SocialIconsRow whatsappNumber={whatsappNumber} social={social} />
      </aside>
    </>
  );
}
