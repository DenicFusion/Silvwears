import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { HeroCarousel } from '../components/HeroCarousel';
import { ProductCard } from '../components/ProductCard';
import { StoreHeader } from '../components/StoreHeader';
import { useStore } from '../lib/StoreContext';
import { useTheme } from '../lib/useTheme';
import { CATEGORIES, CATEGORY_PATTERNS } from '../shared/defaults';
import { sanitizeDigits, type Category } from '../shared/types';

export function StorefrontPage() {
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const {
    settings,
    products,
    loading,
    error,
    dbNotice,
    refreshStorefront,
    cartCount,
    setDrawerOpen,
    getLineQty,
    getProductTotalQty,
    addToCart,
    adjustQty,
  } = useStore();

  const [selectedCat, setSelectedCat] = useState<'All' | Category>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'' | 'lo' | 'hi'>('');

  useEffect(() => {
    if (location.hash) {
      const targetId = location.hash.replace(/^#/, '');
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [location.hash]);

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
                onClick={refreshStorefront}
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
                onClick={refreshStorefront}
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
              {filteredProducts.map((p, i) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  currency={settings.currency}
                  featured={i % 5 === 2}
                  oneSizeQty={getLineQty(p.id)}
                  totalProductQty={getProductTotalQty(p.id)}
                  onAddOneSize={(pid) => addToCart(pid)}
                  onAdjustOneSize={adjustQty}
                />
              ))}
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
          <span>
            © {new Date().getFullYear()} {settings.storeName}
          </span>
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
    </div>
  );
}
