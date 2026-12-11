import { Heart, ShoppingBag, Trash2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { PublicProduct } from '../lib/api';
import { getCategoryPattern, getProductSizes } from '../shared/defaults';
import { getProductSalePricing } from '../shared/promotions';
import {
  formatMoney,
  normalizeHexColor,
  type CurrencyCode,
  type Promotion,
} from '../shared/types';

interface WishlistDrawerProps {
  open: boolean;
  onClose: () => void;
  wishlistIds: string[];
  products: PublicProduct[];
  promotions?: Promotion[];
  currency: CurrencyCode;
  cartCount: number;
  getProductTotalQty: (productId: string) => number;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (productId: string, color?: string) => void;
  onOpenCart: () => void;
}

export function WishlistDrawer({
  open,
  onClose,
  wishlistIds,
  products,
  promotions = [],
  currency,
  cartCount,
  getProductTotalQty,
  onToggleWishlist,
  onAddToCart,
  onOpenCart,
}: WishlistDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      closeBtnRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const savedProducts = wishlistIds
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is PublicProduct => Boolean(p));

  return (
    <>
      <div
        className={`sw-scrim ${open ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`sw-drawer ${open ? 'open' : ''}`}
        aria-label="Saved wishlist"
        aria-hidden={!open}
      >
        <div className="flex items-center justify-between pb-3">
          <div className="flex items-center gap-2">
            <Heart size={22} className="fill-[#E11D48] text-[#E11D48]" />
            <h2 className="font-display text-[26px] font-extrabold">
              Saved items
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close saved wishlist"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-[var(--line)] bg-transparent text-[var(--ink)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto border-t border-[var(--line)] pr-0.5">
          {savedProducts.length === 0 ? (
            <div className="py-10 text-center">
              <Heart
                size={36}
                className="mx-auto mb-3 text-[var(--muted)] opacity-45"
              />
              <p className="font-semibold">No saved items yet</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Tap the heart on any item to keep it saved for your next visit.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {savedProducts.map((product) => {
                const img = product.images?.[0];
                const sizes = getProductSizes(product);
                const hasSizes = sizes.length > 0;
                const colors = Array.isArray(product.colors) ? product.colors : [];
                const hasMultiColors = colors.length > 1;
                const singleColor = colors.length === 1 ? colors[0].name : undefined;
                const sale = getProductSalePricing(product, promotions);
                const qtyInCart = getProductTotalQty(product.id);
                const atStockLimit =
                  typeof product.stockQty === 'number' &&
                  qtyInCart >= product.stockQty;
                const productUrl = `/product/${encodeURIComponent(product.slug || product.id)}`;

                return (
                  <div
                    key={product.id}
                    className="flex items-center gap-3 py-3.5"
                  >
                    <Link
                      to={productUrl}
                      onClick={onClose}
                      className="h-16 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--line)]"
                      style={{ background: getCategoryPattern(product.cat) }}
                    >
                      {img && (
                        <img
                          src={img}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      )}
                    </Link>

                    <div className="min-w-0 flex-1">
                      <Link
                        to={productUrl}
                        onClick={onClose}
                        className="block truncate font-semibold text-[var(--ink)] no-underline hover:underline"
                      >
                        {product.shortName?.trim() || product.name}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5 text-sm">
                        <span className="font-bold">
                          {formatMoney(sale.finalPriceCents, currency)}
                        </span>
                        {sale.discountPercent > 0 && (
                          <span className="text-xs text-[var(--muted)] line-through">
                            {formatMoney(sale.basePriceCents, currency)}
                          </span>
                        )}
                      </div>
                      {colors.length > 0 && (
                        <div className="mt-1 flex items-center gap-1">
                          {colors.slice(0, 5).map((c) => (
                            <span
                              key={c.name}
                              title={c.name}
                              className="inline-block h-2.5 w-2.5 rounded-full border border-black/25"
                              style={{ backgroundColor: normalizeHexColor(c.hex) }}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {product.outOfStock ? (
                        <span className="rounded-full bg-[var(--bg)] px-2.5 py-1 text-xs font-semibold text-[var(--muted)]">
                          Sold out
                        </span>
                      ) : hasSizes || hasMultiColors ? (
                        <Link
                          to={productUrl}
                          onClick={onClose}
                          className="sw-btn-primary px-3 py-1.5 text-xs no-underline"
                        >
                          {hasSizes && hasMultiColors
                            ? 'Options'
                            : hasSizes
                              ? 'Size'
                              : 'Color'}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={atStockLimit}
                          onClick={() => onAddToCart(product.id, singleColor)}
                          className="sw-btn-primary px-3 py-1.5 text-xs"
                        >
                          {atStockLimit
                            ? 'Max'
                            : qtyInCart > 0
                              ? `Add (${qtyInCart})`
                              : 'Add'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onToggleWishlist(product.id)}
                        aria-label={`Remove ${product.name} from wishlist`}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--line)] bg-transparent text-[var(--muted)] hover:text-[#D6453D]"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 pt-3">
          {cartCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCart();
              }}
              className="sw-btn-primary flex items-center justify-center gap-2 py-3 text-[15px]"
            >
              <ShoppingBag size={17} />
              <span>View cart ({cartCount})</span>
            </button>
          )}
          <button type="button" onClick={onClose} className="sw-btn-outline py-2.5">
            Continue shopping
          </button>
        </div>
      </aside>
    </>
  );
}
