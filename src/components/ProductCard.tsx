import { Link } from 'react-router-dom';
import type { PublicProduct } from '../lib/api';
import { CATEGORY_PATTERNS, getProductSizes } from '../shared/defaults';
import { formatMoney, makeCartKey } from '../shared/types';

interface ProductCardProps {
  product: PublicProduct;
  currency: string;
  featured?: boolean;
  oneSizeQty: number;
  totalProductQty: number;
  onAddOneSize: (productId: string) => void;
  onAdjustOneSize: (cartKey: string, delta: number) => void;
}

export function ProductCard({
  product,
  currency,
  featured = false,
  oneSizeQty,
  totalProductQty,
  onAddOneSize,
  onAdjustOneSize,
}: ProductCardProps) {
  const primaryImg = product.images?.[0];
  const sizes = getProductSizes(product);
  const hasSizes = sizes.length > 0;
  const productUrl = `/product/${encodeURIComponent(product.slug || product.id)}`;
  const atStockLimit =
    typeof product.stockQty === 'number' && totalProductQty >= product.stockQty;

  return (
    <article className={`sw-card ${featured ? 'sw-card-feat' : ''}`}>
      <Link
        to={productUrl}
        className="sw-card-ph w-full text-left no-underline"
        style={{ background: CATEGORY_PATTERNS[product.cat] }}
        aria-label={`View ${product.name}`}
      >
        {primaryImg && (
          <img
            src={primaryImg}
            alt={product.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <span className="relative z-10 rounded-full bg-[#080814]/65 px-[11px] py-1 text-[12px] font-medium text-white">
          {product.cat}
        </span>
        {primaryImg ? (
          product.images.length > 1 ? (
            <span className="relative z-10 rounded-full bg-[#080814]/65 px-2.5 py-0.5 text-[11px] text-white">
              {product.images.length} photos
            </span>
          ) : null
        ) : (
          <span className="relative z-10 text-right text-[12px] text-white opacity-85">
            Photo coming soon
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <Link
          to={productUrl}
          className="text-left text-inherit no-underline hover:underline"
        >
          <h3
            className={`font-display font-bold leading-[1.15] tracking-[-0.01em] ${
              featured
                ? 'text-[clamp(24px,5vw,34px)]'
                : 'text-[16px] md:text-[18px]'
            }`}
          >
            {product.name}
          </h3>
        </Link>

        <div className="mt-auto flex items-center justify-between gap-2">
          <span
            className={`font-bold ${featured ? 'text-[22px]' : 'text-[17px]'}`}
          >
            {formatMoney(product.priceCents, currency)}
          </span>

          {product.outOfStock ? (
            <button
              type="button"
              disabled
              className={`rounded-full border-0 bg-[var(--accent)] font-bold text-[var(--aink)] opacity-50 ${
                featured
                  ? 'px-[22px] py-[11px] text-[14px]'
                  : 'px-3.5 py-2 text-[14px]'
              }`}
            >
              Sold out
            </button>
          ) : hasSizes ? (
            <Link
              to={productUrl}
              className={`inline-flex shrink-0 items-center justify-center rounded-full border-0 bg-[var(--accent)] font-bold text-[var(--aink)] no-underline transition hover:brightness-110 ${
                featured
                  ? 'px-[20px] py-[11px] text-[14px]'
                  : 'px-3.5 py-2 text-[13px]'
              }`}
            >
              Select size
            </Link>
          ) : oneSizeQty > 0 ? (
            <div
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent)] p-1 text-[var(--aink)]"
              role="group"
              aria-label={`Quantity for ${product.name}`}
            >
              <button
                type="button"
                onClick={() => onAdjustOneSize(makeCartKey(product.id), -1)}
                aria-label={`Remove one ${product.name}`}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[16px] font-bold text-inherit transition hover:bg-black/15"
              >
                −
              </button>
              <span className="min-w-[18px] text-center text-[14px] font-bold">
                {oneSizeQty}
              </span>
              <button
                type="button"
                disabled={atStockLimit}
                onClick={() => onAdjustOneSize(makeCartKey(product.id), 1)}
                aria-label={`Add one ${product.name}`}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-[16px] font-bold text-inherit transition hover:bg-black/15 disabled:cursor-not-allowed disabled:opacity-40"
              >
                +
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onAddOneSize(product.id)}
              aria-label={`Add ${product.name} to cart`}
              className={`cursor-pointer rounded-full border-0 bg-[var(--accent)] font-bold text-[var(--aink)] transition hover:brightness-110 ${
                featured
                  ? 'px-[22px] py-[11px] text-[14px]'
                  : 'px-3.5 py-2 text-[14px]'
              }`}
            >
              Add
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
