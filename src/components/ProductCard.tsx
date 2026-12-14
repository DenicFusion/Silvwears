import { Check, Heart, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import type { PublicProduct } from '../lib/api';
import { getCategoryPattern, getProductSizes } from '../shared/defaults';
import { getProductSalePricing } from '../shared/promotions';
import {
  formatMoney,
  makeCartKey,
  normalizeHexColor,
  type Promotion,
} from '../shared/types';

interface ProductCardProps {
  product: PublicProduct;
  currency: string;
  storeName?: string;
  promotions?: Promotion[];
  featured?: boolean;
  oneSizeQty: number;
  getLineQty?: (productId: string, size?: string, color?: string) => number;
  totalProductQty: number;
  wishlisted?: boolean;
  onToggleWishlist?: (productId: string) => void;
  onAddOneSize: (productId: string, color?: string) => void;
  onAdjustOneSize: (cartKey: string, delta: number) => void;
}

export function ProductCard({
  product,
  currency,
  storeName = 'Silv Wears',
  promotions = [],
  featured = false,
  oneSizeQty,
  getLineQty,
  totalProductQty,
  wishlisted = false,
  onToggleWishlist,
  onAddOneSize,
  onAdjustOneSize,
}: ProductCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const touchStartX = useRef<number | null>(null);
  const [imgIdx, setImgIdx] = useState(0);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedColorIdx, setSelectedColorIdx] = useState<number | null>(null);

  const colors = Array.isArray(product.colors) ? product.colors : [];
  const images = (() => {
    const base = Array.isArray(product.images) ? product.images : [];
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const src of base) {
      if (src && !seen.has(src)) {
        seen.add(src);
        merged.push(src);
      }
    }
    for (const c of colors) {
      const cImg = c.imageUrl?.trim();
      if (cImg && !seen.has(cImg)) {
        seen.add(cImg);
        merged.push(cImg);
      }
    }
    return merged;
  })();
  const hasMultipleImages = images.length > 1;
  const sizes = getProductSizes(product);
  const hasSizes = sizes.length > 0;
  const hasColors = colors.length > 0;
  const hasMultipleColors = colors.length > 1;

  const activeColor =
    selectedColorIdx !== null && colors[selectedColorIdx]
      ? colors[selectedColorIdx]
      : colors.length === 1
        ? colors[0]
        : null;
  const activeColorName = activeColor?.name;

  const baseProductUrl = `/product/${encodeURIComponent(product.slug || product.id)}`;
  const productUrl = activeColorName
    ? `${baseProductUrl}?color=${encodeURIComponent(activeColorName)}`
    : baseProductUrl;
  const selectProductUrl = activeColorName
    ? `${baseProductUrl}?color=${encodeURIComponent(activeColorName)}&select=1`
    : `${baseProductUrl}?select=1`;
  const displayTitle = product.shortName?.trim() || product.name;
  const atStockLimit =
    typeof product.stockQty === 'number' && totalProductQty >= product.stockQty;
  const sale = getProductSalePricing(product, promotions);
  const activeQty =
    getLineQty && activeColorName
      ? getLineQty(product.id, undefined, activeColorName)
      : oneSizeQty;
  const needsOptionPage =
    hasSizes || (hasMultipleColors && selectedColorIdx === null);

  // Observe card visibility as shopper scrolls on home/shop so multi-image cards auto-swipe
  useEffect(() => {
    if (!hasMultipleImages) return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.35 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMultipleImages]);

  useEffect(() => {
    if (!hasMultipleImages || !inView || hovered || selectedColorIdx !== null) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setImgIdx((prev) => (prev + 1) % images.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [hasMultipleImages, inView, hovered, selectedColorIdx, images.length]);

  useEffect(() => {
    if (imgIdx >= images.length && images.length > 0) {
      setImgIdx(0);
    }
  }, [imgIdx, images.length]);

  const handleSelectSwatch = (cIdx: number) => {
    setSelectedColorIdx(cIdx);
    const chosen = colors[cIdx];
    if (chosen?.imageUrl) {
      const matchedImgIdx = images.indexOf(chosen.imageUrl);
      if (matchedImgIdx >= 0) {
        setImgIdx(matchedImgIdx);
        return;
      }
    }
    if (images.length > 1) {
      setImgIdx(cIdx % images.length);
    }
  };

  const handleTouchStart = (e: TouchEvent) => {
    if (!hasMultipleImages) return;
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: TouchEvent) => {
    if (!hasMultipleImages || touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const diff = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(diff) > 35) {
      setImgIdx((prev) =>
        diff < 0
          ? (prev + 1) % images.length
          : (prev - 1 + images.length) % images.length
      );
    }
  };

  const handleShare = async (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const shareUrl = `${window.location.origin}${baseProductUrl}`;
    const shareData = {
      title: `${product.name} — ${storeName}`,
      text: `Check out ${product.name} on ${storeName}`,
      url: shareUrl,
    };
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share(shareData);
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard failures
    }
  };

  const handleToggleHeart = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onToggleWishlist?.(product.id);
  };

  const activeDot = images.length > 0 ? imgIdx % images.length : 0;

  return (
    <article
      ref={cardRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`sw-card ${featured ? 'sw-card-feat' : ''}`}
    >
      <Link
        to={productUrl}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="sw-card-ph w-full text-left no-underline"
        style={{ background: getCategoryPattern(product.cat) }}
        aria-label={`View ${product.name}`}
      >
        {images.length > 0 && (
          <div className="absolute inset-0 overflow-hidden">
            <div
              className="flex h-full w-full transition-transform duration-500 ease-out"
              style={{ transform: `translate3d(-${activeDot * 100}%, 0, 0)` }}
            >
              {images.map((src, idx) => (
                <img
                  key={`${src}-${idx}`}
                  src={src}
                  alt={idx === 0 ? product.name : ''}
                  loading={idx === 0 ? 'lazy' : 'eager'}
                  referrerPolicy="no-referrer"
                  className="h-full w-full shrink-0 object-cover"
                />
              ))}
            </div>
          </div>
        )}

        {/* Top-left Wishlist + Share controls */}
        <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5">
          {onToggleWishlist && (
            <button
              type="button"
              onClick={handleToggleHeart}
              aria-label={
                wishlisted
                  ? `Remove ${product.name} from saved items`
                  : `Save ${product.name} to wishlist`
              }
              aria-pressed={wishlisted}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0 bg-[#080814]/55 text-white backdrop-blur-sm transition hover:bg-[#080814]/80"
            >
              <Heart
                size={15}
                className={wishlisted ? 'fill-[#FF4D6D] text-[#FF4D6D]' : 'text-white'}
              />
            </button>
          )}
          <button
            type="button"
            onClick={handleShare}
            aria-label={`Share ${product.name}`}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0 bg-[#080814]/55 text-white backdrop-blur-sm transition hover:bg-[#080814]/80"
          >
            {copied ? (
              <Check size={14} className="text-[#4ADE80]" />
            ) : (
              <Share2 size={14} />
            )}
          </button>
        </div>

        {copied && (
          <span className="absolute top-12 left-2.5 z-10 rounded-full bg-[#080814]/85 px-2.5 py-0.5 text-[11px] font-semibold text-white">
            Link copied
          </span>
        )}

        {sale.discountPercent > 0 && (
          <span className="sw-sale-badge">-{sale.discountPercent}%</span>
        )}

        <span className="relative z-10 rounded-full bg-[#080814]/65 px-[11px] py-1 text-[12px] font-medium text-white">
          {product.cat}
        </span>

        {images.length > 0 ? (
          hasMultipleImages ? (
            <span
              aria-hidden="true"
              className="relative z-10 flex items-center gap-1 rounded-full bg-[#080814]/55 px-2 py-1 backdrop-blur-sm"
            >
              {images.slice(0, 5).map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === activeDot ? 'w-3 bg-white' : 'w-1.5 bg-white/50'
                  }`}
                />
              ))}
            </span>
          ) : null
        ) : (
          <span className="relative z-10 text-right text-[12px] text-white opacity-85">
            Photo coming soon
          </span>
        )}
      </Link>

      <div className="sw-card-info">
        <Link
          to={productUrl}
          className="text-left text-inherit no-underline hover:underline"
        >
          <h3 className="sw-card-title">{displayTitle}</h3>
        </Link>

        {hasColors && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label={`Colors for ${product.name}`}
          >
            {colors.slice(0, 5).map((c, cIdx) => {
              const isSelected =
                selectedColorIdx === cIdx ||
                (colors.length === 1 && selectedColorIdx === null);
              return (
                <button
                  key={c.name}
                  type="button"
                  title={c.name}
                  aria-label={`Select color ${c.name}`}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectSwatch(cIdx)}
                  className={`h-4 w-4 cursor-pointer rounded-full border p-0 transition ${
                    isSelected
                      ? 'scale-110 border-[var(--ink)] ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--surface)]'
                      : 'border-black/25 hover:scale-110'
                  }`}
                  style={{ backgroundColor: normalizeHexColor(c.hex) }}
                />
              );
            })}
            {colors.length > 5 && (
              <span className="text-[11px] font-medium text-[var(--muted)]">
                +{colors.length - 5}
              </span>
            )}
          </div>
        )}

        <div className="sw-card-row">
          <div className="flex flex-wrap items-baseline gap-1.5">
            <span
              className={`font-bold ${featured ? 'text-[20px]' : 'text-[17px]'}`}
            >
              {formatMoney(sale.finalPriceCents, currency)}
            </span>
            {sale.discountPercent > 0 && (
              <span className="text-[13px] text-[var(--muted)] line-through">
                {formatMoney(sale.basePriceCents, currency)}
              </span>
            )}
          </div>

          {product.outOfStock ? (
            <button type="button" disabled className="sw-card-add">
              Sold out
            </button>
          ) : needsOptionPage ? (
            <Link to={selectProductUrl} className="sw-card-add transition hover:brightness-110">
              Add to cart
            </Link>
          ) : activeQty > 0 ? (
            <div
              className="sw-stp sw-card-stp"
              role="group"
              aria-label={`Quantity for ${product.name}`}
            >
              <button
                type="button"
                onClick={() =>
                  onAdjustOneSize(makeCartKey(product.id, undefined, activeColorName), -1)
                }
                aria-label={`Remove one ${product.name}`}
              >
                −
              </button>
              <b>{activeQty}</b>
              <button
                type="button"
                disabled={atStockLimit}
                onClick={() =>
                  onAdjustOneSize(makeCartKey(product.id, undefined, activeColorName), 1)
                }
                aria-label={`Add one ${product.name}`}
              >
                +
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAddOneSize(product.id, activeColorName)}
              aria-label={`Add ${product.name} to cart`}
              className="sw-card-add transition hover:brightness-110"
            >
              Add to cart
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
