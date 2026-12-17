import {
  buildSeedProducts,
  DEFAULT_CATEGORIES,
  DEFAULT_ITEM_REQUEST,
  DEFAULT_SETTINGS,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_WELCOME_MODAL,
  fillMissingCategoryImages,
  normalizeNigerianSizes,
} from '../src/shared/defaults.js';
import { isPromotionActiveNow } from '../src/shared/promotions.js';
import { normalizeSeasonalSettings } from '../src/shared/seasonal.js';
import {
  formatMoney,
  getImageUrl,
  sanitizeCategoryName,
  type ActivityLog,
  type AdminPaymentSecretSummary,
  type BannerSlide,
  type Expense,
  type ItemRequest,
  type Order,
  type Product,
  type ProductImageEntry,
  type Promotion,
  type StorePublicSettings,
} from '../src/shared/types.js';
import {
  decryptSecret,
  encryptSecret,
  isUsingEphemeralEncryptionKey,
  maskSecretKey,
} from './crypto.js';
import { adminDb } from './firebaseAdmin.js';
import {
  doesKorapayPaymentMatchOrder,
  verifyKorapayCharge,
  type KorapayVerifyResult,
} from './korapay.js';
import { sendOrderConfirmationEmail } from './mail/mailService.js';
import { detectHostMode, PUBLIC_ORIGIN } from '../src/shared/domains.js';

const THIRTY_MINUTES_MS = 30 * 60 * 1000;

let seedChecked = false;

export async function ensureSeeded(): Promise<void> {
  if (seedChecked) return;
  const metaRef = adminDb.collection('settings').doc('seed_meta');
  const metaSnap = await metaRef.get();
  if (metaSnap.exists) {
    seedChecked = true;
    return;
  }

  const batch = adminDb.batch();
  const now = Date.now();

  const pubRef = adminDb.collection('settings').doc('public');
  const pubSnap = await pubRef.get();
  if (!pubSnap.exists) {
    batch.set(pubRef, { ...DEFAULT_SETTINGS, updatedAt: now });
  }

  const existingProducts = await adminDb.collection('products').limit(1).get();
  if (existingProducts.empty) {
    const seedProducts = buildSeedProducts(now);
    for (const p of seedProducts) {
      batch.set(adminDb.collection('products').doc(p.id), p);
    }
  }

  const counterRef = adminDb.collection('counters').doc('orders');
  const counterSnap = await counterRef.get();
  if (!counterSnap.exists) {
    batch.set(counterRef, { value: 0, updatedAt: now });
  }

  batch.set(metaRef, { seededAt: now, version: 1 });
  await batch.commit();
  seedChecked = true;
}

let catalogSyncPromise: Promise<{
  catImages: Record<string, string>;
  fixedProductIds: string[];
}> | null = null;

/**
 * Idempotent cold-start backfill (skips no-op writes) to:
 * 1) Auto-assign a product photo to any category missing one in settings/public.catImages
 * 2) Convert any legacy "US ..." or "UK ..." shoe/clothing sizes to Nigerian retail sizes
 */
export async function syncCatalogCategoriesAndSizes(
  products: Product[],
  settings: StorePublicSettings
): Promise<{
  settings: StorePublicSettings;
  products: Product[];
}> {
  const { catImages: filledCatImages, changed: catChanged } =
    fillMissingCategoryImages(products, settings.categories, settings.catImages);

  const sizeFixes: Array<{ id: string; sizes: string[] }> = [];
  const normalizedProducts = products.map((p) => {
    const { sizes: nextSizes, changed } = normalizeNigerianSizes(
      p.sizes,
      p.sizeType
    );
    if (changed) {
      sizeFixes.push({ id: p.id, sizes: nextSizes });
      return { ...p, sizes: nextSizes };
    }
    return p;
  });

  const nextSettings = catChanged
    ? { ...settings, catImages: filledCatImages }
    : settings;

  if (!catalogSyncPromise && (catChanged || sizeFixes.length > 0)) {
    catalogSyncPromise = (async () => {
      const now = Date.now();
      const batch = adminDb.batch();
      let writes = 0;

      if (catChanged) {
        batch.set(
          adminDb.collection('settings').doc('public'),
          { catImages: filledCatImages, updatedAt: now },
          { merge: true }
        );
        writes++;
      }

      for (const fix of sizeFixes.slice(0, 450)) {
        batch.update(adminDb.collection('products').doc(fix.id), {
          sizes: fix.sizes,
          updatedAt: now,
        });
        writes++;
      }

      if (writes > 0) {
        await batch.commit();
      }
      return {
        catImages: filledCatImages,
        fixedProductIds: sizeFixes.map((f) => f.id),
      };
    })().catch((err) => {
      catalogSyncPromise = null;
      throw err;
    });

    await catalogSyncPromise.catch(() => {});
  } else if (!catalogSyncPromise) {
    catalogSyncPromise = Promise.resolve({
      catImages: filledCatImages,
      fixedProductIds: [],
    });
  }

  return {
    settings: nextSettings,
    products: normalizedProducts,
  };
}

