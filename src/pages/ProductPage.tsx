import { ArrowLeft, Check, ChevronLeft, ChevronRight, Heart, Share2, ShoppingBag } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ProductCard } from '../components/ProductCard';
import { PromoTopBar } from '../components/PromoTopBar';
import { StoreFooter } from '../components/StoreFooter';
import { StoreHeader } from '../components/StoreHeader';
import { useStore } from '../lib/StoreContext';
import { useTheme } from '../lib/useTheme';
import { getCategoryPattern, getProductSizes } from '../shared/defaults';
import { getProductSalePricing } from '../shared/promotions';
import { formatMoney, makeCartKey, normalizeHexColor } from '../shared/types';

const DEFAULT_TITLE = 'Silv Wears — Clothing & accessories for the whole family';

function isLightHexColor(hex: string): boolean {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.68;
}

export function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const {
    settings,
    products,
    promotions,
    loading,
    error,
    refreshStorefront,
    cartCount,
    setDrawerOpen,
    wishlistCount,
    setWishlistOpen,
    isWishlisted,
    toggleWishlist,
    getLineQty,
    getProductTotalQty,
    addToCart,
    adjustQty,
    activeSeasonalTheme,
    seasonalEnabled,
    setSeasonalEnabled,
  } = useStore();

  const product = useMemo(
    () =>
      products.find((p) => p.id === id || (Boolean(p.slug) && p.slug === id)) ||
      null,
    [products, id]
  );

  const [photoIdx, setPhotoIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [colorError, setColorError] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const selectPromptedRef = useRef<string>('');

  const colors = useMemo(
    () => (product && Array.isArray(product.colors) ? product.colors : []),
    [product]
  );
  const hasColors = colors.length > 0;
  const images = useMemo(() => {
    const base = Array.isArray(product?.images) ? product.images : [];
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
  }, [product, colors]);

  useEffect(() => {
    setPhotoIdx(0);
    setSelectedSize('');
    setSelectedColor('');
    setSizeError(null);
    setColorError(null);
    selectPromptedRef.current = '';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [id]);

  // Sync optional ?color= param, single-color auto-select, and ?select=1 prompt once per entry
  useEffect(() => {
    if (!product) return;
    const paramColor = searchParams.get('color')?.trim();
    const wantsOptionPrompt = searchParams.get('select') === '1';
    let resolvedMatchedColor = '';

    if (colors.length > 0) {
      if (paramColor) {
        const matched = colors.find(
          (c) => c.name.toLowerCase() === paramColor.toLowerCase()
        );
        if (matched) {
          resolvedMatchedColor = matched.name;
          setSelectedColor(matched.name);
          if (matched.imageUrl) {
            const idx = images.indexOf(matched.imageUrl);
            if (idx >= 0) setPhotoIdx(idx);
          }
        }
      } else if (colors.length === 1 && !selectedColor) {
        resolvedMatchedColor = colors[0].name;
        setSelectedColor(colors[0].name);
      }
    }

    const promptKey = `${product.id}:${searchParams.toString()}`;
    if (wantsOptionPrompt && !product.outOfStock && selectPromptedRef.current !== promptKey) {
      selectPromptedRef.current = promptKey;
      const productSizes = getProductSizes(product);
      const hasResolvedColor = Boolean(resolvedMatchedColor || selectedColor);
      if (colors.length > 1 && !hasResolvedColor) {
        setColorError('Please select a color to add to cart.');
      }
      if (productSizes.length > 0 && !selectedSize) {
        setSizeError('Please select a size to add to cart.');
      }
    }
  }, [product, colors, images, searchParams, selectedColor, selectedSize]);

  useEffect(() => {
    if (product) {
      document.title = `${product.name} — ${settings.storeName}`;
    } else if (!loading) {
      document.title = `Item not found — ${settings.storeName}`;
    }
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [product, loading, settings.storeName]);

  const sizes = useMemo(
    () => (product ? getProductSizes(product) : []),
    [product]
  );
  const hasSizes = sizes.length > 0;

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    const others = products.filter((p) => p.id !== product.id);
    const sameCat = others.filter((p) => p.cat === product.cat);
    const otherCats = others.filter((p) => p.cat !== product.cat);
    return [...sameCat, ...otherCats].slice(0, 6);
  }, [products, product]);

  const safePhotoIdx = photoIdx < images.length ? photoIdx : 0;
  const activeColorObj = colors.find((c) => c.name === selectedColor);
  const activeImg = images[safePhotoIdx] || activeColorObj?.imageUrl || images[0];

  const resolvedColorParam = hasColors ? selectedColor || undefined : undefined;
  const resolvedSizeParam = hasSizes ? selectedSize || undefined : undefined;

  const activeCartKey = product
    ? (!hasSizes || Boolean(selectedSize)) && (!hasColors || Boolean(selectedColor))
      ? makeCartKey(product.id, resolvedSizeParam, resolvedColorParam)
      : null
    : null;

  const activeQty =
    product && activeCartKey
      ? getLineQty(product.id, resolvedSizeParam, resolvedColorParam)
      : 0;
  const totalProductQty = product ? getProductTotalQty(product.id) : 0;
  const atStockLimit =
    product != null &&
    typeof product.stockQty === 'number' &&
    totalProductQty >= product.stockQty;

  const sale = product ? getProductSalePricing(product, promotions) : null;

  const handleAddClick = () => {
    if (!product || product.outOfStock) return;
    if (hasColors && !selectedColor) {
      setColorError('Please choose a color first.');
      return;
    }
    if (hasSizes && !selectedSize) {
      setSizeError('Please choose a size first.');
      return;
    }
    setColorError(null);
    setSizeError(null);
    addToCart(product.id, resolvedSizeParam, resolvedColorParam);
  };

  const handleShareProduct = async () => {
    if (!product) return;
    const url = window.location.href;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({
          title: `${product.name} — ${settings.storeName}`,
          text: `Check out ${product.name} on ${settings.storeName}`,
          url,
        });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div id="top" className="min-h-screen">
      <PromoTopBar
        promotions={promotions}
        onSelectDestination={(dest) =>
          navigate(`/?cat=${encodeURIComponent(dest)}#shop`)
        }
        seasonalTheme={seasonalEnabled ? activeSeasonalTheme : 'off'}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
      />

      <StoreHeader
        storeName={settings.storeName}
        cartCount={cartCount}
        onOpenCart={() => setDrawerOpen(true)}
        wishlistCount={wishlistCount}
        onOpenWishlist={() => setWishlistOpen(true)}
        theme={theme}
        onSelectTheme={setTheme}
        whatsappNumber={settings.whatsappNumber}
        social={settings.social}
        seasonalTheme={activeSeasonalTheme}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
        seasonalEnabled={seasonalEnabled}
        onToggleSeasonal={setSeasonalEnabled}
      />

      <main className="sw-wrap pt-6 pb-14">
        <div className="mb-5">
          <Link
            to="/#shop"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-[14px] font-bold text-[var(--ink)] no-underline transition hover:border-[var(--ink)]"
          >
            <ArrowLeft size={16} />
            <span>Back to shop</span>
          </Link>
        </div>

        {loading && !product ? (
          <div
            className="grid grid-cols-1 gap-7 md:grid-cols-[1.05fr_1fr]"
            aria-busy="true"
          >
            <div className="aspect-[4/5] w-full animate-pulse rounded-[34px] bg-[var(--line)]/50" />
            <div className="space-y-4 pt-2">
              <div className="h-6 w-24 animate-pulse rounded-full bg-[var(--line)]/60" />
              <div className="h-10 w-3/4 animate-pulse rounded-full bg-[var(--line)]/60" />
              <div className="h-8 w-1/3 animate-pulse rounded-full bg-[var(--line)]/50" />
              <div className="h-20 w-full animate-pulse rounded-3xl bg-[var(--line)]/40" />
            </div>
          </div>
        ) : error && !product ? (
          <div className="rounded-[30px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center">
            <h1 className="font-display text-2xl font-extrabold">
              Could not load this item
            </h1>
            <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={refreshStorefront}
                className="sw-btn-primary"
              >
                Try again
              </button>
              <Link to="/#shop" className="sw-btn-outline no-underline">
                Back to shop
              </Link>
            </div>
          </div>
        ) : !product ? (
          <div className="rounded-[30px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center">
            <h1 className="font-display text-3xl font-extrabold">
              Product not found
            </h1>
            <p className="mt-2 text-[var(--muted)]">
              This item may have been removed or the link may be out of date.
            </p>
            <div className="mt-5">
              <Link to="/#shop" className="sw-btn-primary inline-block no-underline">
                Back to shop
              </Link>
            </div>
          </div>
        ) : (
          <>
            <section className="grid grid-cols-1 gap-7 md:grid-cols-[1.05fr_1fr] md:items-start lg:gap-10">
              {/* Photo Gallery */}
              <div className="space-y-3">
                <div
                  className="sw-pdp-media relative aspect-[4/5] w-full overflow-hidden rounded-[34px] border border-[var(--line)]"
                  style={{ background: getCategoryPattern(product.cat) }}
                >
                  {activeImg ? (
                    <img
                      src={activeImg}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-end justify-end p-5">
                      <span className="text-sm text-white opacity-85">
                        Photo coming soon
                      </span>
                    </div>
                  )}

                  {sale && sale.discountPercent > 0 && (
                    <span className="sw-sale-badge">-{sale.discountPercent}%</span>
                  )}

                  <span className="absolute bottom-3.5 left-3.5 z-10 rounded-full bg-[#080814]/70 px-3 py-1 text-xs font-medium text-white">
                    {product.cat}
                  </span>

                  {product.outOfStock && (
                    <span className="absolute top-3.5 left-3.5 z-10 rounded-full bg-[#12151F]/85 px-3 py-1 text-xs font-bold text-white">
                      Sold out
                    </span>
                  )}

                  {images.length > 1 && (
                    <>
                      <span className="absolute right-3.5 bottom-3.5 z-10 rounded-full bg-[#080814]/70 px-2.5 py-1 text-xs font-medium text-white">
                        {safePhotoIdx + 1} / {images.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoIdx(
                            (safePhotoIdx - 1 + images.length) % images.length
                          )
                        }
                        aria-label="Previous photo"
                        className="absolute top-1/2 left-3 z-10 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-[#080814]/55 text-white transition hover:bg-[#080814]/80"
                      >
                        <ChevronLeft size={20} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoIdx((safePhotoIdx + 1) % images.length)
                        }
                        aria-label="Next photo"
                        className="absolute top-1/2 right-3 z-10 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-[#080814]/55 text-white transition hover:bg-[#080814]/80"
                      >
                        <ChevronRight size={20} />
                      </button>
                    </>
                  )}
                </div>

                {images.length > 1 && (
                  <div
                    className="flex gap-2.5 overflow-x-auto pb-1"
                    role="list"
                    aria-label="Product photos"
                  >
                    {images.map((src, idx) => (
                      <button
                        key={`${src}-${idx}`}
                        type="button"
                        onClick={() => setPhotoIdx(idx)}
                        aria-label={`View photo ${idx + 1} of ${images.length}`}
                        aria-current={idx === safePhotoIdx ? 'true' : undefined}
                        className={`h-20 w-20 shrink-0 cursor-pointer overflow-hidden rounded-[20px] border-2 bg-[var(--surface)] p-0 transition ${
                          idx === safePhotoIdx
                            ? 'border-[var(--accent)] opacity-100'
                            : 'border-[var(--line)] opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={src}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Product Details */}
              <div className="rounded-[34px] border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-block rounded-full border border-[var(--line)] bg-[var(--bg)] px-3 py-1 text-xs font-semibold text-[var(--muted)]">
                      {product.cat}
                    </span>
                    {product.brand && (
                      <span className="text-xs font-semibold tracking-wide text-[var(--muted)]">
                        {product.brand}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleWishlist(product.id)}
                      aria-label={
                        isWishlisted(product.id)
                          ? `Remove ${product.name} from wishlist`
                          : `Save ${product.name} to wishlist`
                      }
                      aria-pressed={isWishlisted(product.id)}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--ink)]"
                    >
                      <Heart
                        size={15}
                        className={
                          isWishlisted(product.id)
                            ? 'fill-[#E11D48] text-[#E11D48]'
                            : ''
                        }
                      />
                      <span>{isWishlisted(product.id) ? 'Saved' : 'Save'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleShareProduct}
                      aria-label={`Share ${product.name}`}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--ink)]"
                    >
                      {copiedShare ? (
                        <>
                          <Check size={14} className="text-[#2E9E6B]" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Share2 size={14} />
                          <span>Share</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <h1 className="font-display mt-3 text-[clamp(28px,4.5vw,44px)] font-extrabold leading-[1.06]">
                  {product.name}
                </h1>

                <div className="mt-3 flex flex-wrap items-baseline gap-3">
                  <span className="font-display text-[28px] font-extrabold">
                    {formatMoney(
                      sale ? sale.finalPriceCents : product.priceCents,
                      settings.currency
                    )}
                  </span>

                  {sale && sale.discountPercent > 0 && (
                    <>
                      <span className="text-lg text-[var(--muted)] line-through">
                        {formatMoney(sale.basePriceCents, settings.currency)}
                      </span>
                      <span className="rounded-full bg-[#D6453D] px-2.5 py-0.5 text-xs font-bold text-white">
                        -{sale.discountPercent}%
                      </span>
                    </>
                  )}

                  {product.outOfStock ? (
                    <span className="rounded-full bg-[#D6453D]/15 px-3 py-1 text-xs font-bold text-[#D6453D]">
                      Sold out
                    </span>
                  ) : typeof product.stockQty === 'number' ? (
                    <span className="text-xs font-medium text-[var(--muted)]">
                      {product.stockQty <= (settings.lowStockThreshold ?? 3)
                        ? `Only ${product.stockQty} left in stock`
                        : `${product.stockQty} available`}
                    </span>
                  ) : null}
                </div>

                {hasColors && (
                  <div className="mt-6">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-sm font-bold">Color</span>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-3"
                      role="group"
                      aria-label="Choose a color"
                    >
                      {colors.map((c) => {
                        const isSelected = selectedColor === c.name;
                        const qtyInColor = getLineQty(
                          product.id,
                          resolvedSizeParam,
                          c.name
                        );
                        const normalizedHex = normalizeHexColor(c.hex);
                        const lightSwatch = isLightHexColor(normalizedHex);
                        return (
                          <button
                            key={c.name}
                            type="button"
                            disabled={product.outOfStock}
                            title={c.name}
                            aria-label={c.name}
                            aria-pressed={isSelected}
                            onClick={() => {
                              setSelectedColor(c.name);
                              setColorError(null);
                              if (c.imageUrl) {
                                const matchedIdx = images.indexOf(c.imageUrl);
                                if (matchedIdx >= 0) {
                                  setPhotoIdx(matchedIdx);
                                }
                              }
                            }}
                            className={`relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border p-0 transition disabled:cursor-not-allowed disabled:opacity-45 ${
                              isSelected
                                ? 'scale-105 border-black/30 ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--surface)]'
                                : 'border-black/25 hover:scale-105'
                            }`}
                            style={{ backgroundColor: normalizedHex }}
                          >
                            {isSelected && (
                              <Check
                                size={16}
                                strokeWidth={2.75}
                                className={lightSwatch ? 'text-[#12151F]' : 'text-white'}
                              />
                            )}
                            {qtyInColor > 0 && (
                              <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--aink)] shadow-sm">
                                {qtyInColor}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {colorError && (
                      <p
                        role="alert"
                        className="mt-2.5 text-sm font-semibold text-[#D6453D]"
                      >
                        {colorError}
                      </p>
                    )}
                  </div>
                )}

                {hasSizes ? (
                  <div className="mt-6">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-sm font-bold">
                        Size
                        {selectedSize ? (
                          <span className="ml-1.5 font-normal text-[var(--muted)]">
                            — {selectedSize}
                          </span>
                        ) : null}
                      </span>
                    </div>

                    <div
                      className="flex flex-wrap gap-2"
                      role="group"
                      aria-label="Choose a size"
                    >
                      {sizes.map((sz) => {
                        const qtyInSize = getLineQty(
                          product.id,
                          sz,
                          resolvedColorParam
                        );
                        return (
                          <button
                            key={sz}
                            type="button"
                            disabled={product.outOfStock}
                            aria-pressed={selectedSize === sz}
                            onClick={() => {
                              setSelectedSize(sz);
                              setSizeError(null);
                            }}
                            className="sw-chip inline-flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <span>{sz}</span>
                            {qtyInSize > 0 && (
                              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] font-bold text-[var(--aink)]">
                                {qtyInSize}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {sizeError && (
                      <p
                        role="alert"
                        className="mt-2.5 text-sm font-semibold text-[#D6453D]"
                      >
                        {sizeError}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-5 text-sm text-[var(--muted)]">One size</p>
                )}

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {product.outOfStock ? (
                    <button
                      type="button"
                      disabled
                      className="sw-btn-primary w-full py-3.5 text-[15px]"
                    >
                      Sold out
                    </button>
                  ) : activeQty > 0 && activeCartKey ? (
                    <div
                      className="sw-stp min-w-[170px] flex-1"
                      role="group"
                      aria-label={`Quantity for ${product.name}${selectedSize ? ` (${selectedSize})` : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => adjustQty(activeCartKey, -1)}
                        aria-label={`Remove one ${product.name}`}
                        className="h-[50px]! w-[50px]!"
                      >
                        −
                      </button>
                      <b className="text-[16px]!">{activeQty}</b>
                      <button
                        type="button"
                        disabled={atStockLimit}
                        onClick={() => adjustQty(activeCartKey, 1)}
                        aria-label={`Add one ${product.name}`}
                        className="h-[50px]! w-[50px]!"
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={atStockLimit}
                      onClick={handleAddClick}
                      className="sw-btn-primary flex-1 min-w-[170px] py-3.5 text-[15px] transition hover:brightness-110"
                    >
                      {atStockLimit ? 'Max stock in cart' : 'Add to cart'}
                    </button>
                  )}

                  {(activeQty > 0 || totalProductQty > 0) && (
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(true)}
                      className="sw-btn-outline inline-flex flex-1 min-w-[150px] items-center justify-center gap-2 py-3.5 text-[15px]"
                    >
                      <ShoppingBag size={17} />
                      <span>View cart</span>
                    </button>
                  )}
                </div>

                {(hasSizes || hasColors) && totalProductQty > 0 && activeQty === 0 && (
                  <p className="mt-3 text-xs text-[var(--muted)]">
                    You have {totalProductQty}{' '}
                    {totalProductQty === 1 ? 'item' : 'items'} of this product in
                    your cart.
                  </p>
                )}
              </div>
            </section>

            {/* More to explore */}
            {relatedProducts.length > 0 && (
              <section className="mt-14 border-t border-[var(--line)] pt-10">
                <div className="mb-4 flex items-end justify-between gap-3">
                  <h2 className="font-display text-[clamp(26px,4vw,38px)] font-extrabold">
                    More to explore
                  </h2>
                  <Link
                    to="/#shop"
                    className="text-sm font-medium text-[var(--muted)] no-underline hover:text-[var(--ink)] hover:underline"
                  >
                    View all
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-[10px] md:grid-cols-3">
                  {relatedProducts.map((rel) => (
                    <ProductCard
                      key={rel.id}
                      product={rel}
                      currency={settings.currency}
                      storeName={settings.storeName}
                      promotions={promotions}
                      oneSizeQty={getLineQty(rel.id)}
                      getLineQty={getLineQty}
                      totalProductQty={getProductTotalQty(rel.id)}
                      wishlisted={isWishlisted(rel.id)}
                      onToggleWishlist={toggleWishlist}
                      onAddOneSize={(pid, color) => addToCart(pid, undefined, color)}
                      onAdjustOneSize={adjustQty}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <StoreFooter
        storeName={settings.storeName}
        whatsappNumber={settings.whatsappNumber}
        storeAddress={settings.storeAddress}
        deliveryNote={settings.deliveryNote}
        mapUrl={settings.mapUrl}
        showMapLink={settings.showMapLink}
        social={settings.social}
        seasonalTheme={activeSeasonalTheme}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
        seasonalEnabled={seasonalEnabled}
      />
    </div>
  );
}
