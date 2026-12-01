import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CartDrawer } from '../components/CartDrawer';
import { HeroCarousel } from '../components/HeroCarousel';
import { ProductModal } from '../components/ProductModal';
import { StoreHeader } from '../components/StoreHeader';
import { fetchStorefront, type PublicProduct } from '../lib/api';
import { useTheme } from '../lib/useTheme';
import {
  CATEGORIES,
  CATEGORY_PATTERNS,
  DEFAULT_SETTINGS,
} from '../shared/defaults';
import {
  formatMoney,
  sanitizeDigits,
  type Category,
  type StorePublicSettings,
} from '../shared/types';

export function StorefrontPage() {
  const { theme, toggleTheme } = useTheme();
  const [settings, setSettings] = useState<StorePublicSettings>(DEFAULT_SETTINGS);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dbNotice, setDbNotice] = useState<string | null>(null);

  const [selectedCat, setSelectedCat] = useState<'All' | Category>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'' | 'lo' | 'hi'>('');
  const [cart, setCart] = useState<Record<string, number>>(() => {
    try {
      const saved = window.localStorage.getItem('sw-cart');
      return saved ? (JSON.parse(saved) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [activeProduct, setActiveProduct] = useState<PublicProduct | null>(null);

  const loadStorefront = useCallback(async () => {
    setError(null);
    setDbNotice(null);
    try {
      const data = await fetchStorefront();
      if (data && data.settings) {
        setSettings({
          ...DEFAULT_SETTINGS,
          ...data.settings,
          slides:
            Array.isArray(data.settings.slides) && data.settings.slides.length > 0
              ? data.settings.slides
              : DEFAULT_SETTINGS.slides,
          catImages: data.settings.catImages || {},
        });
      }
      setProducts(Array.isArray(data?.products) ? data.products : []);
      if (data?.dbStatus === 'iam_pending' && data.dbNotice) {
        setDbNotice(data.dbNotice);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load the store catalog right now.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStorefront();
  }, [loadStorefront]);

  useEffect(() => {
    try {
      window.localStorage.setItem('sw-cart', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  const cartCount = useMemo(
    () => Object.values(cart).reduce((sum, qty) => sum + qty, 0),
    [cart]
  );

  const filteredProducts = useMemo(() => {
    const safeProducts = Array.isArray(products) ? products : [];
    const q = searchQuery.trim().toLowerCase();
    const list = safeProducts.filter(
      (p) =>
        (selectedCat === 'All' || p.cat === selectedCat) &&
        p.name.toLowerCase().includes(q)
    );
    if (sortOrder === 'lo') {
      return [...list].sort((a, b) => a.priceCents - b.priceCents);
    }
    if (sortOrder === 'hi') {
      return [...list].sort((a, b) => b.priceCents - a.priceCents);
    }
    return list;
  }, [products, selectedCat, searchQuery, sortOrder]);

  const handleAddToCart = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod || prod.outOfStock) return;
    setCart((prev) => {
      const currentQty = prev[productId] || 0;
      if (typeof prod.stockQty === 'number' && currentQty >= prod.stockQty) {
        return prev;
      }
      return { ...prev, [productId]: currentQty + 1 };
    });
    setRecentlyAddedId(productId);
    window.setTimeout(() => {
      setRecentlyAddedId((prev) => (prev === productId ? null : prev));
    }, 900);
  };

  const handleAdjustQty = (productId: string, delta: number) => {
    setCart((prev) => {
      const next = (prev[productId] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  };

  const selectCategoryAndScroll = (cat: Category) => {
    setSelectedCat(cat);
    document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' });
  };

  const waDigits = sanitizeDigits(settings.whatsappNumber);
  const waHref = waDigits ? `https://wa.me/${waDigits}` : '#shop';

  return (
    <div id="top" className="min-h-screen">
      <StoreHeader
        storeName={settings.storeName}
        cartCount={cartCount}
        onOpenCart={() => setDrawerOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main>
        <HeroCarousel
          slides={settings.slides}
          catImages={settings.catImages}
          onSelectCategory={selectCategoryAndScroll}
        />

        {/* Shop by category */}
        <section className="sw-wrap pt-[34px] pb-2">
          <div className="mb-3.5 flex flex-wrap items-end justify-between gap-3.5">
            <h2 className="font-display text-[clamp(30px,5vw,50px)] font-extrabold">
              Shop by category
            </h2>
          </div>

          <div className="sw-tiles">
            {CATEGORIES.map((cat) => {
              const count = products.filter((p) => p.cat === cat).length;
              const catImg = settings.catImages[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => selectCategoryAndScroll(cat)}
                  className="sw-tile"
                  style={{ background: CATEGORY_PATTERNS[cat] }}
                >
                  {catImg && (
                    <img
                      src={catImg}
                      alt={cat}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}
                  <span className="font-display absolute bottom-[34px] left-3.5 z-10 text-[clamp(26px,4vw,40px)] font-extrabold leading-none">
                    {cat}
                  </span>
                  <span className="absolute bottom-3.5 left-3.5 z-10 text-[14px] opacity-90">
                    {count} {count === 1 ? 'item' : 'items'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Product collection */}
        <section className="sw-wrap pt-[34px] pb-2" id="shop">
          <div className="mb-3.5 flex flex-wrap items-end justify-between gap-3.5">
            <h2 className="font-display text-[clamp(30px,5vw,50px)] font-extrabold">
              The collection
            </h2>

            <div className="flex flex-wrap items-center gap-2.5">
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Filter by category"
              >
                {(['All', ...CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selectedCat === cat}
                    onClick={() => setSelectedCat(cat)}
                    className="sw-chip"
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search items"
                aria-label="Search items"
                className="sw-input min-w-[140px] flex-1"
              />

              <select
                value={sortOrder}
                onChange={(e) =>
                  setSortOrder(e.target.value as '' | 'lo' | 'hi')
                }
                aria-label="Sort products"
                className="sw-input cursor-pointer"
              >
                <option value="">Featured</option>
                <option value="lo">Price: low to high</option>
                <option value="hi">Price: high to low</option>
              </select>
            </div>
          </div>

          {dbNotice && !error && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[26px] border border-[#E0B84A]/50 bg-[var(--surface)] px-5 py-3.5 text-sm">
              <p className="m-0 text-[var(--muted)]">{dbNotice}</p>
              <button
                type="button"
                onClick={loadStorefront}
                className="sw-btn-outline flex shrink-0 items-center gap-1.5 text-xs"
              >
                <RefreshCw size={14} />
                <span>Check connection</span>
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[26px] border border-[#D6453D]/40 bg-[var(--surface)] p-5"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 shrink-0 text-[#D6453D]" size={20} />
                <div>
                  <p className="font-bold">Unable to load live inventory</p>
                  <p className="mt-0.5 text-sm text-[var(--muted)]">{error}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadStorefront}
                className="sw-btn-outline flex items-center gap-1.5"
              >
                <RefreshCw size={15} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {loading ? (
            <div className="sw-grid" aria-busy="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className={`sw-card animate-pulse ${i % 5 === 2 ? 'sw-card-feat' : ''}`}
                >
                  <div className="sw-card-ph bg-[var(--line)]/50" />
                  <div className="space-y-2 p-3">
                    <div className="h-4 w-2/3 rounded-full bg-[var(--line)]/60" />
                    <div className="h-6 w-1/3 rounded-full bg-[var(--line)]/50" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-[26px] border border-[var(--line)] bg-[var(--surface)] p-8 text-[var(--muted)]">
              No items match your search.
            </div>
          ) : (
            <div className="sw-grid">
              {filteredProducts.map((p, i) => {
                const isFeatured = i % 5 === 2;
                const primaryImg = p.images?.[0];
                const isAdded = recentlyAddedId === p.id;
                return (
                  <article
                    key={p.id}
                    className={`sw-card ${isFeatured ? 'sw-card-feat' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveProduct(p)}
                      className="sw-card-ph w-full cursor-pointer border-0 text-left"
                      style={{ background: CATEGORY_PATTERNS[p.cat] }}
                      aria-label={`View ${p.name}`}
                    >
                      {primaryImg && (
                        <img
                          src={primaryImg}
                          alt={p.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      )}
                      <span className="relative z-10 rounded-full bg-[#080814]/65 px-[11px] py-1 text-[12px] font-medium text-white">
                        {p.cat}
                      </span>
                      {primaryImg ? (
                        p.images.length > 1 ? (
                          <span className="relative z-10 rounded-full bg-[#080814]/65 px-2.5 py-0.5 text-[11px] text-white">
                            {p.images.length} photos
                          </span>
                        ) : null
                      ) : (
                        <span className="relative z-10 text-right text-[12px] text-white opacity-85">
                          Photo coming soon
                        </span>
                      )}
                    </button>

                    <div className="flex flex-1 flex-col gap-2 p-3">
                      <button
                        type="button"
                        onClick={() => setActiveProduct(p)}
                        className="cursor-pointer border-0 bg-transparent p-0 text-left text-inherit"
                      >
                        <h3
                          className={`font-display font-bold leading-[1.15] tracking-[-0.01em] ${
                            isFeatured
                              ? 'text-[clamp(24px,5vw,34px)]'
                              : 'text-[16px] md:text-[18px]'
                          }`}
                        >
                          {p.name}
                        </h3>
                      </button>

                      <div className="mt-auto flex items-center justify-between gap-2">
                        <span
                          className={`font-bold ${
                            isFeatured ? 'text-[22px]' : 'text-[17px]'
                          }`}
                        >
                          {formatMoney(p.priceCents, settings.currency)}
                        </span>

                        {p.outOfStock ? (
                          <button
                            type="button"
                            disabled
                            className={`rounded-full border-0 bg-[var(--accent)] font-bold text-[var(--aink)] opacity-50 ${
                              isFeatured
                                ? 'px-[22px] py-[11px] text-[14px]'
                                : 'px-3.5 py-2 text-[14px]'
                            }`}
                          >
                            Sold out
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAddToCart(p.id)}
                            aria-label={`Add ${p.name} to cart`}
                            className={`cursor-pointer rounded-full border-0 bg-[var(--accent)] font-bold text-[var(--aink)] transition hover:brightness-110 ${
                              isFeatured
                                ? 'px-[22px] py-[11px] text-[14px]'
                                : 'px-3.5 py-2 text-[14px]'
                            }`}
                          >
                            {isAdded ? 'Added' : 'Add'}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Perks strip */}
          <div className="mt-11 grid grid-cols-1 border-t-2 border-[var(--ink)] md:grid-cols-3 md:gap-7">
            <div className="border-b border-[var(--line)] py-[18px] md:border-b-0">
              <h3 className="font-display mb-1.5 text-[22px] font-extrabold">
                For the whole family
              </h3>
              <p className="m-0 text-[var(--muted)]">
                Clothing for women, men and children, plus accessories to finish
                the look.
              </p>
            </div>
            <div className="border-b border-[var(--line)] py-[18px] md:border-b-0">
              <h3 className="font-display mb-1.5 text-[22px] font-extrabold">
                Pay online or via WhatsApp
              </h3>
              <p className="m-0 text-[var(--muted)]">
                Check out instantly with Korapay card &amp; bank transfer, or send
                your order straight to us on WhatsApp.
              </p>
            </div>
            <div className="py-[18px]">
              <h3 className="font-display mb-1.5 text-[22px] font-extrabold">
                Ask about sizes and colors
              </h3>
              <p className="m-0 text-[var(--muted)]">
                Every order reserves your items immediately and receives a verified
                order number.
              </p>
            </div>
          </div>
        </section>

        {/* About section */}
        <section className="sw-wrap pt-11 pb-14" id="about">
          <div className="grid grid-cols-1 gap-7 rounded-[44px] bg-[var(--ink)] p-[clamp(26px,6vw,60px)] text-[var(--bg)] md:grid-cols-[1.2fr_1fr]">
            <h2 className="font-display text-[clamp(30px,5vw,54px)] font-extrabold">
              Made to be worn, not kept in a drawer.
            </h2>
            <div>
              <p className="mb-3.5 opacity-90">
                {settings.storeName} is a family-run shop for everyday clothing
                and the accessories that finish an outfit.
              </p>
              <p className="mb-4 opacity-90">
                Ask about sizes, colors or new arrivals. We reply on WhatsApp.
              </p>
              <a
                href={waHref}
                target={waDigits ? '_blank' : undefined}
                rel={waDigits ? 'noopener noreferrer' : undefined}
                className="inline-block rounded-full bg-[var(--bg)] px-[22px] py-[11px] font-bold text-[var(--ink)] no-underline transition hover:opacity-90"
              >
                Chat with us
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--line)] pt-[22px] pb-8 text-[14px] text-[var(--muted)]">
        <div className="sw-wrap flex flex-wrap items-center justify-between gap-3">
          <span>© {new Date().getFullYear()} {settings.storeName}</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/privacy" className="text-inherit no-underline hover:underline">
              Privacy
            </Link>
            <Link to="/terms" className="text-inherit no-underline hover:underline">
              Terms
            </Link>
            <Link to="/refunds" className="text-inherit no-underline hover:underline">
              Refunds
            </Link>
          </div>
        </div>
      </footer>

      <CartDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        cart={cart}
        products={products}
        settings={settings}
        onAdjustQty={handleAdjustQty}
        onClearCart={() => setCart({})}
        onRefreshStorefront={loadStorefront}
      />

      <ProductModal
        product={activeProduct}
        currency={settings.currency}
        onClose={() => setActiveProduct(null)}
        onAdd={handleAddToCart}
      />
    </div>
  );
}