export async function autoAssignCategoryImage(
  category: string,
  images: ProductImageEntry[] | undefined,
  currentSettings?: StorePublicSettings
): Promise<void> {
  const cleanCat = sanitizeCategoryName(category);
  const firstImg = getImageUrl(images?.[0]);
  if (!cleanCat || !firstImg) return;

  const settings = currentSettings || (await getPublicSettings());
  const existingKey = Object.keys(settings.catImages || {}).find(
    (k) => k.toLowerCase() === cleanCat.toLowerCase()
  );
  const existingUrl = existingKey ? settings.catImages[existingKey]?.trim() : '';
  if (existingUrl) return;

  const nextCatImages = {
    ...(settings.catImages || {}),
    [cleanCat]: firstImg,
  };

  await adminDb
    .collection('settings')
    .doc('public')
    .set(
      {
        catImages: nextCatImages,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
}

export function normalizeCategoryList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_CATEGORIES];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    const c = sanitizeCategoryName(String(item || ''));
    if (!c) continue;
    const key = c.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      clean.push(c);
    }
  }
  return clean.length > 0 ? clean : [...DEFAULT_CATEGORIES];
}

function normalizeSlides(raw: unknown, fallback: BannerSlide[]): BannerSlide[] {
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  return raw
    .filter((s): s is BannerSlide => Boolean(s && typeof s === 'object'))
    .map((s) => {
      const cat = sanitizeCategoryName(String(s.c || '')) || 'Women';
      const toVal = String(s.to || '').trim();
      const btnVal = String(s.btn || '').trim();
      return {
        c: cat,
        t: String(s.t || '').trim() || cat,
        d: String(s.d || '').trim(),
        btn: btnVal || `Shop ${cat.toLowerCase()}`,
        to: toVal || cat,
        ...(s.img ? { img: String(s.img) } : {}),
      };
    });
}

export async function getPublicSettings(): Promise<StorePublicSettings> {
  await ensureSeeded();
  const snap = await adminDb.collection('settings').doc('public').get();
  if (!snap.exists) {
    return { ...DEFAULT_SETTINGS };
  }
  const data = snap.data() as Partial<StorePublicSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    storeAddress:
      typeof data.storeAddress === 'string'
        ? data.storeAddress
        : DEFAULT_SETTINGS.storeAddress,
    deliveryNote:
      typeof data.deliveryNote === 'string'
        ? data.deliveryNote
        : DEFAULT_SETTINGS.deliveryNote,
    mapUrl:
      typeof data.mapUrl === 'string' ? data.mapUrl : DEFAULT_SETTINGS.mapUrl,
    showMapLink:
      typeof data.showMapLink === 'boolean'
        ? data.showMapLink
        : DEFAULT_SETTINGS.showMapLink,
    categories: normalizeCategoryList(data.categories),
    aboutBgImage: typeof data.aboutBgImage === 'string' ? data.aboutBgImage : '',
    welcomeModal: {
      ...DEFAULT_WELCOME_MODAL,
      ...(data.welcomeModal && typeof data.welcomeModal === 'object'
        ? data.welcomeModal
        : {}),
    },
    itemRequest: {
      ...DEFAULT_ITEM_REQUEST,
      ...(data.itemRequest && typeof data.itemRequest === 'object'
        ? data.itemRequest
        : {}),
    },
    social: {
      ...DEFAULT_SOCIAL_LINKS,
      ...(data.social && typeof data.social === 'object' ? data.social : {}),
    },
    slides: normalizeSlides(data.slides, DEFAULT_SETTINGS.slides),
    catImages: data.catImages && typeof data.catImages === 'object' ? data.catImages : {},
    seasonal: normalizeSeasonalSettings(data.seasonal),
  };
}

