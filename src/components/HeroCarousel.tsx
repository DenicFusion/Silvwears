import { useEffect, useMemo, useState } from 'react';
import { getCategoryPattern } from '../shared/defaults';
import { isPromotionActiveNow } from '../shared/promotions';
import type {
  BannerSlide,
  Category,
  Promotion,
  SeasonalThemeId,
} from '../shared/types';

const SEASON_EMOJI: Partial<Record<SeasonalThemeId, string>> = {
  christmas: '🎄',
  new_year: '🎆',
  valentine: '💗',
  easter: '🐣',
  eid: '🌙',
  halloween: '🎃',
  black_friday: '🏷️',
  independence_day: '🇳🇬',
};

const PROMO_GRADIENT =
  'linear-gradient(135deg, #C2410C, #7C2D5B 60%, #1E1B4B)';

interface HeroCarouselProps {
  slides: BannerSlide[];
  promotions?: Promotion[];
  catImages: Partial<Record<Category, string>>;
  onSelectCategory: (destination: string) => void;
  seasonalTheme?: SeasonalThemeId;
  decorHeaderFooter?: boolean;
}

export function HeroCarousel({
  slides,
  promotions = [],
  catImages,
  onSelectCategory,
  seasonalTheme = 'off',
  decorHeaderFooter = false,
}: HeroCarouselProps) {
  const [index, setIndex] = useState(0);

  const combinedSlides = useMemo<BannerSlide[]>(() => {
    const promoSlides: BannerSlide[] = promotions
      .filter((p) => isPromotionActiveNow(p) && p.showAsBannerSlide)
      .map((p) => {
        const dest = p.buttonDestination?.trim() || 'All';
        const fallbackCat =
          dest !== 'All' ? dest : slides[0]?.c || 'Women';
        const promoImg =
          dest !== 'All' ? catImages[dest] || '' : '';
        return {
          c: fallbackCat,
          t: p.title,
          d: p.message?.trim() || p.title,
          btn: p.buttonLabel?.trim() || 'Shop now',
          to: dest,
          img: promoImg,
          promoId: p.id,
        };
      });

    return [...promoSlides, ...slides];
  }, [slides, promotions, catImages]);

  useEffect(() => {
    if (combinedSlides.length <= 1) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % combinedSlides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [combinedSlides.length]);

  const safeIndex =
    combinedSlides.length > 0 ? index % combinedSlides.length : 0;
  const active = combinedSlides[safeIndex];
  if (!active) return null;

  const go = (next: number) => {
    setIndex((next + combinedSlides.length) % combinedSlides.length);
  };

  const bgImg = active.promoId ? active.img : active.img || catImages[active.c];
  const bgStyle = active.promoId
    ? PROMO_GRADIENT
    : getCategoryPattern(active.c);
  const HeadingTag = safeIndex === 0 ? 'h1' : 'h2';
  const ctaLabel =
    active.btn?.trim() || `Shop ${active.c.toLowerCase()}`;
  const ctaDestination = active.to?.trim() || active.c;
  const badgeEmoji =
    decorHeaderFooter && seasonalTheme !== 'off'
      ? SEASON_EMOJI[seasonalTheme]
      : undefined;

  return (
    <section
      className="sw-banner"
      aria-roledescription="carousel"
      aria-label="Featured collections"
    >
      {badgeEmoji && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2.5 right-4 z-[2] text-[30px] leading-none select-none"
        >
          {badgeEmoji}
        </span>
      )}

      <div className="sw-slide">
        <div
          className="absolute inset-0"
          style={{ background: bgStyle }}
        >
          {bgImg && (
            <img
              src={bgImg}
              alt={active.t}
              referrerPolicy="no-referrer"
              className="block h-full w-full object-cover"
            />
          )}
        </div>

        <div className="sw-wrap relative z-[1] w-full px-14 pt-10 pb-16 sm:px-20">
          <HeadingTag className="font-display max-w-[12ch] text-[clamp(36px,8.5vw,96px)] font-extrabold leading-none tracking-[-0.025em] text-white">
            {active.t}
          </HeadingTag>
          <p className="mt-3.5 max-w-[38ch] text-[17px] text-[#DADCEB] sm:text-[18px]">
            {active.d}
          </p>
          <button
            type="button"
            onClick={() => onSelectCategory(ctaDestination)}
            className="sw-banner-cta relative mt-[18px] inline-flex cursor-pointer items-center justify-center rounded-full border-0 bg-[#E0B84A] px-[22px] py-[11px] text-[15px] font-bold text-[#1B1405] transition hover:brightness-95"
          >
            {ctaLabel}
          </button>
        </div>
      </div>

      {combinedSlides.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(safeIndex - 1)}
            aria-label="Previous slide"
            className="absolute top-1/2 left-2.5 z-[2] flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[#0E0B1C]/50 text-[22px] leading-none text-white transition hover:bg-[#0E0B1C]/80 sm:left-4 sm:h-11 sm:w-11 sm:text-[26px]"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => go(safeIndex + 1)}
            aria-label="Next slide"
            className="absolute top-1/2 right-2.5 z-[2] flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[#0E0B1C]/50 text-[22px] leading-none text-white transition hover:bg-[#0E0B1C]/80 sm:right-4 sm:h-11 sm:w-11 sm:text-[26px]"
          >
            ›
          </button>
          <div className="absolute right-0 bottom-[18px] left-0 z-[2] flex justify-center gap-2">
            {combinedSlides.map((s, i) => {
              const isCurrent = i === safeIndex;
              return (
                <button
                  key={`${s.promoId || s.c}-${i}`}
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Slide ${i + 1}`}
                  aria-current={isCurrent ? 'true' : 'false'}
                  className={`h-2.5 cursor-pointer rounded-full border-0 p-0 transition-all ${
                    isCurrent ? 'w-9 bg-[#E0B84A]' : 'w-2.5 bg-[#6A7290]'
                  }`}
                />
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
