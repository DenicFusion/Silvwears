import { useEffect, useMemo, useState } from 'react';
import { isPromotionActiveNow } from '../shared/promotions';
import type { Promotion, SeasonalThemeId } from '../shared/types';

interface PromoTopBarProps {
  promotions: Promotion[];
  onSelectDestination?: (destination: string) => void;
  seasonalTheme?: SeasonalThemeId;
  decorHeaderFooter?: boolean;
}

export function PromoTopBar({
  promotions,
  onSelectDestination,
  seasonalTheme = 'off',
  decorHeaderFooter = false,
}: PromoTopBarProps) {
  const [idx, setIdx] = useState(0);

  const activeBars = useMemo(
    () => promotions.filter((p) => isPromotionActiveNow(p) && p.showInTopBar),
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

  if (activeBars.length === 0) {
    return null;
  }

  const promo = activeBars[idx % activeBars.length];
  if (!promo) return null;

  const isChristmasRibbon = seasonalTheme === 'christmas' && decorHeaderFooter;

  return (
    <div
      className={`sw-promobar ${isChristmasRibbon ? 'sw-promobar-christmas' : ''}`}
      role="region"
      aria-label="Promotion announcement"
    >
      <button
        type="button"
        onClick={() => onSelectDestination?.(promo.buttonDestination || 'All')}
        className="sw-promobar-link"
      >
        <b>{promo.title}</b>
        {promo.message?.trim() ? ` ${promo.message.trim()}` : ''}
      </button>
    </div>
  );
}