export async function getSecretSummary(
  webhookUrl: string
): Promise<AdminPaymentSecretSummary> {
  const snap = await adminDb.collection('settings').doc('secrets').get();
  const data = snap.exists ? (snap.data() as Record<string, unknown>) : null;
  return {
    hasSecretKey: Boolean(data?.korapaySecretCiphertext),
    secretKeyMasked:
      typeof data?.korapaySecretMasked === 'string'
        ? data.korapaySecretMasked
        : null,
    updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : null,
    usingEphemeralEncryptionKey: isUsingEphemeralEncryptionKey(),
    webhookUrl,
  };
}

export async function saveKorapaySecretKey(
  rawSecretKey: string,
  adminEmail: string
): Promise<string> {
  const encrypted = encryptSecret(rawSecretKey.trim());
  const masked = maskSecretKey(rawSecretKey.trim());
  await adminDb
    .collection('settings')
    .doc('secrets')
    .set(
      {
        korapaySecretCiphertext: encrypted.ciphertext,
        korapaySecretIv: encrypted.iv,
        korapaySecretAuthTag: encrypted.authTag,
        korapaySecretMasked: masked,
        updatedAt: Date.now(),
        updatedBy: adminEmail,
      },
      { merge: true }
    );
  await recordActivity(
    adminEmail,
    'settings.korapay_key',
    `Updated Korapay secret key (${masked})`
  );
  return masked;
}

export async function getDecryptedKorapaySecret(): Promise<string | null> {
  const snap = await adminDb.collection('settings').doc('secrets').get();
  if (!snap.exists) return null;
  const data = snap.data() as {
    korapaySecretCiphertext?: string;
    korapaySecretIv?: string;
    korapaySecretAuthTag?: string;
  };
  if (
    !data.korapaySecretCiphertext ||
    !data.korapaySecretIv ||
    !data.korapaySecretAuthTag
  ) {
    return null;
  }
  try {
    return decryptSecret({
      ciphertext: data.korapaySecretCiphertext,
      iv: data.korapaySecretIv,
      authTag: data.korapaySecretAuthTag,
    });
  } catch {
    return null;
  }
}

export async function recordActivity(
  who: string,
  action: string,
  text: string
): Promise<void> {
  try {
    await adminDb.collection('activity_logs').add({
      ts: Date.now(),
      who: who.slice(0, 160),
      action: action.slice(0, 80),
      text: text.slice(0, 500),
    });
  } catch {
    // Non-fatal audit write failure should not block primary request
  }
}

export async function listProducts(): Promise<Product[]> {
  await ensureSeeded();
  const snap = await adminDb.collection('products').get();
  const products = snap.docs.map((d) => ({
    ...(d.data() as Product),
    id: d.id,
  }));
  products.sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || b.createdAt - a.createdAt
  );
  return products;
}

export async function listPromotions(): Promise<Promotion[]> {
  const snap = await adminDb.collection('promotions').get();
  const promos = snap.docs.map((d) => ({
    ...(d.data() as Promotion),
    id: d.id,
  }));
  promos.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  return promos;
}

export async function listActivePromotions(
  now: number = Date.now()
): Promise<Promotion[]> {
  const all = await listPromotions();
  return all.filter((p) => isPromotionActiveNow(p, now));
}

export async function listOrders(limitCount: number = 500): Promise<Order[]> {
  const snap = await adminDb
    .collection('orders')
    .orderBy('createdAt', 'desc')
    .limit(limitCount)
    .get();
  return snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id }));
}

export async function listExpenses(limitCount: number = 500): Promise<Expense[]> {
  const snap = await adminDb
    .collection('expenses')
    .orderBy('ts', 'desc')
    .limit(limitCount)
    .get();
  return snap.docs.map((d) => ({ ...(d.data() as Expense), id: d.id }));
}

