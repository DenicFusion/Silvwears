import { useEffect, useState } from 'react';
import { CATEGORY_PATTERNS } from '../shared/defaults';
import type { BannerSlide, Category } from '../shared/types';

interface HeroCarouselProps {
  slides: BannerSlide[];
  catImages: Partial<Record<Category, string>>;
  onSelectCategory: (cat: Category) => void;
}

export function HeroCarousel({
  slides,
  catImages,
  onSelectCategory,
}: HeroCarouselProps) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const safeIndex = slides.length > 0 ? index % slides.length : 0;
  const active = slides[safeIndex];
  if (!active) return null;

  const go = (next: number) => {
    setIndex((next + slides.length) % slides.length);
  };

  const bgImg = active.img || catImages[active.c];
  const HeadingTag = safeIndex === 0 ? 'h1' : 'h2';

  return (
    <section
      className="sw-banner"
      aria-roledescription="carousel"
      aria-label="Featured collections"
    >
      <div className="sw-slide">
        <div
          className="absolute inset-0"
          style={{ background: CATEGORY_PATTERNS[active.c] }}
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

        <div className="sw-wrap relative z-10 w-full pt-[60px] pb-[72px]">
          <HeadingTag className="font-display max-w-[12ch] text-[clamp(44px,9vw,104px)] font-extrabold leading-none tracking-[-0.025em] text-white">
            {active.t}
          </HeadingTag>
          <p className="mt-3.5 max-w-[38ch] text-[18px] text-[#DADCEB]">
            {active.d}
          </p>
          <button
            type="button"
            onClick={() => onSelectCategory(active.c)}
            className="mt-[22px] cursor-pointer rounded-full border-0 bg-[#E0B84A] px-[26px] py-[13px] font-bold text-[#1B1405] transition hover:brightness-95"
          >
            Shop {active.c.toLowerCase()}
          </button>
        </div>
      </div>

      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(safeIndex - 1)}
            aria-label="Previous slide"
            className="absolute top-[42%] left-3 z-20 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[#0E0B1C]/50 text-[26px] leading-none text-white transition hover:bg-[#0E0B1C]/80"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => go(safeIndex + 1)}
            aria-label="Next slide"
            className="absolute top-[42%] right-3 z-20 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[#0E0B1C]/50 text-[26px] leading-none text-white transition hover:bg-[#0E0B1C]/80"
          >
            ›
          </button>
          <div className="absolute right-0 bottom-[22px] left-0 z-20 flex justify-center gap-2">
            {slides.map((s, i) => {
              const isCurrent = i === safeIndex;
              return (
                <button
                  key={`${s.c}-${i}`}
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
