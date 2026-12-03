import { Link } from 'react-router-dom';
import type { PublicProduct } from '../lib/api';
import { getCategoryPattern, getProductSizes } from '../shared/defaults';
import { getProductSalePricing } from '../shared/promotions';
import { formatMoney, makeCartKey, type Promotion } from '../shared/types';

interface ProductCardProps {
  product: PublicProduct;
  currency: string;
  promotions?: Promotion[];
  featured?: boolean;
  oneSizeQty: number;
  totalProductQty: number;
  onAddOneSize: (productId: string) => void;
  onAdjustOneSize: (cartKey: string, delta: number) => void;
}

export function ProductCard({
  product,
  currency,
  promotions = [],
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
  const displayTitle = product.shortName?.trim() || product.name;
  const atStockLimit =
    typeof product.stockQty === 'number' && totalProductQty >= product.stockQty;
  const sale = getProductSalePricing(product, promotions);

  return (
    <article className={`sw-card ${featured ? 'sw-card-feat' : ''}`}>
      <Link
        to={productUrl}
        className="sw-card-ph w-full text-left no-underline"
        style={{ background: getCategoryPattern(product.cat) }}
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
        {sale.discountPercent > 0 && (
          <span className="sw-sale-badge">-{sale.discountPercent}%</span>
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