export async function listActivityLogs(
  limitCount: number = 200
): Promise<ActivityLog[]> {
  const snap = await adminDb
    .collection('activity_logs')
    .orderBy('ts', 'desc')
    .limit(limitCount)
    .get();
  return snap.docs.map((d) => ({ ...(d.data() as ActivityLog), id: d.id }));
}

export async function listItemRequests(
  limitCount: number = 200
): Promise<ItemRequest[]> {
  const snap = await adminDb
    .collection('item_requests')
    .orderBy('createdAt', 'desc')
    .limit(limitCount)
    .get();
  return snap.docs.map((d) => ({ ...(d.data() as ItemRequest), id: d.id }));
}

export async function markOrderVerifiedPaid(
  orderRef: FirebaseFirestore.DocumentReference,
  verified: KorapayVerifyResult,
  source: 'webhook' | 'redirect_verify' | 'expiry_guard' | 'admin_verify'
): Promise<{ ok: boolean; order?: Order; mismatchReason?: string; newlyPaid?: boolean }> {
  const result = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) {
      return { ok: false, mismatchReason: 'Order not found.' };
    }
    const order = { ...(snap.data() as Order), id: snap.id };

    if (order.paymentVerified && order.status !== 'Cancelled') {
      return { ok: true, order, newlyPaid: false };
    }

    if (
      order.status === 'Cancelled' &&
      (order.paymentVerified || (Array.isArray(order.refunds) && order.refunds.length > 0))
    ) {
      return { ok: false, mismatchReason: 'Order was already cancelled or refunded.' };
    }

    const match = doesKorapayPaymentMatchOrder(order, verified);
    if (!match.ok) {
      return { ok: false, mismatchReason: match.mismatchReason };
    }

    const now = Date.now();
    let stockReleased = order.stockReleased;

    // If the 30-minute cleanup timer auto-cancelled this order before Korapay confirmation
    // succeeded, re-reserve its items inside this same transaction (reads before writes).
    if (order.status === 'Cancelled' && order.stockReleased && order.items.length > 0) {
      const qtyMap = new Map<string, number>();
      for (const item of order.items) {
        qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.qty);
      }
      const pids = Array.from(qtyMap.keys());
      const pRefs = pids.map((pid) => adminDb.collection('products').doc(pid));
      const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
      pSnaps.forEach((ps, idx) => {
        if (!ps.exists) return;
        const pData = ps.data() as Product;
        if (typeof pData.stockQty === 'number') {
          const nextStock = Math.max(0, pData.stockQty - (qtyMap.get(pids[idx]) || 0));
          tx.update(ps.ref, {
            stockQty: nextStock,
            outOfStock: nextStock <= 0 ? true : pData.outOfStock,
            updatedAt: now,
          });
        }
      });
      stockReleased = false;
    }

    const cleanedNote = (order.note || '')
      .replace(/\s*·\s*Auto-cancelled \(payment expired\)/g, '')
      .replace(/^Auto-cancelled after 30-minute unpaid checkout window$/g, '')
      .trim();

    const nextStatus: Order['status'] =
      order.status === 'New' || order.status === 'Cancelled' ? 'Paid' : order.status;

    const updated: Partial<Order> = {
      status: nextStatus,
      paymentVerified: true,
      paymentMethod: verified.paymentMethod
        ? `Korapay (${verified.paymentMethod})`
        : 'Korapay',
      korapayReference: verified.reference,
      korapayChannel: verified.paymentMethod || 'korapay',
      stockReleased,
      note: cleanedNote,
      expiresAt: null,
      updatedAt: now,
    };

    tx.update(orderRef, updated);
    return {
      ok: true,
      order: { ...order, ...updated } as Order,
      newlyPaid: true,
    };
  });

  if (result.ok && result.newlyPaid && result.order) {
    await recordActivity(
      'korapay',
      `payment.verified.${source}`,
      `${result.order.orderNo} verified PAID via Korapay (${formatMoney(result.order.totalCents, result.order.currency)}, ref: ${verified.reference})`
    );
    sendOrderConfirmationEmail(result.order).catch(() => {});
  }

  return result;
}

