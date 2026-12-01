import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { CartDrawer } from '../components/CartDrawer';
import { fetchStorefront, type PublicProduct } from './api';
import { DEFAULT_SETTINGS } from '../shared/defaults';
import {
  makeCartKey,
  parseCartKey,
  type StorePublicSettings,
} from '../shared/types';

interface StoreContextValue {
  settings: StorePublicSettings;
  products: PublicProduct[];
  loading: boolean;
  error: string | null;
  dbNotice: string | null;
  refreshStorefront: () => Promise<void>;
  cart: Record<string, number>;
  cartCount: number;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  getLineQty: (productId: string, size?: string) => number;
  getProductTotalQty: (productId: string) => number;
  addToCart: (productId: string, size?: string) => void;
  adjustQty: (cartKey: string, delta: number) => void;
  clearCart: () => void;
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

export function StoreProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<StorePublicSettings>(DEFAULT_SETTINGS);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dbNotice, setDbNotice] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, number>>(readSavedCart);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const refreshStorefront = useCallback(async () => {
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
    refreshStorefront();
  }, [refreshStorefront]);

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

  const getLineQty = useCallback(
    (productId: string, size?: string) => {
      const key = makeCartKey(productId, size);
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
    (productId: string, size?: string) => {
      const prod = products.find((p) => p.id === productId);
      if (!prod || prod.outOfStock) return;
      const key = makeCartKey(productId, size);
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

  const value = useMemo<StoreContextValue>(
    () => ({
      settings,
      products,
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
    }),
    [
      settings,
      products,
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
    ]
  );

  return (
    <StoreContext.Provider value={value}>
      {children}
      <CartDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        cart={cart}
        products={products}
        settings={settings}
        onAdjustQty={adjustQty}
        onClearCart={clearCart}
        onRefreshStorefront={refreshStorefront}
      />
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
