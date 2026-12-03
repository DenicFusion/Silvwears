import { Tag, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { isPromotionActiveNow } from '../shared/promotions';
import type { Promotion, SeasonalThemeId } from '../shared/types';

interface PromoTopBarProps {
  promotions: Promotion[];
  onSelectDestination?: (destination: string) => void;
  seasonalTheme?: SeasonalThemeId;
  decorHeaderFooter?: boolean;
}

const DISMISS_KEY = 'sw_dismissed_topbar';

export function PromoTopBar({
  promotions,
  onSelectDestination,
  seasonalTheme = 'off',
  decorHeaderFooter = false,
}: PromoTopBarProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [idx, setIdx] = useState(0);

  const activeBars = useMemo(
    () =>
      promotions.filter((p) => isPromotionActiveNow(p) && p.showInTopBar),
    [promotions]
  );

  useEffect(() => {
    if (activeBars.length <= 1) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % activeBars.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [activeBars.length]);

  if (dismissed || activeBars.length === 0) {
    return null;
  }

  const promo = activeBars[idx % activeBars.length];
  if (!promo) return null;

  const isChristmasRibbon = seasonalTheme === 'christmas' && decorHeaderFooter;
  const text = promo.message?.trim()
    ? `${promo.title} — ${promo.message.trim()}`
    : promo.title;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div
      className={`sw-topbar ${isChristmasRibbon ? 'sw-topbar-christmas' : ''}`}
      role="region"
      aria-label="Promotion announcement"
    >
      <div className="sw-topbar-inner">
        {isChristmasRibbon && (
          <svg
            aria-hidden="true"
            viewBox="0 0 28 20"
            className="h-4 w-5 shrink-0"
          >
            <path
              d="M14 10 C10 4, 2 3, 2 9 C2 14, 9 13, 14 10 Z M14 10 C18 4, 26 3, 26 9 C26 14, 19 13, 14 10 Z"
              fill="#D6453D"
            />
            <circle cx="14" cy="10" r="2.8" fill="#F2C14E" />
          </svg>
        )}

        <button
          type="button"
          onClick={() => onSelectDestination?.(promo.buttonDestination || 'All')}
          className="sw-topbar-btn"
        >
          {!isChristmasRibbon && <Tag size={13} className="shrink-0 opacity-85" />}
          <span className="truncate">{text}</span>
          {promo.buttonLabel?.trim() && (
            <span className="sw-topbar-cta">{promo.buttonLabel.trim()}</span>
          )}
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss promotion banner"
          className="sw-topbar-close"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