export async function releaseExpiredOrders(): Promise<number> {
  const now = Date.now();
  const snap = await adminDb
    .collection('orders')
    .where('status', '==', 'New')
    .limit(50)
    .get();

  const expiredDocs = snap.docs.filter((docSnap) => {
    const order = docSnap.data() as Order;
    return Boolean(
      order.expiresAt &&
        order.expiresAt <= now &&
        order.stockReserved &&
        !order.stockReleased &&
        !order.paymentVerified
    );
  });

  if (expiredDocs.length === 0) return 0;

  const hasKorapayCandidate = expiredDocs.some((docSnap) => {
    const order = docSnap.data() as Order;
    return Boolean(order.korapayReference || order.paymentMethod?.startsWith('Korapay'));
  });
  const korapaySecret = hasKorapayCandidate
    ? await getDecryptedKorapaySecret().catch(() => null)
    : null;

  let releasedCount = 0;

  for (const docSnap of expiredDocs) {
    const order = docSnap.data() as Order;
    const isKorapay = Boolean(
      order.korapayReference || order.paymentMethod?.startsWith('Korapay')
    );

    // Double-check Korapay before expiring an unpaid-flagged order so confirmed payments
    // are never auto-cancelled even if the webhook was missed or delayed.
    if (korapaySecret && isKorapay) {
      const refToVerify = order.korapayReference || order.reference;
      if (refToVerify) {
        const verified = await verifyKorapayCharge(korapaySecret, refToVerify).catch(
          () => null
        );
        if (verified?.ok && verified.status === 'success') {
          const outcome = await markOrderVerifiedPaid(
            docSnap.ref,
            verified,
            'expiry_guard'
          ).catch(() => null);
          if (outcome?.ok) {
            continue;
          }
        }
      }
    }

    const released = await adminDb.runTransaction(async (tx) => {
      const freshOrderSnap = await tx.get(docSnap.ref);
      if (!freshOrderSnap.exists) return false;
      const fresh = freshOrderSnap.data() as Order;
      if (
        fresh.status !== 'New' ||
        fresh.paymentVerified ||
        !fresh.stockReserved ||
        fresh.stockReleased ||
        !fresh.expiresAt ||
        fresh.expiresAt > Date.now()
      ) {
        return false;
      }

      const restoreMap = new Map<string, number>();
      for (const item of fresh.items) {
        restoreMap.set(
          item.productId,
          (restoreMap.get(item.productId) || 0) + item.qty
        );
      }
      const pids = Array.from(restoreMap.keys());
      const productRefs = pids.map((pid) =>
        adminDb.collection('products').doc(pid)
      );
      const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)));

      productSnaps.forEach((pSnap, idx) => {
        if (!pSnap.exists) return;
        const pData = pSnap.data() as Product;
        if (typeof pData.stockQty === 'number') {
          const restored = pData.stockQty + (restoreMap.get(pids[idx]) || 0);
          tx.update(pSnap.ref, {
            stockQty: restored,
            outOfStock: restored <= 0 ? true : false,
            updatedAt: Date.now(),
          });
        }
      });

      tx.update(docSnap.ref, {
        status: 'Cancelled',
        stockReleased: true,
        note: fresh.note
          ? `${fresh.note} · Auto-cancelled (payment expired)`
          : 'Auto-cancelled after 30-minute unpaid checkout window',
        updatedAt: Date.now(),
      });

      return true;
    });

    if (released) {
      releasedCount++;
      await recordActivity(
        'system',
        'order.expired',
        `${order.orderNo} expired unpaid after 30m — cancelled and stock restored`
      );
    }
  }

  return releasedCount;
}

export function getReservationExpiry(): number {
  return Date.now() + THIRTY_MINUTES_MS;
}

export function getSiteUrl(reqOrigin?: string): string {
  const envUrl =
    process.env.PUBLIC_ORIGIN?.trim() ||
    process.env.SITE_URL?.trim() ||
    process.env.VITE_SITE_URL?.trim() ||
    process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  if (reqOrigin && detectHostMode(reqOrigin) === 'store') {
    return reqOrigin.replace(/\/+$/, '');
  }
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (vercelHost && detectHostMode(vercelHost) === 'store') {
    return `https://${vercelHost.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
  }
  return PUBLIC_ORIGIN;
}
