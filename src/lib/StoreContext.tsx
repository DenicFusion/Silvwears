import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { LAST_SEASONAL_STORAGE_KEY } from '../components/BrandLoader';
import { CartDrawer } from '../components/CartDrawer';
import { FloatingActions } from '../components/FloatingActions';
import { WishlistDrawer } from '../components/WishlistDrawer';
import { SeasonalStage } from '../components/seasonal/SeasonalStage';
import { fetchStorefront, type PublicProduct } from './api';
import { setRuntimeCloudinaryConfig } from './cloudinary';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../shared/defaults';
import {
  ACTIVE_SEASONAL_THEMES,
  normalizeSeasonalSettings,
  resolveActiveSeasonalTheme,
} from '../shared/seasonal';
import {
  makeCartKey,
  parseCartKey,
  type ActiveSeasonalThemeId,
  type Promotion,
  type SeasonalThemeId,
  type StorePublicSettings,
} from '../shared/types';

export const SEASONAL_EFFECTS_KEY = 'sw_seasonal_effects';
export const SEASONAL_PREVIEW_KEY = 'sw_seasonal_preview';

interface StoreContextValue {
  settings: StorePublicSettings;
  products: PublicProduct[];
  promotions: Promotion[];
  loading: boolean;
  error: string | null;
  dbNotice: string | null;
  refreshStorefront: () => Promise<void>;
  cart: Record<string, number>;
  cartCount: number;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  getLineQty: (productId: string, size?: string, color?: string) => number;
  getProductTotalQty: (productId: string) => number;
  addToCart: (productId: string, size?: string, color?: string) => void;
  adjustQty: (cartKey: string, delta: number) => void;
  clearCart: () => void;
  wishlistIds: string[];
  wishlistCount: number;
  wishlistOpen: boolean;
  setWishlistOpen: (open: boolean) => void;
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (productId: string) => void;
  activeSeasonalTheme: SeasonalThemeId;
  seasonalEnabled: boolean;
  setSeasonalEnabled: (enabled: boolean) => void;
  previewTheme: ActiveSeasonalThemeId | null;
  clearPreviewTheme: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function readSavedCart(): Record<string, number> {
  try {
    const saved = window.localStorage.getItem('sw-cart');
    if (!saved) return {};
    const parsed = JSON.parse(saved) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        clean[k] = Math.round(v);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

const WISHLIST_STORAGE_KEY = 'sw-wishlist';

function readSavedWishlist(): string[] {
  try {
    const saved = window.localStorage.getItem(WISHLIST_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved) as unknown;
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
      )
    );
  } catch {
    return [];
  }
}

function readSeasonalEnabled(): boolean {
  try {
    return window.localStorage.getItem(SEASONAL_EFFECTS_KEY) !== 'off';
  } catch {
    return true;
  }
}

function readPreviewTheme(): ActiveSeasonalThemeId | null {
  try {
    const raw = window.localStorage.getItem(SEASONAL_PREVIEW_KEY);
    if (raw && ACTIVE_SEASONAL_THEMES.includes(raw as ActiveSeasonalThemeId)) {
      return raw as ActiveSeasonalThemeId;
    }
    return null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<StorePublicSettings>(DEFAULT_SETTINGS);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dbNotice, setDbNotice] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, number>>(readSavedCart);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<string[]>(readSavedWishlist);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [seasonalEnabled, setSeasonalEnabledState] = useState<boolean>(readSeasonalEnabled);
  const [previewTheme, setPreviewTheme] = useState<ActiveSeasonalThemeId | null>(readPreviewTheme);

  const refreshStorefront = useCallback(async () => {
    setError(null);
    setDbNotice(null);
    try {
      const data = await fetchStorefront();
      if (data && data.settings) {
        setRuntimeCloudinaryConfig(
          data.settings.cloudinaryCloudName,
          data.settings.cloudinaryUploadPreset
        );
        setSettings({
          ...DEFAULT_SETTINGS,
          ...data.settings,
          categories:
            Array.isArray(data.settings.categories) && data.settings.categories.length > 0
              ? data.settings.categories
              : DEFAULT_CATEGORIES,
          slides:
            Array.isArray(data.settings.slides) && data.settings.slides.length > 0
              ? data.settings.slides
              : DEFAULT_SETTINGS.slides,
          catImages: data.settings.catImages || {},
          seasonal: normalizeSeasonalSettings(data.settings.seasonal),
        });
      }
      setProducts(Array.isArray(data?.products) ? data.products : []);
      setPromotions(Array.isArray(data?.promotions) ? data.promotions : []);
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
    refreshStorefront();
  }, [refreshStorefront]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SEASONAL_PREVIEW_KEY) {
        setPreviewTheme(readPreviewTheme());
      }
      if (e.key === SEASONAL_EFFECTS_KEY) {
        setSeasonalEnabledState(readSeasonalEnabled());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('sw-cart', JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {
      // ignore storage quota errors
    }
  }, [wishlistIds]);

  const setSeasonalEnabled = useCallback((enabled: boolean) => {
    setSeasonalEnabledState(enabled);
    try {
      window.localStorage.setItem(SEASONAL_EFFECTS_KEY, enabled ? 'on' : 'off');
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const clearPreviewTheme = useCallback(() => {
    setPreviewTheme(null);
    try {
      window.localStorage.removeItem(SEASONAL_PREVIEW_KEY);
    } catch {
      // ignore
    }
  }, []);

  const activeSeasonalTheme = useMemo<SeasonalThemeId>(
    () =>
      resolveActiveSeasonalTheme({
        seasonal: settings.seasonal,
        promotions,
        previewTheme,
      }),
    [settings.seasonal, promotions, previewTheme]
  );

  useEffect(() => {
    if (loading) return;
    try {
      window.localStorage.setItem(
        LAST_SEASONAL_STORAGE_KEY,
        JSON.stringify({
          theme: activeSeasonalTheme,
          decorHeaderFooter: settings.seasonal.decorHeaderFooter,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [loading, activeSeasonalTheme, settings.seasonal.decorHeaderFooter]);

  const cartCount = useMemo(
    () => Object.values(cart).reduce((sum, qty) => sum + qty, 0),
    [cart]
  );

  const getLineQty = useCallback(
    (productId: string, size?: string, color?: string) => {
      const key = makeCartKey(productId, size, color);
      return cart[key] || 0;
    },
    [cart]
  );

  const getProductTotalQty = useCallback(
    (productId: string) => {
      let total = 0;
      for (const [key, qty] of Object.entries(cart)) {
        if (parseCartKey(key).productId === productId) {
          total += qty;
        }
      }
      return total;
    },
    [cart]
  );

  const addToCart = useCallback(
    (productId: string, size?: string, color?: string) => {
      const prod = products.find((p) => p.id === productId);
      if (!prod || prod.outOfStock) return;
      const key = makeCartKey(productId, size, color);
      setCart((prev) => {
        let totalForProduct = 0;
        for (const [k, q] of Object.entries(prev)) {
          if (parseCartKey(k).productId === productId) {
            totalForProduct += q;
          }
        }
        if (typeof prod.stockQty === 'number' && totalForProduct >= prod.stockQty) {
          return prev;
        }
        return { ...prev, [key]: (prev[key] || 0) + 1 };
      });
    },
    [products]
  );

  const adjustQty = useCallback(
    (cartKey: string, delta: number) => {
      const { productId } = parseCartKey(cartKey);
      const prod = products.find((p) => p.id === productId);
      setCart((prev) => {
        const current = prev[cartKey] || 0;
        const next = current + delta;
        if (next <= 0) {
          if (!(cartKey in prev)) return prev;
          const copy = { ...prev };
          delete copy[cartKey];
          return copy;
        }
        if (delta > 0 && prod && typeof prod.stockQty === 'number') {
          let totalForProduct = 0;
          for (const [k, q] of Object.entries(prev)) {
            if (parseCartKey(k).productId === productId) {
              totalForProduct += q;
            }
          }
          if (totalForProduct + delta > prod.stockQty) {
            return prev;
          }
        }
        return { ...prev, [cartKey]: next };
      });
    },
    [products]
  );

  const clearCart = useCallback(() => setCart({}), []);

  const isWishlisted = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds]
  );

  const toggleWishlist = useCallback((productId: string) => {
    setWishlistIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [productId, ...prev]
    );
  }, []);

  const wishlistCount = useMemo(() => {
    if (products.length === 0) return wishlistIds.length;
    const validIds = new Set(products.map((p) => p.id));
    return wishlistIds.filter((id) => validIds.has(id)).length;
  }, [wishlistIds, products]);

  const value = useMemo<StoreContextValue>(
    () => ({
      settings,
      products,
      promotions,
      loading,
      error,
      dbNotice,
      refreshStorefront,
      cart,
      cartCount,
      drawerOpen,
      setDrawerOpen,
      getLineQty,
      getProductTotalQty,
      addToCart,
      adjustQty,
      clearCart,
      wishlistIds,
      wishlistCount,
      wishlistOpen,
      setWishlistOpen,
      isWishlisted,
      toggleWishlist,
      activeSeasonalTheme,
      seasonalEnabled,
      setSeasonalEnabled,
      previewTheme,
      clearPreviewTheme,
    }),
    [
      settings,
      products,
      promotions,
      loading,
      error,
      dbNotice,
      refreshStorefront,
      cart,
      cartCount,
      drawerOpen,
      getLineQty,
      getProductTotalQty,
      addToCart,
      adjustQty,
      clearCart,
      wishlistIds,
      wishlistCount,
      wishlistOpen,
      isWishlisted,
      toggleWishlist,
      activeSeasonalTheme,
      seasonalEnabled,
      setSeasonalEnabled,
      previewTheme,
      clearPreviewTheme,
    ]
  );

  const seasonalAttr =
    seasonalEnabled && activeSeasonalTheme !== 'off'
      ? activeSeasonalTheme
      : undefined;
  const seasonalClasses = [
    seasonalAttr && settings.seasonal.decorButtons ? 'sw-s-btn' : '',
    seasonalAttr && settings.seasonal.decorImages ? 'sw-s-img' : '',
    seasonalAttr && settings.seasonal.decorHeaderFooter ? 'sw-s-hf' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <StoreContext.Provider value={value}>
      <div data-seasonal={seasonalAttr} className={seasonalClasses}>
        {children}
        <CartDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          cart={cart}
          products={products}
          promotions={promotions}
          settings={settings}
          onAdjustQty={adjustQty}
          onClearCart={clearCart}
          onRefreshStorefront={refreshStorefront}
        />
        <WishlistDrawer
          open={wishlistOpen}
          onClose={() => setWishlistOpen(false)}
          wishlistIds={wishlistIds}
          products={products}
          promotions={promotions}
          currency={settings.currency}
          cartCount={cartCount}
          getProductTotalQty={getProductTotalQty}
          onToggleWishlist={toggleWishlist}
          onAddToCart={(pid, color) => addToCart(pid, undefined, color)}
          onOpenCart={() => setDrawerOpen(true)}
        />
        <FloatingActions
          storeName={settings.storeName}
          whatsappNumber={settings.whatsappNumber}
          whatsappEnabled={settings.whatsappEnabled}
        />
        <SeasonalStage
          activeTheme={activeSeasonalTheme}
          seasonal={settings.seasonal}
          seasonalEnabled={seasonalEnabled}
          previewTheme={previewTheme}
          onExitPreview={clearPreviewTheme}
        />
      </div>
    </StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return ctx;
}
