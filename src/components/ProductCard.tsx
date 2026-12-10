import { Check, Heart, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type TouchEvent } from 'react';
import { Link } from 'react-router-dom';
import type { PublicProduct } from '../lib/api';
import { getCategoryPattern, getProductSizes } from '../shared/defaults';
import { getProductSalePricing } from '../shared/promotions';
import { formatMoney, makeCartKey, type Promotion } from '../shared/types';

interface ProductCardProps {
  product: PublicProduct;
  currency: string;
  storeName?: string;
  promotions?: Promotion[];
  featured?: boolean;
  oneSizeQty: number;
  totalProductQty: number;
  wishlisted?: boolean;
  onToggleWishlist?: (productId: string) => void;
  onAddOneSize: (productId: string) => void;
  onAdjustOneSize: (cartKey: string, delta: number) => void;
}

export function ProductCard({
  product,
  currency,
  storeName = 'Silv Wears',
  promotions = [],
  featured = false,
  oneSizeQty,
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

  const images = product.images || [];
  const hasMultipleImages = images.length > 1;
  const sizes = getProductSizes(product);
  const hasSizes = sizes.length > 0;
  const productUrl = `/product/${encodeURIComponent(product.slug || product.id)}`;
  const displayTitle = product.shortName?.trim() || product.name;
  const atStockLimit =
    typeof product.stockQty === 'number' && totalProductQty >= product.stockQty;
  const sale = getProductSalePricing(product, promotions);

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
    if (!hasMultipleImages || !inView || hovered) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setImgIdx((prev) => (prev + 1) % images.length);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [hasMultipleImages, inView, hovered, images.length]);

  useEffect(() => {
    if (imgIdx >= images.length && images.length > 0) {
      setImgIdx(0);
    }
  }, [imgIdx, images.length]);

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
    const shareUrl = `${window.location.origin}${productUrl}`;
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
          ) : hasSizes ? (
            <Link to={productUrl} className="sw-card-add transition hover:brightness-110">
              Select size
            </Link>
          ) : oneSizeQty > 0 ? (
            <div
              className="sw-stp sw-card-stp"
              role="group"
              aria-label={`Quantity for ${product.name}`}
            >
              <button
                type="button"
                onClick={() => onAdjustOneSize(makeCartKey(product.id), -1)}
                aria-label={`Remove one ${product.name}`}
              >
                −
              </button>
              <b>{oneSizeQty}</b>
              <button
                type="button"
                disabled={atStockLimit}
                onClick={() => onAdjustOneSize(makeCartKey(product.id), 1)}
                aria-label={`Add one ${product.name}`}
              >
                +
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAddOneSize(product.id)}
              aria-label={`Add ${product.name} to cart`}
              className="sw-card-add transition hover:brightness-110"
            >
              Add
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
