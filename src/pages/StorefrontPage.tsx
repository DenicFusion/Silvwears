import { AlertTriangle, ArrowLeft, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { HeroCarousel } from '../components/HeroCarousel';
import { ItemRequestBox } from '../components/ItemRequestBox';
import { ProductCard } from '../components/ProductCard';
import { PromoTopBar } from '../components/PromoTopBar';
import { StoreFooter } from '../components/StoreFooter';
import { StoreHeader } from '../components/StoreHeader';
import { useStore } from '../lib/StoreContext';
import { useTheme } from '../lib/useTheme';
import { DEFAULT_ITEM_REQUEST, fillMissingCategoryImages, getCategoryPattern } from '../shared/defaults';
import { getProductSalePricing } from '../shared/promotions';
import { sanitizeDigits, type Category } from '../shared/types';

const HOME_PRODUCT_LIMIT = 8;

export function StorefrontPage() {
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const tilesRef = useRef<HTMLDivElement>(null);

  const {
    settings,
    products,
    promotions,
    loading,
    error,
    dbNotice,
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

  const [selectedCat, setSelectedCat] = useState<'All' | Category>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'' | 'lo' | 'hi'>('');
  const [collectionMode, setCollectionMode] = useState(false);

  // Dynamic live categories: only categories that have at least one published product
  const liveCategories = useMemo(() => {
    const productCatSet = new Set(products.map((p) => p.cat));
    const ordered = settings.categories.filter((c) => productCatSet.has(c));
    for (const cat of productCatSet) {
      if (cat && !ordered.includes(cat)) {
        ordered.push(cat);
      }
    }
    return ordered;
  }, [settings.categories, products]);

  const effectiveCatImages = useMemo(
    () => fillMissingCategoryImages(products, liveCategories, settings.catImages).catImages,
    [products, liveCategories, settings.catImages]
  );

  // Reset selectedCat if the selected category disappears
  useEffect(() => {
    if (selectedCat !== 'All' && !liveCategories.includes(selectedCat)) {
      setSelectedCat('All');
    }
  }, [selectedCat, liveCategories]);

  // Sync optional ?cat= query param (from PDP promo top bar navigation)
  useEffect(() => {
    const paramCat = searchParams.get('cat');
    if (!paramCat) return;
    setCollectionMode(true);
    if (paramCat.toLowerCase() === 'all') {
      setSelectedCat('All');
    } else {
      const match = liveCategories.find(
        (c) => c.toLowerCase() === paramCat.trim().toLowerCase()
      );
      if (match) setSelectedCat(match);
    }
  }, [searchParams, liveCategories]);

  useEffect(() => {
    if (location.hash === '#top') {
      setCollectionMode(false);
    }
    if (location.hash) {
      const targetId = location.hash.replace(/^#/, '');
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [location.hash, location.key]);

  const filteredProducts = useMemo(() => {
    const safeProducts = Array.isArray(products) ? products : [];
    const q = searchQuery.trim().toLowerCase();
    const list = safeProducts.filter(
      (p) =>
        (selectedCat === 'All' || p.cat === selectedCat) &&
        `${p.name} ${p.shortName || ''} ${p.brand || ''} ${(p.colors || []).map((c) => c.name).join(' ')}`
          .toLowerCase()
          .includes(q)
    );
    if (sortOrder === 'lo') {
      return [...list].sort(
        (a, b) =>
          getProductSalePricing(a, promotions).finalPriceCents -
          getProductSalePricing(b, promotions).finalPriceCents
      );
    }
    if (sortOrder === 'hi') {
      return [...list].sort(
        (a, b) =>
          getProductSalePricing(b, promotions).finalPriceCents -
          getProductSalePricing(a, promotions).finalPriceCents
      );
    }
    return list;
  }, [products, promotions, selectedCat, searchQuery, sortOrder]);

  const displayedProducts = useMemo(() => {
    if (collectionMode) return filteredProducts;
    return filteredProducts.slice(0, HOME_PRODUCT_LIMIT);
  }, [collectionMode, filteredProducts]);

  const enterCollectionView = (destination?: string) => {
    if (typeof destination === 'string') {
      const trimmed = destination.trim();
      if (!trimmed || trimmed.toLowerCase() === 'all') {
        setSelectedCat('All');
      } else {
        const match = liveCategories.find(
          (c) => c.toLowerCase() === trimmed.toLowerCase()
        );
        setSelectedCat(match || 'All');
      }
    }
    setCollectionMode(true);
    window.requestAnimationFrame(() => {
      const target = document.getElementById('shop');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  };

  const resetHomeView = () => {
    setCollectionMode(false);
    setSelectedCat('All');
    setSearchQuery('');
    setSortOrder('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTilesKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const container = tilesRef.current;
    if (!container) return;
    if (e.key === 'ArrowRight') {
      container.scrollBy({ left: 160, behavior: 'smooth' });
    } else if (e.key === 'ArrowLeft') {
      container.scrollBy({ left: -160, behavior: 'smooth' });
    }
  };

  const waDigits = sanitizeDigits(settings.whatsappNumber);
  const waHref = waDigits ? `https://wa.me/${waDigits}` : '#shop';

  const itemRequest = settings.itemRequest ?? DEFAULT_ITEM_REQUEST;
  const itemRequestTitle = itemRequest.title?.trim() || DEFAULT_ITEM_REQUEST.title;
  const itemRequestMessage =
    itemRequest.message?.trim() || DEFAULT_ITEM_REQUEST.message;
  const itemRequestBtn =
    itemRequest.buttonText?.trim() || DEFAULT_ITEM_REQUEST.buttonText;
  const itemRequestPrefill =
    itemRequest.prefillMessage?.trim() || DEFAULT_ITEM_REQUEST.prefillMessage;

  return (
    <div id="top" className="min-h-screen">
      <PromoTopBar
        promotions={promotions}
        onSelectDestination={enterCollectionView}
        seasonalTheme={seasonalEnabled ? activeSeasonalTheme : 'off'}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
      />

      <StoreHeader
        storeName={settings.storeName}
        cartCount={cartCount}
        onOpenCart={() => setDrawerOpen(true)}
        wishlistCount={wishlistCount}
        onOpenWishlist={() => setWishlistOpen(true)}
        onHomeReset={resetHomeView}
        theme={theme}
        onSelectTheme={setTheme}
        whatsappNumber={settings.whatsappNumber}
        social={settings.social}
        seasonalTheme={activeSeasonalTheme}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
        seasonalEnabled={seasonalEnabled}
        onToggleSeasonal={setSeasonalEnabled}
      />

      <main>
        {!collectionMode && (
          <HeroCarousel
            slides={settings.slides}
            promotions={promotions}
            catImages={effectiveCatImages}
            onSelectCategory={enterCollectionView}
            seasonalTheme={seasonalEnabled ? activeSeasonalTheme : 'off'}
            decorHeaderFooter={settings.seasonal.decorHeaderFooter}
          />
        )}

        {/* Shop by category (horizontally scrollable row with peek, hides 0-count categories) */}
        {!collectionMode && liveCategories.length > 0 && (
          <section className="sw-wrap pt-[30px] pb-2">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3.5">
              <h2 className="font-display text-[clamp(28px,4.5vw,44px)] font-extrabold">
                Shop by category
              </h2>
            </div>

            <div
              ref={tilesRef}
              className="sw-tiles"
              tabIndex={0}
              role="region"
              aria-label="Shop by category"
              onKeyDown={handleTilesKeyDown}
            >
              {liveCategories.map((cat) => {
                const count = products.filter((p) => p.cat === cat).length;
                if (count <= 0) return null;
                const catImg = effectiveCatImages[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => enterCollectionView(cat)}
                    className="sw-tile"
                    style={{ background: getCategoryPattern(cat) }}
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
                    <span className="sw-tile-name font-display">{cat}</span>
                    <span className="sw-tile-count">
                      {count} {count === 1 ? 'item' : 'items'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Product collection */}
        <section
          className={`sw-wrap ${collectionMode ? 'pt-6' : 'pt-[30px]'} pb-2`}
          id="shop"
        >
          <div className="mb-3.5 flex flex-wrap items-end justify-between gap-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-[clamp(30px,5vw,50px)] font-extrabold">
                The collection
              </h2>
              {collectionMode && (
                <button
                  type="button"
                  onClick={resetHomeView}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--ink)] transition hover:border-[var(--ink)]"
                >
                  <ArrowLeft size={14} />
                  <span>Home view</span>
                </button>
              )}
            </div>

            {collectionMode && (
              <div className="flex w-full flex-wrap items-center gap-2.5 lg:w-auto">
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Filter by category"
                >
                  {(['All', ...liveCategories] as const).map((cat) => (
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
            )}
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
          ) : displayedProducts.length === 0 ? (
            <div className="mx-auto max-w-[540px] space-y-4 rounded-[18px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="m-0 text-sm text-[var(--muted)]">
                  No items match your search.
                </p>
                {(searchQuery || selectedCat !== 'All') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCat('All');
                      setSearchQuery('');
                    }}
                    className="sw-btn-outline text-xs"
                  >
                    Show all items
                  </button>
                )}
              </div>

              {itemRequest.enabled && (
                <ItemRequestBox
                  storeName={settings.storeName}
                  whatsappNumber={settings.whatsappNumber}
                  title={itemRequestTitle}
                  message={itemRequestMessage}
                  buttonText={itemRequestBtn}
                  prefillMessage={itemRequestPrefill}
                  searchQuery={searchQuery}
                  compactTopBorder
                />
              )}
            </div>
          ) : (
            <>
              <div className="sw-grid">
                {displayedProducts.map((p, i) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    currency={settings.currency}
                    storeName={settings.storeName}
                    promotions={promotions}
                    featured={i % 5 === 2}
                    oneSizeQty={getLineQty(p.id)}
                    getLineQty={getLineQty}
                    totalProductQty={getProductTotalQty(p.id)}
                    wishlisted={isWishlisted(p.id)}
                    onToggleWishlist={toggleWishlist}
                    onAddOneSize={(pid, color) => addToCart(pid, undefined, color)}
                    onAdjustOneSize={adjustQty}
                  />
                ))}
              </div>

              {!collectionMode && products.length > 0 && (
                <div className="mt-7 flex justify-center">
                  <button
                    type="button"
                    onClick={() => enterCollectionView('All')}
                    className="sw-btn-primary px-8 py-3 text-[15px] transition hover:brightness-110"
                  >
                    {filteredProducts.length > HOME_PRODUCT_LIMIT
                      ? `View more (${filteredProducts.length} items)`
                      : 'View collection filters'}
                  </button>
                </div>
              )}

              {itemRequest.enabled && (
                <ItemRequestBox
                  storeName={settings.storeName}
                  whatsappNumber={settings.whatsappNumber}
                  title={itemRequestTitle}
                  message={itemRequestMessage}
                  buttonText={itemRequestBtn}
                  prefillMessage={itemRequestPrefill}
                  searchQuery={searchQuery}
                />
              )}
            </>
          )}
        </section>

        {/* About & How it works section */}
        <section className="sw-wrap pt-10 pb-14" id="about">
          {(() => {
            const aboutBg = settings.aboutBgImage?.trim() || '';
            const hasBgImg = Boolean(aboutBg);
            const steps = [
              {
                num: '1',
                title: 'Choose your pieces',
                body: 'Browse by category and pick your size.',
              },
              {
                num: '2',
                title: 'Pay online or on WhatsApp',
                body: 'Card or bank transfer with Korapay, or send the order to us.',
              },
              {
                num: '3',
                title: 'Get your order number',
                body: 'Every order is confirmed and recorded.',
              },
            ];

            return (
              <div
                className={`relative overflow-hidden rounded-[40px] p-[clamp(26px,5.5vw,56px)] ${
                  hasBgImg
                    ? 'bg-[#0e111d] text-white'
                    : 'bg-[var(--ink)] text-[var(--bg)]'
                }`}
              >
                {hasBgImg && (
                  <>
                    <img
                      src={aboutBg}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-br from-[#0b0e18]/80 via-[#0b0e18]/72 to-[#0b0e18]/88"
                    />
                  </>
                )}

                <div className="relative z-10 grid grid-cols-1 gap-8 md:grid-cols-[1.05fr_1fr] md:items-center md:gap-10">
                  <div>
                    <h2 className="font-display text-[clamp(32px,5.5vw,54px)] font-extrabold leading-[1.03] [text-wrap:balance]">
                      Made to be worn, not kept in a drawer.
                    </h2>
                    <p
                      className={`mt-4 mb-6 text-[16px] leading-relaxed ${
                        hasBgImg ? 'text-white/90' : 'opacity-85'
                      }`}
                    >
                      {settings.storeName} is an online store for everyday
                      clothing and accessories. Pick your pieces, choose your
                      size and order in minutes.
                    </p>
                    <a
                      href={waHref}
                      target={waDigits ? '_blank' : undefined}
                      rel={waDigits ? 'noopener noreferrer' : undefined}
                      className={`inline-flex items-center justify-center rounded-full px-7 py-3.5 text-[15px] font-bold no-underline transition hover:opacity-90 ${
                        hasBgImg
                          ? 'bg-white text-[#12151f]'
                          : 'bg-[var(--bg)] text-[var(--ink)]'
                      }`}
                    >
                      Chat with us
                    </a>
                  </div>

                  <div className="space-y-3.5">
                    {steps.map((step) => (
                      <div
                        key={step.num}
                        className={`flex items-start gap-4 rounded-[28px] p-5 ${
                          hasBgImg
                            ? 'border border-white/15 bg-[#0b0e18]/55 backdrop-blur-md'
                            : 'border border-[var(--bg)]/10 bg-[var(--bg)]/[0.05]'
                        }`}
                      >
                        <span
                          className={`font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[18px] font-extrabold ${
                            hasBgImg
                              ? 'bg-white text-[#12151f]'
                              : 'bg-[var(--bg)] text-[var(--ink)]'
                          }`}
                        >
                          {step.num}
                        </span>
                        <div className="min-w-0 pt-0.5">
                          <h3 className="font-display text-[19px] font-extrabold leading-snug">
                            {step.title}
                          </h3>
                          <p
                            className={`mt-1 mb-0 text-[14px] leading-relaxed ${
                              hasBgImg ? 'text-white/80' : 'opacity-75'
                            }`}
                          >
                            {step.body}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}
        </section>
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
