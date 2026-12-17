import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  DEFAULT_AI_TONE,
  DEFAULT_CATEGORIES,
  DEFAULT_DELIVERY_NOTE,
  DEFAULT_ITEM_REQUEST,
  DEFAULT_MAP_URL,
  DEFAULT_STORE_ADDRESS,
  EXPENSE_CATEGORIES,
  fillMissingCategoryImages,
  normalizeNigerianSizes,
  ORDER_STATUSES,
  slugifyProductName,
  SUPPORTED_CURRENCIES,
} from '../../src/shared/defaults.js';
import { calculateOrderPricing } from '../../src/shared/promotions.js';
import {
  ACTIVE_SEASONAL_THEMES,
  normalizeSeasonalSettings,
} from '../../src/shared/seasonal.js';
import { FieldValue } from 'firebase-admin/firestore';
import {
  formatMoney,
  getImageUrl,
  normalizeHexColor,
  sanitizeCategoryName,
  sanitizeDigits,
  type IntegrationProviderId,
  type IntegrationTestResult,
  type Order,
  type OrderItem,
  type Product,
  type ProductColor,
  type Promotion,
  type RefundRecord,
} from '../../src/shared/types.js';
import { adminAuth, adminDb, firebaseProjectId } from '../firebaseAdmin.js';
import {
  analyzeProductColorsFromImages,
  findWebColorImagesForProduct,
  groupBulkProductImages,
  removeWatermarkWithAi,
  synthesizeProductFromImage,
  testGeminiConnection,
  type GeminiImagePart,
} from '../gemini.js';
import { testKorapayConnection, verifyKorapayCharge } from '../korapay.js';
import {
  sendOrderConfirmationEmail,
  sendOrderReviewFollowUpEmail,
} from '../mail/mailService.js';
import {
  generateVapidKeyPair,
  resetVapidConfigured,
  testVapidConnection,
} from '../mail/pushService.js';
import {
  testResendConnection,
  testResendWebhookConfig,
} from '../mail/resendClient.js';
import {
  createRateLimiter,
  handleServerError,
  requireAdmin,
  type AdminRequest,
} from '../middleware.js';
import {
  getFullIntegrationsSummary,
  saveIntegrationsVault,
  type SecretFieldKey,
} from '../secretsVault.js';
import {
  autoAssignCategoryImage,
  getDecryptedKorapaySecret,
  getPublicSettings,
  getSecretSummary,
  getSiteUrl,
  listActivePromotions,
  listActivityLogs,
  listExpenses,
  listItemRequests,
  listOrders,
  listProducts,
  listPromotions,
  markOrderVerifiedPaid,
  normalizeCategoryList,
  recordActivity,
  releaseExpiredOrders,
  saveKorapaySecretKey,
  syncCatalogCategoriesAndSizes,
} from '../storeService.js';

export const adminRouter = Router();

// Protect EVERY /api/admin/* route with Firebase ID token + ADMIN_EMAILS verification
adminRouter.use(requireAdmin);

function getRequestOrigin(req: Request): string {
  const proto =
    (req.headers['x-forwarded-proto'] as string)?.split(',')[0] || req.protocol;
  const host =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0] || req.get('host');
  return host ? `${proto}://${host}` : 'http://localhost:3000';
}

const categoryNameSchema = z
  .string()
  .trim()
  .min(1, 'Category name is required')
  .max(40, 'Category name must be 40 characters or fewer')
  .refine(
    (s) => !/["'<>|]/.test(s),
    'Category name cannot contain quotes or angle brackets'
  );

// GET /api/admin/me
adminRouter.get('/me', (req: AdminRequest, res: Response) => {
  res.json({
    authenticated: true,
    email: req.adminEmail,
    uid: req.adminUid,
  });
});

// GET /api/admin/bootstrap
adminRouter.get('/bootstrap', async (req: AdminRequest, res: Response) => {
  try {
    await releaseExpiredOrders().catch(() => {});
    const webhookUrl = `${getSiteUrl(getRequestOrigin(req))}/api/webhooks/korapay`;
    const [
      rawSettings,
      secretSummary,
      rawProducts,
      orders,
      expenses,
      logs,
      promotions,
      itemRequests,
    ] = await Promise.all([
      getPublicSettings(),
      getSecretSummary(webhookUrl),
      listProducts(),
      listOrders(1000),
      listExpenses(500),
      listActivityLogs(200),
      listPromotions(),
      listItemRequests(200),
    ]);

    const { settings, products } = await syncCatalogCategoriesAndSizes(
      rawProducts,
      rawSettings
    );

    res.json({
      adminEmail: req.adminEmail,
      settings,
      secretSummary,
      products,
      orders,
      expenses,
      logs,
      promotions,
      itemRequests,
    });
  } catch (err) {
    handleServerError(res, err, 'Could not load admin dashboard data.');
  }
});

// ---------------- PRODUCTS ----------------

const httpUrlSchema = z
  .string()
  .trim()
  .max(1500)
  .refine(
    (u) =>
      u.startsWith('https://') ||
      u.startsWith('http://') ||
      /^\/src\/assets\/images\/[a-zA-Z0-9_\-.]+$/.test(u),
    'Only http://, https://, or built-in asset image paths are allowed'
  );

const productImageSchema = z.union([
  httpUrlSchema,
  z.object({
    url: httpUrlSchema,
    publicId: z.string().trim().max(300).optional(),
  }),
]);

const productColorSchema = z.object({
  name: z.string().trim().min(1, 'Color name is required').max(40),
  hex: z.string().trim().max(16).optional().default('#6B7280'),
  imageUrl: httpUrlSchema.optional().or(z.literal('')),
  source: z.enum(['uploaded', 'web']).optional(),
  sourcePageUrl: httpUrlSchema.optional().or(z.literal('')),
  watermarkStatus: z.enum(['clean', 'minor', 'cleaned']).optional(),
});

function sanitizeProductColors(
  raw:
    | Array<{
        name: string;
        hex?: string;
        imageUrl?: string;
        source?: 'uploaded' | 'web';
        sourcePageUrl?: string;
        watermarkStatus?: 'clean' | 'minor' | 'cleaned';
      }>
    | null
    | undefined,
  options?: { preserveSource?: boolean }
): ProductColor[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ProductColor[] = [];
  for (const item of raw) {
    const cleanName = String(item.name || '')
      .replace(/["'<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const cleanImg = typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';
    const cleanSourcePage =
      options?.preserveSource && typeof item.sourcePageUrl === 'string'
        ? item.sourcePageUrl.trim()
        : '';
    out.push({
      name: cleanName,
      hex: normalizeHexColor(item.hex),
      ...(cleanImg ? { imageUrl: cleanImg } : {}),
      ...(options?.preserveSource && item.source ? { source: item.source } : {}),
      ...(cleanSourcePage ? { sourcePageUrl: cleanSourcePage } : {}),
      ...(options?.preserveSource && item.watermarkStatus
        ? { watermarkStatus: item.watermarkStatus }
        : {}),
    });
    if (out.length >= 20) break;
  }
  return out;
}

const productSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(160),
  shortName: z.string().trim().max(60).optional().default(''),
  brand: z.string().trim().max(80).optional().default(''),
  slug: z.string().trim().max(80).optional(),
  status: z.enum(['draft', 'published']).optional().default('published'),
  cat: categoryNameSchema,
  priceCents: z.number().int().min(0).max(1_000_000_000),
  costCents: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  markupPercent: z.number().min(0).max(10000).nullable().optional(),
  stockQty: z.number().int().min(0).max(1_000_000).nullable().optional(),
  outOfStock: z.boolean().optional().default(false),
  images: z.array(productImageSchema).max(8).optional().default([]),
  description: z.string().trim().max(2000).optional().default(''),
  sizeType: z.enum(['clothing', 'shoes', 'none']).optional(),
  sizes: z.array(z.string().trim().min(1).max(32)).max(20).nullable().optional(),
  colors: z.array(productColorSchema).max(20).nullable().optional(),
  pendingColors: z.array(productColorSchema).max(20).nullable().optional(),
});

function buildUniqueSlug(
  rawSlug: string | undefined,
  name: string,
  existing: Product[],
  selfId?: string
): string {
  const base = slugifyProductName(rawSlug || name) || 'product';
  let candidate = base;
  let counter = 2;
  while (
    existing.some((p) => p.slug === candidate && (!selfId || p.id !== selfId))
  ) {
    candidate = `${base}-${counter++}`;
  }
  return candidate;
}

adminRouter.post('/products', async (req: AdminRequest, res: Response) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product data.' });
    return;
  }

  try {
    const now = Date.now();
    const id = `sw-${crypto.randomBytes(5).toString('hex')}`;
    const [existing, settings] = await Promise.all([
      listProducts(),
      getPublicSettings(),
    ]);
    const minSort = existing.reduce((m, p) => Math.min(m, p.sortOrder ?? 0), 0);
    const normalizedSizes = normalizeNigerianSizes(
      parsed.data.sizes,
      parsed.data.sizeType
    ).sizes;
    const cleanSizes =
      normalizedSizes.length > 0 ? normalizedSizes : undefined;
    const slug = buildUniqueSlug(parsed.data.slug, parsed.data.name, existing, id);
    const cleanCat = sanitizeCategoryName(parsed.data.cat);

    // Ensure category exists in settings list if new
    const matchedCat = settings.categories.find(
      (c) => c.toLowerCase() === cleanCat.toLowerCase()
    );
    const finalCat = matchedCat || cleanCat;
    let currentSettings = settings;
    if (!matchedCat && finalCat) {
      const nextCategories = [...settings.categories, finalCat];
      await adminDb
        .collection('settings')
        .doc('public')
        .set(
          {
            categories: nextCategories,
            updatedAt: now,
          },
          { merge: true }
        );
      currentSettings = { ...settings, categories: nextCategories };
    }

    const cleanColors = sanitizeProductColors(parsed.data.colors);

    const product: Product = {
      id,
      name: parsed.data.name,
      ...(parsed.data.shortName ? { shortName: parsed.data.shortName } : {}),
      ...(parsed.data.brand ? { brand: parsed.data.brand } : {}),
      slug,
      status: parsed.data.status,
      cat: finalCat,
      priceCents: parsed.data.priceCents,
      costCents: parsed.data.costCents ?? null,
      ...(parsed.data.markupPercent !== undefined
        ? { markupPercent: parsed.data.markupPercent }
        : {}),
      stockQty: parsed.data.stockQty ?? null,
      outOfStock: parsed.data.outOfStock,
      images: parsed.data.images,
      description: parsed.data.description,
      ...(parsed.data.sizeType ? { sizeType: parsed.data.sizeType } : {}),
      ...(cleanSizes ? { sizes: cleanSizes } : {}),
      ...(cleanColors.length > 0 ? { colors: cleanColors } : {}),
      sortOrder: minSort - 1,
      createdAt: now,
      updatedAt: now,
    };

    await adminDb.collection('products').doc(id).set(product);
    await autoAssignCategoryImage(finalCat, product.images, currentSettings).catch(
      () => {}
    );
    await recordActivity(
      req.adminEmail!,
      'product.created',
      `Added product "${product.name}" (${product.cat}, ${product.status || 'published'})`
    );
    res.status(201).json({ product });
  } catch (err) {
    handleServerError(res, err, 'Could not create product.');
  }
});

const bulkCreateProductsSchema = z.object({
  products: z
    .array(productSchema)
    .min(1, 'Select at least one product to save.')
    .max(50, 'Up to 50 products can be created per batch.'),
});

adminRouter.post('/products/bulk', async (req: AdminRequest, res: Response) => {
  const parsed = bulkCreateProductsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid bulk product payload.',
    });
    return;
  }

  try {
    const now = Date.now();
    const [existing, settings] = await Promise.all([
      listProducts(),
      getPublicSettings(),
    ]);
    let nextSort = existing.reduce((m, p) => Math.min(m, p.sortOrder ?? 0), 0);
    const catalogForSlug: Product[] = [...existing];
    const nextCategories = [...settings.categories];
    const addedCategories: string[] = [];
    const createdProducts: Product[] = [];

    const batch = adminDb.batch();

    for (const item of parsed.data.products) {
      const id = `sw-${crypto.randomBytes(5).toString('hex')}`;
      const normalizedSizes = normalizeNigerianSizes(
        item.sizes,
        item.sizeType
      ).sizes;
      const cleanSizes = normalizedSizes.length > 0 ? normalizedSizes : undefined;
      const slug = buildUniqueSlug(item.slug, item.name, catalogForSlug, id);
      const cleanCat = sanitizeCategoryName(item.cat);

      const matchedCat = nextCategories.find(
        (c) => c.toLowerCase() === cleanCat.toLowerCase()
      );
      const finalCat = matchedCat || cleanCat || nextCategories[0] || 'Women';
      if (!matchedCat && finalCat) {
        nextCategories.push(finalCat);
        addedCategories.push(finalCat);
      }

      const cleanColors = sanitizeProductColors(item.colors);
      nextSort -= 1;

      const product: Product = {
        id,
        name: item.name,
        ...(item.shortName ? { shortName: item.shortName } : {}),
        ...(item.brand ? { brand: item.brand } : {}),
        slug,
        status: item.status,
        cat: finalCat,
        priceCents: item.priceCents,
        costCents: item.costCents ?? null,
        ...(item.markupPercent !== undefined
          ? { markupPercent: item.markupPercent }
          : {}),
        stockQty: item.stockQty ?? null,
        outOfStock: item.outOfStock,
        images: item.images,
        description: item.description,
        ...(item.sizeType ? { sizeType: item.sizeType } : {}),
        ...(cleanSizes ? { sizes: cleanSizes } : {}),
        ...(cleanColors.length > 0 ? { colors: cleanColors } : {}),
        sortOrder: nextSort,
        createdAt: now,
        updatedAt: now,
      };

      batch.set(adminDb.collection('products').doc(id), product);
      createdProducts.push(product);
      catalogForSlug.push(product);
    }

    const { catImages: nextCatImages, changed: catImagesChanged } =
      fillMissingCategoryImages(
        [...existing, ...createdProducts],
        nextCategories,
        settings.catImages
      );

    if (addedCategories.length > 0 || catImagesChanged) {
      batch.set(
        adminDb.collection('settings').doc('public'),
        {
          ...(addedCategories.length > 0 ? { categories: nextCategories } : {}),
          ...(catImagesChanged ? { catImages: nextCatImages } : {}),
          updatedAt: now,
        },
        { merge: true }
      );
    }

    await batch.commit();

    const publishedCount = createdProducts.filter(
      (p) => p.status !== 'draft'
    ).length;
    const draftCount = createdProducts.length - publishedCount;
    await recordActivity(
      req.adminEmail!,
      'product.bulk_created',
      `Bulk uploaded ${createdProducts.length} product(s) (${publishedCount} published, ${draftCount} draft)${addedCategories.length > 0 ? `; added categories: ${addedCategories.join(', ')}` : ''}`
    );

    res.status(201).json({
      products: createdProducts,
      addedCategories,
    });
  } catch (err) {
    handleServerError(res, err, 'Could not save bulk products.');
  }
});

adminRouter.put('/products/:id', async (req: AdminRequest, res: Response) => {
  const productId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(productId)) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }

  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product update.' });
    return;
  }

  try {
    const docRef = adminDb.collection('products').doc(productId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const prev = snap.data() as Product;
    const {
      sizes: incomingSizes,
      colors: incomingColors,
      pendingColors: incomingPendingColors,
      slug: incomingSlug,
      brand: incomingBrand,
      shortName: incomingShortName,
      cat: incomingCat,
      ...restData
    } = parsed.data;

    let finalCat = prev.cat;
    if (incomingCat) {
      const settings = await getPublicSettings();
      const cleanCat = sanitizeCategoryName(incomingCat);
      const matched = settings.categories.find(
        (c) => c.toLowerCase() === cleanCat.toLowerCase()
      );
      finalCat = matched || cleanCat;
      if (!matched && finalCat) {
        await adminDb
          .collection('settings')
          .doc('public')
          .set(
            {
              categories: [...settings.categories, finalCat],
              updatedAt: Date.now(),
            },
            { merge: true }
          );
      }
    }

    const updated: Product = {
      ...prev,
      ...restData,
      cat: finalCat,
      id: productId,
      updatedAt: Date.now(),
    };

    if (incomingShortName !== undefined) {
      if (incomingShortName) {
        updated.shortName = incomingShortName;
      } else {
        delete updated.shortName;
      }
    }

    if (incomingBrand !== undefined) {
      if (incomingBrand) {
        updated.brand = incomingBrand;
      } else {
        delete updated.brand;
      }
    }

    if (incomingSlug !== undefined) {
      const existing = await listProducts();
      updated.slug = buildUniqueSlug(
        incomingSlug,
        updated.name,
        existing,
        productId
      );
    }

    if (incomingSizes !== undefined) {
      const normalized = normalizeNigerianSizes(
        incomingSizes,
        parsed.data.sizeType ?? prev.sizeType
      ).sizes;
      if (normalized.length > 0) {
        updated.sizes = normalized;
      } else {
        delete updated.sizes;
      }
    }

    if (incomingColors !== undefined) {
      const cleanColors = sanitizeProductColors(incomingColors);
      if (cleanColors.length > 0) {
        updated.colors = cleanColors;
      } else {
        delete updated.colors;
      }
    }

    if (incomingPendingColors !== undefined) {
      const cleanPending = sanitizeProductColors(incomingPendingColors);
      if (cleanPending.length > 0) {
        updated.pendingColors = cleanPending;
      } else {
        delete updated.pendingColors;
      }
    }

    await docRef.set(updated);
    await autoAssignCategoryImage(finalCat, updated.images).catch(() => {});
    await recordActivity(
      req.adminEmail!,
      'product.updated',
      `Updated "${updated.name}" (${updated.status || 'published'}, stock: ${updated.stockQty ?? 'untracked'})`
    );
    res.json({ product: updated });
  } catch (err) {
    handleServerError(res, err, 'Could not update product.');
  }
});

adminRouter.delete('/products/:id', async (req: AdminRequest, res: Response) => {
  const productId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(productId)) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }

  try {
    const docRef = adminDb.collection('products').doc(productId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const prev = snap.data() as Product;
    await docRef.delete();
    await recordActivity(
      req.adminEmail!,
      'product.deleted',
      `Deleted product "${prev.name}"`
    );
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Could not delete product.');
  }
});

// ---------------- CATEGORIES ----------------

adminRouter.post('/categories', async (req: AdminRequest, res: Response) => {
  const parsed = z.object({ name: categoryNameSchema }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Type a category name.' });
    return;
  }

  try {
    const clean = sanitizeCategoryName(parsed.data.name);
    if (!clean) {
      res.status(400).json({ error: 'Type a category name.' });
      return;
    }

    const settings = await getPublicSettings();
    if (settings.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      res.status(409).json({ error: 'That category already exists.' });
      return;
    }

    const nextCategories = [...settings.categories, clean];
    await adminDb
      .collection('settings')
      .doc('public')
      .set({ categories: nextCategories, updatedAt: Date.now() }, { merge: true });

    await recordActivity(
      req.adminEmail!,
      'category.created',
      `Added category "${clean}"`
    );

    res.status(201).json({ categories: nextCategories, category: clean });
  } catch (err) {
    handleServerError(res, err, 'Could not add category.');
  }
});

adminRouter.put('/categories/rename', async (req: AdminRequest, res: Response) => {
  const parsed = z
    .object({
      oldName: categoryNameSchema,
      newName: categoryNameSchema,
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category name.' });
    return;
  }

  try {
    const oldName = sanitizeCategoryName(parsed.data.oldName);
    const newName = sanitizeCategoryName(parsed.data.newName);
    if (!newName || newName === oldName) {
      res.status(400).json({ error: 'Enter a new category name.' });
      return;
    }

    const [settings, products, promos] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listPromotions(),
    ]);

    const idx = settings.categories.findIndex((c) => c === oldName);
    if (idx === -1) {
      res.status(404).json({ error: `Category "${oldName}" was not found.` });
      return;
    }

    if (
      settings.categories.some(
        (c, i) => i !== idx && c.toLowerCase() === newName.toLowerCase()
      )
    ) {
      res.status(409).json({ error: 'That category already exists.' });
      return;
    }

    const now = Date.now();
    const nextCategories = settings.categories.map((c, i) =>
      i === idx ? newName : c
    );
    const nextSlides = settings.slides.map((s) => ({
      ...s,
      c: s.c === oldName ? newName : s.c,
      to: s.to === oldName ? newName : s.to,
    }));
    const nextCatImages = { ...settings.catImages };
    if (nextCatImages[oldName]) {
      nextCatImages[newName] = nextCatImages[oldName];
      delete nextCatImages[oldName];
    }

    const batch = adminDb.batch();
    batch.set(
      adminDb.collection('settings').doc('public'),
      {
        categories: nextCategories,
        slides: nextSlides,
        catImages: nextCatImages,
        updatedAt: now,
      },
      { merge: true }
    );

    let updatedProducts = 0;
    for (const p of products) {
      if (p.cat === oldName) {
        batch.update(adminDb.collection('products').doc(p.id), {
          cat: newName,
          updatedAt: now,
        });
        updatedProducts++;
      }
    }

    for (const promo of promos) {
      const hasTargetCat = (promo.targetCategories || []).includes(oldName);
      const hasDest = promo.buttonDestination === oldName;
      if (hasTargetCat || hasDest) {
        batch.update(adminDb.collection('promotions').doc(promo.id), {
          targetCategories: (promo.targetCategories || []).map((c) =>
            c === oldName ? newName : c
          ),
          buttonDestination: hasDest ? newName : promo.buttonDestination,
          updatedAt: now,
        });
      }
    }

    await batch.commit();
    await recordActivity(
      req.adminEmail!,
      'category.renamed',
      `Renamed category "${oldName}" → "${newName}" (${updatedProducts} product(s) updated)`
    );

    res.json({
      categories: nextCategories,
      slides: nextSlides,
      catImages: nextCatImages,
      updatedProducts,
    });
  } catch (err) {
    handleServerError(res, err, 'Could not rename category.');
  }
});

adminRouter.delete('/categories/:name', async (req: AdminRequest, res: Response) => {
  const target = sanitizeCategoryName(decodeURIComponent(String(req.params.name || '')));
  if (!target) {
    res.status(400).json({ error: 'Invalid category name.' });
    return;
  }

  try {
    const [settings, products, promos] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listPromotions(),
    ]);

    if (settings.categories.length <= 1) {
      res.status(409).json({ error: 'Keep at least one category.' });
      return;
    }

    const usedCount = products.filter((p) => p.cat === target).length;
    if (usedCount > 0) {
      res.status(409).json({
        error: `Move the ${usedCount} product(s) in ${target} to another category first.`,
      });
      return;
    }

    const nextCategories = settings.categories.filter((c) => c !== target);
    const fallbackCat = nextCategories[0] || DEFAULT_CATEGORIES[0];
    const nextCatImages = { ...settings.catImages };
    delete nextCatImages[target];

    const nextSlides = settings.slides.map((s) => ({
      ...s,
      c: s.c === target ? fallbackCat : s.c,
      to: s.to === target ? 'All' : s.to,
    }));

    const now = Date.now();
    const batch = adminDb.batch();
    batch.set(
      adminDb.collection('settings').doc('public'),
      {
        categories: nextCategories,
        catImages: nextCatImages,
        slides: nextSlides,
        updatedAt: now,
      },
      { merge: true }
    );

    for (const promo of promos) {
      if (
        (promo.targetCategories || []).includes(target) ||
        promo.buttonDestination === target
      ) {
        batch.update(adminDb.collection('promotions').doc(promo.id), {
          targetCategories: (promo.targetCategories || []).filter(
            (c) => c !== target
          ),
          buttonDestination:
            promo.buttonDestination === target ? 'All' : promo.buttonDestination,
          updatedAt: now,
        });
      }
    }

    await batch.commit();
    await recordActivity(
      req.adminEmail!,
      'category.deleted',
      `Deleted unused category "${target}"`
    );

    res.json({ categories: nextCategories, catImages: nextCatImages, slides: nextSlides });
  } catch (err) {
    handleServerError(res, err, 'Could not delete category.');
  }
});

// ---------------- PROMOTIONS ----------------

const promotionSchema = z.object({
  title: z.string().trim().min(1, 'Promotion title is required').max(120),
  message: z.string().trim().max(240).optional().default(''),
  type: z.enum(['spend_over', 'sale']),
  discountMode: z.enum(['percent', 'fixed']).default('percent'),
  discountPercent: z.number().min(0).max(95).default(0),
  discountCents: z.number().int().min(0).max(1_000_000_000).default(0),
  minSpendCents: z.number().int().min(0).max(1_000_000_000).default(0),
  appliesTo: z.enum(['all', 'categories', 'products']).default('all'),
  targetCategories: z.array(categoryNameSchema).max(50).optional().default([]),
  targetProductIds: z.array(z.string().trim().max(64)).max(200).optional().default([]),
  startAt: z.number().int().min(0),
  endAt: z.number().int().min(0),
  active: z.boolean().default(true),
  stackable: z.boolean().optional().default(false),
  showInTopBar: z.boolean().default(false),
  showAsBannerSlide: z.boolean().default(false),
  buttonLabel: z.string().trim().max(60).optional().default('Shop now'),
  buttonDestination: z.string().trim().max(60).optional().default('All'),
  linkedTheme: z
    .enum(['off', ...ACTIVE_SEASONAL_THEMES])
    .optional()
    .default('off'),
});

adminRouter.get('/promotions', async (_req: AdminRequest, res: Response) => {
  try {
    const promotions = await listPromotions();
    res.json({ promotions });
  } catch (err) {
    handleServerError(res, err, 'Could not load promotions.');
  }
});

adminRouter.post('/promotions', async (req: AdminRequest, res: Response) => {
  const parsed = promotionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid promotion data.' });
    return;
  }

  const d = parsed.data;
  if (d.endAt > 0 && d.startAt > 0 && d.endAt <= d.startAt) {
    res.status(400).json({ error: 'End date & time must be after the start date & time.' });
    return;
  }
  if (d.discountMode === 'percent' && d.discountPercent <= 0) {
    res.status(400).json({ error: 'Discount percentage must be greater than 0%.' });
    return;
  }
  if (d.type === 'spend_over' && d.discountMode === 'fixed' && d.discountCents <= 0) {
    res.status(400).json({ error: 'Discount amount must be greater than zero.' });
    return;
  }
  if (d.type === 'sale' && d.discountMode !== 'percent') {
    res.status(400).json({ error: 'Sale discounts use percentage off.' });
    return;
  }

  try {
    const now = Date.now();
    const id = `promo-${crypto.randomBytes(5).toString('hex')}`;
    const promo: Promotion = {
      id,
      title: d.title,
      message: d.message,
      type: d.type,
      discountMode: d.type === 'sale' ? 'percent' : d.discountMode,
      discountPercent: d.discountMode === 'percent' || d.type === 'sale' ? d.discountPercent : 0,
      discountCents: d.type === 'spend_over' && d.discountMode === 'fixed' ? d.discountCents : 0,
      minSpendCents: d.type === 'spend_over' ? d.minSpendCents : 0,
      appliesTo: d.type === 'sale' ? d.appliesTo : 'all',
      targetCategories: d.type === 'sale' && d.appliesTo === 'categories' ? d.targetCategories : [],
      targetProductIds: d.type === 'sale' && d.appliesTo === 'products' ? d.targetProductIds : [],
      startAt: d.startAt,
      endAt: d.endAt,
      active: d.active,
      stackable: d.stackable,
      showInTopBar: d.showInTopBar,
      showAsBannerSlide: d.showAsBannerSlide,
      buttonLabel: d.buttonLabel || 'Shop now',
      buttonDestination: d.buttonDestination || 'All',
      linkedTheme: d.linkedTheme || 'off',
      createdAt: now,
      updatedAt: now,
    };

    await adminDb.collection('promotions').doc(id).set(promo);
    await recordActivity(
      req.adminEmail!,
      'promotion.created',
      `Created promotion "${promo.title}" (${promo.type}, ${promo.active ? 'active' : 'paused'})`
    );
    res.status(201).json({ promotion: promo });
  } catch (err) {
    handleServerError(res, err, 'Could not create promotion.');
  }
});

adminRouter.put('/promotions/:id', async (req: AdminRequest, res: Response) => {
  const promoId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(promoId)) {
    res.status(400).json({ error: 'Invalid promotion ID.' });
    return;
  }

  const parsed = promotionSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid promotion data.' });
    return;
  }

  try {
    const docRef = adminDb.collection('promotions').doc(promoId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Promotion not found.' });
      return;
    }

    const prev = snap.data() as Promotion;
    const next: Promotion = {
      ...prev,
      ...parsed.data,
      id: promoId,
      updatedAt: Date.now(),
    };

    if (next.endAt > 0 && next.startAt > 0 && next.endAt <= next.startAt) {
      res.status(400).json({ error: 'End date & time must be after start date & time.' });
      return;
    }

    await docRef.set(next);
    await recordActivity(
      req.adminEmail!,
      'promotion.updated',
      `Updated promotion "${next.title}" (${next.active ? 'active' : 'paused'})`
    );
    res.json({ promotion: next });
  } catch (err) {
    handleServerError(res, err, 'Could not update promotion.');
  }
});

adminRouter.delete('/promotions/:id', async (req: AdminRequest, res: Response) => {
  const promoId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(promoId)) {
    res.status(400).json({ error: 'Invalid promotion ID.' });
    return;
  }

  try {
    const docRef = adminDb.collection('promotions').doc(promoId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Promotion not found.' });
      return;
    }
    const prev = snap.data() as Promotion;
    await docRef.delete();
    await recordActivity(
      req.adminEmail!,
      'promotion.deleted',
      `Deleted promotion "${prev.title}"`
    );
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Could not delete promotion.');
  }
});

// ---------------- ORDERS ----------------

const manualOrderSchema = z.object({
  customerName: z.string().trim().min(1, 'Customer name is required').max(120),
  customerEmail: z.string().trim().email().max(160).optional().or(z.literal('')).default(''),
  customerPhone: z.string().trim().max(32).optional().default(''),
  paymentMethod: z.string().trim().min(1).max(60),
  note: z.string().trim().max(500).optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1).max(64),
        size: z.string().trim().max(32).optional(),
        color: z.string().trim().max(40).optional(),
        qty: z.number().int().min(1).max(100),
      })
    )
    .min(1, 'Add at least one item'),
});

adminRouter.post('/orders', async (req: AdminRequest, res: Response) => {
  const parsed = manualOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order data.' });
    return;
  }

  try {
    const [settings, activePromos] = await Promise.all([
      getPublicSettings(),
      listActivePromotions(),
    ]);
    const input = parsed.data;
    const now = Date.now();
    const orderRef = adminDb.collection('orders').doc();

    const order = await adminDb.runTransaction(async (tx) => {
      const counterRef = adminDb.collection('counters').doc('orders');
      const counterSnap = await tx.get(counterRef);
      const nextNum = ((counterSnap.data()?.value as number | undefined) || 0) + 1;
      const orderNo = `SW-${String(nextNum).padStart(4, '0')}`;
      const reference = `${orderNo}-MAN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const qtyByPid = new Map<string, number>();
      for (const it of input.items) {
        qtyByPid.set(it.productId, (qtyByPid.get(it.productId) || 0) + it.qty);
      }
      const uniquePids = Array.from(qtyByPid.keys());
      const pRefs = uniquePids.map((pid) => adminDb.collection('products').doc(pid));
      const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
      const snapByPid = new Map<string, FirebaseFirestore.DocumentSnapshot>();
      uniquePids.forEach((pid, idx) => snapByPid.set(pid, pSnaps[idx]));

      const orderItems: OrderItem[] = [];
      const pricingLines: Array<{ product: Product; qty: number }> = [];

      for (const item of input.items) {
        const pSnap = snapByPid.get(item.productId);
        if (!pSnap || !pSnap.exists) {
          throw new Error('Selected product no longer exists.');
        }
        const prod = { ...(pSnap.data() as Product), id: pSnap.id };
        const priceCents = Math.max(0, Math.round(prod.priceCents));
        const costCents = Math.max(0, Math.round(prod.costCents || 0));
        const cleanSize = item.size?.trim() || undefined;
        const cleanColor = item.color?.trim() || undefined;
        orderItems.push({
          productId: pSnap.id,
          name: prod.name,
          ...(cleanSize ? { size: cleanSize } : {}),
          ...(cleanColor ? { color: cleanColor } : {}),
          qty: item.qty,
          priceCents,
          costCents,
        });
        pricingLines.push({ product: prod, qty: item.qty });
      }

      const pricing = calculateOrderPricing(pricingLines, activePromos, now);

      for (const pid of uniquePids) {
        const pSnap = snapByPid.get(pid)!;
        const prod = pSnap.data() as Product;
        if (typeof prod.stockQty === 'number') {
          const nextStock = Math.max(0, prod.stockQty - (qtyByPid.get(pid) || 0));
          tx.update(pSnap.ref, {
            stockQty: nextStock,
            outOfStock: nextStock <= 0 ? true : prod.outOfStock,
            updatedAt: now,
          });
        }
      }

      tx.set(counterRef, { value: nextNum, updatedAt: now }, { merge: true });

      const data: Omit<Order, 'id'> = {
        orderNo,
        reference,
        status: 'New',
        paymentMethod: input.paymentMethod,
        paymentVerified: false,
        customerName: input.customerName,
        customerEmail: input.customerEmail.toLowerCase(),
        customerPhone: sanitizeDigits(input.customerPhone),
        currency: settings.currency,
        subtotalCents: pricing.subtotalCents,
        discountCents: pricing.discountCents,
        promotionId: pricing.primaryPromotion?.id || null,
        promotionTitle:
          pricing.appliedPromotions.map((p) => p.title).join(' + ') || null,
        totalCents: pricing.finalTotalCents,
        items: orderItems,
        note: input.note,
        refunds: [],
        stockReserved: true,
        stockReleased: false,
        expiresAt: null,
        createdAt: now,
        updatedAt: now,
      };
      tx.set(orderRef, data);
      return { id: orderRef.id, ...data } as Order;
    });

    await recordActivity(
      req.adminEmail!,
      'order.manual_created',
      `Logged manual order ${order.orderNo} for ${order.customerName} (${formatMoney(order.totalCents, order.currency)})`
    );
    res.status(201).json({ order });
  } catch (err) {
    handleServerError(res, err, 'Could not create order.');
  }
});

const statusSchema = z.object({
  status: z.enum(ORDER_STATUSES as [string, ...string[]]),
});

adminRouter.patch('/orders/:id/status', async (req: AdminRequest, res: Response) => {
  const orderId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }

  try {
    const newStatus = parsed.data.status as Order['status'];
    const orderRef = adminDb.collection('orders').doc(orderId);

    const { updatedOrder, prevStatus } = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) {
        throw new Error('Order not found.');
      }
      const order = { ...(snap.data() as Order), id: snap.id };
      const oldStatus = order.status;
      if (oldStatus === newStatus) {
        return { updatedOrder: order, prevStatus: oldStatus };
      }

      const now = Date.now();
      let stockReleased = order.stockReleased;

      if (newStatus === 'Cancelled' && order.stockReserved && !order.stockReleased) {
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
            const restored = pData.stockQty + (qtyMap.get(pids[idx]) || 0);
            tx.update(ps.ref, {
              stockQty: restored,
              outOfStock: restored <= 0,
              updatedAt: now,
            });
          }
        });
        stockReleased = true;
      } else if (oldStatus === 'Cancelled' && newStatus !== 'Cancelled' && order.stockReleased) {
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

      const nextData: Partial<Order> = {
        status: newStatus,
        stockReleased,
        expiresAt:
          newStatus === 'Paid' || newStatus === 'Packed' || newStatus === 'Delivered'
            ? null
            : order.expiresAt,
        updatedAt: now,
      };
      tx.update(orderRef, nextData);
      return {
        updatedOrder: { ...order, ...nextData } as Order,
        prevStatus: oldStatus,
      };
    });

    if (prevStatus !== newStatus) {
      await recordActivity(
        req.adminEmail!,
        'order.status_changed',
        `${updatedOrder.orderNo}: ${prevStatus} → ${newStatus}${newStatus === 'Cancelled' ? ' (stock restocked)' : ''}`
      );
      if (
        prevStatus === 'New' &&
        newStatus === 'Paid' &&
        !updatedOrder.paymentVerified &&
        updatedOrder.customerEmail
      ) {
        sendOrderConfirmationEmail(updatedOrder).catch(() => {});
      }
    }

    res.json({ order: updatedOrder });
  } catch (err) {
    if (err instanceof Error && err.message === 'Order not found.') {
      res.status(404).json({ error: err.message });
      return;
    }
    handleServerError(res, err, 'Could not update order status.');
  }
});

const refundSchema = z.object({
  amountCents: z.number().int().min(1).max(1_000_000_000),
  reason: z.string().trim().min(2, 'Enter a refund reason').max(300),
});

adminRouter.post('/orders/:id/refund', async (req: AdminRequest, res: Response) => {
  const orderId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  const parsed = refundSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid refund data.' });
    return;
  }

  try {
    const orderRef = adminDb.collection('orders').doc(orderId);
    const updatedOrder = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) throw new Error('Order not found.');
      const order = { ...(snap.data() as Order), id: snap.id };
      const existingRefunds = Array.isArray(order.refunds) ? order.refunds : [];
      const alreadyRefunded = existingRefunds.reduce((s, r) => s + r.amountCents, 0);
      if (alreadyRefunded + parsed.data.amountCents > order.totalCents) {
        throw new Error('Refund amount exceeds remaining order total.');
      }

      const refund: RefundRecord = {
        id: `ref-${crypto.randomBytes(4).toString('hex')}`,
        amountCents: parsed.data.amountCents,
        reason: parsed.data.reason,
        ts: Date.now(),
        who: req.adminEmail!,
      };

      const nextRefunds = [...existingRefunds, refund];
      const now = Date.now();
      tx.update(orderRef, { refunds: nextRefunds, updatedAt: now });
      return { ...order, refunds: nextRefunds, updatedAt: now } as Order;
    });

    await recordActivity(
      req.adminEmail!,
      'order.refund_recorded',
      `Recorded refund of ${formatMoney(parsed.data.amountCents, updatedOrder.currency)} on ${updatedOrder.orderNo} (${parsed.data.reason})`
    );
    res.json({ order: updatedOrder });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === 'Order not found.' || err.message.includes('exceeds'))
    ) {
      res.status(400).json({ error: err.message });
      return;
    }
    handleServerError(res, err, 'Could not record refund.');
  }
});

adminRouter.post('/orders/:id/follow-up', async (req: AdminRequest, res: Response) => {
  const orderId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  try {
    const orderRef = adminDb.collection('orders').doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const order = { ...(snap.data() as Order), id: snap.id };
    if (!order.customerEmail || !order.customerEmail.includes('@')) {
      res.status(400).json({
        error: 'This order does not have a customer email address.',
      });
      return;
    }

    await sendOrderReviewFollowUpEmail(order, req.adminEmail);
    const now = Date.now();
    await orderRef.update({
      reviewFollowUpSentAt: now,
      updatedAt: now,
    });

    const updatedOrder: Order = {
      ...order,
      reviewFollowUpSentAt: now,
      updatedAt: now,
    };

    await recordActivity(
      req.adminEmail!,
      'order.review_followup_sent',
      `Sent delivery follow-up & star rating invite for ${order.orderNo} to ${order.customerEmail}`
    );

    res.json({
      ok: true,
      order: updatedOrder,
      message: `Review follow-up email sent to ${order.customerEmail}.`,
    });
  } catch (err) {
    handleServerError(
      res,
      err,
      'Could not send delivery follow-up email.'
    );
  }
});

adminRouter.post('/orders/release-expired', async (req: AdminRequest, res: Response) => {
  try {
    const released = await releaseExpiredOrders();
    await recordActivity(
      req.adminEmail!,
      'order.cleanup_manual',
      `Ran expired reservation cleanup (${released} orders released)`
    );
    res.json({ ok: true, released });
  } catch (err) {
    handleServerError(res, err, 'Could not run reservation cleanup.');
  }
});

adminRouter.post('/orders/:id/verify-korapay', async (req: AdminRequest, res: Response) => {
  const orderId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }

  try {
    const orderRef = adminDb.collection('orders').doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const order = { ...(snap.data() as Order), id: snap.id };
    const refToVerify = order.korapayReference || order.reference;
    if (!refToVerify) {
      res.status(400).json({ error: 'This order does not have a Korapay reference.' });
      return;
    }

    const secretKey = await getDecryptedKorapaySecret();
    if (!secretKey) {
      res.status(400).json({ error: 'Korapay secret key is not configured.' });
      return;
    }

    const verified = await verifyKorapayCharge(secretKey, refToVerify);
    if (!verified.ok) {
      res.json({
        ok: false,
        verified: false,
        status: verified.status,
        order,
        message: verified.rawMessage || 'Korapay could not verify this reference yet.',
      });
      return;
    }

    if (verified.status === 'success') {
      const outcome = await markOrderVerifiedPaid(orderRef, verified, 'admin_verify');
      if (!outcome.ok || !outcome.order) {
        res.status(409).json({
          error:
            outcome.mismatchReason ||
            'Korapay amount or currency did not match this order.',
        });
        return;
      }
      res.json({
        ok: true,
        verified: true,
        status: outcome.order.status,
        order: outcome.order,
        message: `${outcome.order.orderNo} confirmed PAID with Korapay.`,
      });
      return;
    }

    res.json({
      ok: true,
      verified: false,
      status: verified.status,
      order,
      message: `Korapay reports transaction status: ${verified.status}.`,
    });
  } catch (err) {
    handleServerError(res, err, 'Could not verify Korapay transaction.');
  }
});

// ---------------- EXPENSES ----------------

const expenseSchema = z.object({
  cat: z.enum(EXPENSE_CATEGORIES as [string, ...string[]]),
  amountCents: z.number().int().min(1, 'Amount must be greater than zero').max(1_000_000_000),
  note: z.string().trim().max(300).optional().default(''),
});

adminRouter.post('/expenses', async (req: AdminRequest, res: Response) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense data.' });
    return;
  }

  try {
    const settings = await getPublicSettings();
    const docRef = adminDb.collection('expenses').doc();
    const expense = {
      cat: parsed.data.cat,
      amountCents: parsed.data.amountCents,
      note: parsed.data.note,
      ts: Date.now(),
      createdBy: req.adminEmail!,
    };
    await docRef.set(expense);
    await recordActivity(
      req.adminEmail!,
      'expense.created',
      `Recorded expense ${formatMoney(expense.amountCents, settings.currency)} (${expense.cat})`
    );
    res.status(201).json({ expense: { id: docRef.id, ...expense } });
  } catch (err) {
    handleServerError(res, err, 'Could not record expense.');
  }
});

adminRouter.delete('/expenses/:id', async (req: AdminRequest, res: Response) => {
  const expenseId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(expenseId)) {
    res.status(400).json({ error: 'Invalid expense ID.' });
    return;
  }

  try {
    const docRef = adminDb.collection('expenses').doc(expenseId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    await docRef.delete();
    await recordActivity(req.adminEmail!, 'expense.deleted', `Deleted expense ${expenseId}`);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Could not delete expense.');
  }
});

// ---------------- SETTINGS, SEASONAL THEME & KORAPAY KEYS ----------------

const slideSchema = z.object({
  c: categoryNameSchema,
  t: z.string().trim().min(1).max(160),
  d: z.string().trim().max(300),
  btn: z.string().trim().max(60).optional(),
  to: z.string().trim().max(40).optional(),
  img: httpUrlSchema.optional().or(z.literal('')),
});

const welcomeModalSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().max(120).optional().default(''),
  message: z.string().trim().max(800).optional().default(''),
  buttonText: z.string().trim().max(60).optional().default('Start shopping'),
  image: httpUrlSchema.optional().or(z.literal('')),
});

const itemRequestSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().max(120).optional().default(''),
  message: z.string().trim().max(400).optional().default(''),
  buttonText: z.string().trim().max(60).optional().default('Message us immediately'),
  prefillMessage: z.string().trim().max(300).optional().default(''),
});

const socialUrlSchema = z
  .string()
  .trim()
  .max(400)
  .refine((u) => {
    if (!u) return true;
    try {
      const parsed = new URL(u);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Social links must start with http:// or https://');

const socialLinksSchema = z.object({
  facebook: socialUrlSchema.optional().default(''),
  instagram: socialUrlSchema.optional().default(''),
  tiktok: socialUrlSchema.optional().default(''),
  x: socialUrlSchema.optional().default(''),
});

const seasonalScheduleSchema = z.object({
  startDate: z.string().trim().max(20),
  endDate: z.string().trim().max(20),
});

const seasonalSettingsSchema = z.object({
  mode: z.enum(['off', 'manual', 'auto']),
  theme: z.enum(ACTIVE_SEASONAL_THEMES as [string, ...string[]]),
  fallingEffect: z.boolean(),
  decorButtons: z.boolean(),
  decorImages: z.boolean(),
  decorHeaderFooter: z.boolean(),
  intensity: z.enum(['light', 'medium', 'heavy']),
  schedules: z.record(z.string(), seasonalScheduleSchema).optional(),
});

const mapUrlSchema = z
  .string()
  .trim()
  .max(800)
  .refine((u) => {
    if (!u) return true;
    try {
      const parsed = new URL(u);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Map link must start with http:// or https://');

const publicSettingsSchema = z.object({
  storeName: z.string().trim().min(1).max(80).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES as [string, ...string[]]).optional(),
  categories: z.array(categoryNameSchema).min(1).max(60).optional(),
  whatsappEnabled: z.boolean().optional(),
  whatsappNumber: z.string().trim().max(32).optional(),
  storeAddress: z.string().trim().max(300).optional(),
  deliveryNote: z.string().trim().max(160).optional(),
  mapUrl: mapUrlSchema.optional().or(z.literal('')),
  showMapLink: z.boolean().optional(),
  korapayEnabled: z.boolean().optional(),
  korapayMode: z.enum(['test', 'live']).optional(),
  korapayPublicKey: z.string().trim().max(200).optional(),
  cloudinaryCloudName: z
    .string()
    .trim()
    .max(80)
    .refine(
      (v) => !v || /^[a-zA-Z0-9_-]{1,80}$/.test(v),
      'Cloudinary cloud name can only contain letters, numbers, hyphens, and underscores'
    )
    .optional(),
  cloudinaryUploadPreset: z.string().trim().max(120).optional(),
  lowStockThreshold: z.number().int().min(0).max(500).optional(),
  defaultMarkupPercent: z.number().min(0).max(10000).optional(),
  aiTone: z.string().trim().max(400).optional(),
  knownBrands: z.array(z.string().trim().min(1).max(60)).max(100).optional(),
  aboutBgImage: httpUrlSchema.optional().or(z.literal('')),
  welcomeModal: welcomeModalSchema.optional(),
  itemRequest: itemRequestSchema.optional(),
  social: socialLinksSchema.optional(),
  slides: z.array(slideSchema).min(1).max(12).optional(),
  catImages: z.record(z.string(), httpUrlSchema.or(z.literal(''))).optional(),
  seasonal: seasonalSettingsSchema.optional(),
});

adminRouter.put('/settings', async (req: AdminRequest, res: Response) => {
  const parsed = publicSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
    return;
  }

  try {
    const current = await getPublicSettings();
    const d = parsed.data;
    const nextCategories =
      d.categories !== undefined
        ? normalizeCategoryList(d.categories)
        : current.categories;

    const cleanCatImages: Record<string, string> = {};
    if (d.catImages) {
      for (const [rawKey, val] of Object.entries(d.catImages)) {
        const cleanKey = sanitizeCategoryName(rawKey);
        if (cleanKey && val) {
          cleanCatImages[cleanKey] = val;
        }
      }
    }

    const next = {
      ...current,
      ...d,
      categories: nextCategories,
      whatsappNumber:
        d.whatsappNumber !== undefined
          ? sanitizeDigits(d.whatsappNumber)
          : current.whatsappNumber,
      storeAddress:
        d.storeAddress !== undefined
          ? d.storeAddress
          : (current.storeAddress ?? DEFAULT_STORE_ADDRESS),
      deliveryNote:
        d.deliveryNote !== undefined
          ? d.deliveryNote
          : (current.deliveryNote ?? DEFAULT_DELIVERY_NOTE),
      mapUrl:
        d.mapUrl !== undefined ? d.mapUrl : (current.mapUrl ?? DEFAULT_MAP_URL),
      showMapLink:
        d.showMapLink !== undefined
          ? d.showMapLink
          : (current.showMapLink ?? true),
      aboutBgImage:
        d.aboutBgImage !== undefined ? d.aboutBgImage : current.aboutBgImage || '',
      welcomeModal:
        d.welcomeModal !== undefined
          ? {
              enabled: d.welcomeModal.enabled,
              title: d.welcomeModal.title,
              message: d.welcomeModal.message,
              buttonText: d.welcomeModal.buttonText || 'Start shopping',
              image: d.welcomeModal.image || '',
            }
          : current.welcomeModal,
      itemRequest:
        d.itemRequest !== undefined
          ? {
              enabled: d.itemRequest.enabled,
              title: d.itemRequest.title,
              message: d.itemRequest.message,
              buttonText:
                d.itemRequest.buttonText || 'Message us immediately',
              prefillMessage: d.itemRequest.prefillMessage,
            }
          : current.itemRequest || DEFAULT_ITEM_REQUEST,
      social:
        d.social !== undefined
          ? {
              facebook: d.social.facebook || '',
              instagram: d.social.instagram || '',
              tiktok: d.social.tiktok || '',
              x: d.social.x || '',
            }
          : current.social || { facebook: '', instagram: '', tiktok: '', x: '' },
      slides: d.slides
        ? d.slides.map((s) => ({
            c: sanitizeCategoryName(s.c) || nextCategories[0] || 'Women',
            t: s.t,
            d: s.d,
            btn: s.btn?.trim() || `Shop ${s.c.toLowerCase()}`,
            to: s.to?.trim() || s.c,
            ...(s.img ? { img: s.img } : {}),
          }))
        : current.slides,
      catImages: d.catImages !== undefined ? cleanCatImages : current.catImages,
      seasonal:
        d.seasonal !== undefined
          ? normalizeSeasonalSettings({
              ...d.seasonal,
              theme: d.seasonal.theme as typeof current.seasonal.theme,
            })
          : current.seasonal,
      updatedAt: Date.now(),
    };

    await adminDb.collection('settings').doc('public').set(next);
    await recordActivity(
      req.adminEmail!,
      'settings.updated',
      d.seasonal && Object.keys(d).length === 1
        ? `Updated seasonal appearance (${next.seasonal.mode}: ${next.seasonal.theme})`
        : `Updated store settings (currency: ${next.currency}, Korapay: ${next.korapayEnabled ? next.korapayMode : 'disabled'})`
    );
    res.json({ settings: next });
  } catch (err) {
    handleServerError(res, err, 'Could not save settings.');
  }
});

const korapaySecretSchema = z.object({
  secretKey: z
    .string()
    .trim()
    .min(12, 'Enter a valid Korapay secret key')
    .max(250)
    .refine(
      (k) => k.startsWith('sk_test_') || k.startsWith('sk_live_'),
      'Korapay secret keys must start with sk_test_ or sk_live_'
    ),
});

adminRouter.put('/settings/korapay-secret', async (req: AdminRequest, res: Response) => {
  const parsed = korapaySecretSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid secret key.' });
    return;
  }

  try {
    const masked = await saveKorapaySecretKey(parsed.data.secretKey, req.adminEmail!);
    const webhookUrl = `${getSiteUrl(getRequestOrigin(req))}/api/webhooks/korapay`;
    const secretSummary = await getSecretSummary(webhookUrl);
    res.json({ ok: true, secretKeyMasked: masked, secretSummary });
  } catch (err) {
    handleServerError(res, err, 'Could not encrypt and store secret key.');
  }
});

adminRouter.post('/settings/test-korapay', async (req: AdminRequest, res: Response) => {
  try {
    const secretKey = await getDecryptedKorapaySecret();
    if (!secretKey) {
      res.status(400).json({
        ok: false,
        message: 'No Korapay secret key saved yet. Save a secret key first.',
      });
      return;
    }

    const result = await testKorapayConnection(secretKey);
    await recordActivity(
      req.adminEmail!,
      'settings.korapay_test',
      `Tested Korapay API connection: ${result.ok ? 'Success' : 'Failed'}`
    );
    res.json(result);
  } catch (err) {
    handleServerError(res, err, 'Connection test failed.');
  }
});

// ---------------- UNIFIED API KEYS & INTEGRATIONS VAULT ----------------

const SECRET_FIELD_KEYS = [
  'korapaySecret',
  'resendApiKey',
  'resendWebhookSecret',
  'geminiApiKey',
  'vapidPrivateKey',
  'unsubscribeSecret',
  'cronSecret',
] as const;

const saveIntegrationsSchema = z.object({
  secrets: z
    .object({
      korapaySecret: z
        .string()
        .trim()
        .max(300)
        .refine(
          (k) => !k || ((k.startsWith('sk_test_') || k.startsWith('sk_live_')) && k.length >= 12),
          'Korapay secret key must start with sk_test_ or sk_live_'
        )
        .optional(),
      resendApiKey: z
        .string()
        .trim()
        .max(300)
        .refine(
          (k) => !k || (k.startsWith('re_') && k.length >= 10),
          'Resend API key must start with re_'
        )
        .optional(),
      resendWebhookSecret: z
        .string()
        .trim()
        .max(300)
        .refine(
          (k) => !k || (k.startsWith('whsec_') && k.length >= 16),
          'Resend webhook signing secret must start with whsec_'
        )
        .optional(),
      geminiApiKey: z
        .string()
        .trim()
        .max(300)
        .refine(
          (k) => !k || k.length >= 20,
          'Gemini API key looks too short'
        )
        .optional(),
      vapidPrivateKey: z
        .string()
        .trim()
        .max(300)
        .refine(
          (k) => !k || k.length >= 20,
          'VAPID private key looks too short'
        )
        .optional(),
      unsubscribeSecret: z
        .string()
        .trim()
        .max(300)
        .refine(
          (k) => !k || k.length >= 16,
          'Unsubscribe HMAC secret must be at least 16 characters'
        )
        .optional(),
      cronSecret: z
        .string()
        .trim()
        .max(300)
        .refine(
          (k) => !k || k.length >= 12,
          'Cron secret must be at least 12 characters'
        )
        .optional(),
    })
    .optional(),
  clearSecrets: z.array(z.enum(SECRET_FIELD_KEYS)).max(10).optional(),
  config: z
    .object({
      korapayEnabled: z.boolean().optional(),
      korapayMode: z.enum(['test', 'live']).optional(),
      korapayPublicKey: z.string().trim().max(200).optional(),
      cloudinaryCloudName: z
        .string()
        .trim()
        .max(80)
        .refine(
          (v) => !v || /^[a-zA-Z0-9_-]{1,80}$/.test(v),
          'Cloudinary cloud name can only contain letters, numbers, hyphens, and underscores'
        )
        .optional(),
      cloudinaryUploadPreset: z.string().trim().max(120).optional(),
      geminiModel: z.string().trim().max(80).optional(),
      vapidPublicKey: z.string().trim().max(300).optional(),
      vapidSubject: z
        .string()
        .trim()
        .max(200)
        .refine(
          (v) => !v || v.startsWith('mailto:') || v.startsWith('https://'),
          'VAPID subject must start with mailto: or https://'
        )
        .optional(),
    })
    .optional(),
});

async function buildIntegrationsResponse(req: Request) {
  const baseUrl = getSiteUrl(getRequestOrigin(req));
  const publicSettings = await getPublicSettings();
  const integrations = await getFullIntegrationsSummary({
    publicSettings,
    korapayWebhookUrl: `${baseUrl}/api/webhooks/korapay`,
    resendWebhookUrl: `${baseUrl}/api/inbound-email`,
    cronCleanupUrl: `${baseUrl}/api/cron/cleanup`,
  });
  return { integrations, publicSettings };
}

adminRouter.get('/integrations', async (req: AdminRequest, res: Response) => {
  try {
    const { integrations } = await buildIntegrationsResponse(req);
    res.json({ integrations });
  } catch (err) {
    handleServerError(res, err, 'Could not load API integrations.');
  }
});

adminRouter.put('/integrations', async (req: AdminRequest, res: Response) => {
  const parsed = saveIntegrationsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid integration configuration.',
    });
    return;
  }

  try {
    const d = parsed.data;
    const cfg = d.config || {};

    const hasPublicChanges =
      cfg.korapayEnabled !== undefined ||
      cfg.korapayMode !== undefined ||
      cfg.korapayPublicKey !== undefined ||
      cfg.cloudinaryCloudName !== undefined ||
      cfg.cloudinaryUploadPreset !== undefined;

    if (hasPublicChanges) {
      const current = await getPublicSettings();
      const nextPublic = {
        ...current,
        ...(cfg.korapayEnabled !== undefined ? { korapayEnabled: cfg.korapayEnabled } : {}),
        ...(cfg.korapayMode !== undefined ? { korapayMode: cfg.korapayMode } : {}),
        ...(cfg.korapayPublicKey !== undefined
          ? { korapayPublicKey: cfg.korapayPublicKey }
          : {}),
        ...(cfg.cloudinaryCloudName !== undefined
          ? { cloudinaryCloudName: cfg.cloudinaryCloudName }
          : {}),
        ...(cfg.cloudinaryUploadPreset !== undefined
          ? { cloudinaryUploadPreset: cfg.cloudinaryUploadPreset }
          : {}),
        updatedAt: Date.now(),
      };
      await adminDb.collection('settings').doc('public').set(nextPublic);
    }

    const vaultSecrets: Partial<Record<SecretFieldKey, string>> = {};
    for (const key of SECRET_FIELD_KEYS) {
      const val = d.secrets?.[key];
      if (typeof val === 'string' && val.trim()) {
        vaultSecrets[key] = val.trim();
      }
    }

    const { maskedUpdated } = await saveIntegrationsVault({
      adminEmail: req.adminEmail!,
      secrets: vaultSecrets,
      clearSecrets: d.clearSecrets as SecretFieldKey[] | undefined,
      config: {
        ...(cfg.geminiModel !== undefined ? { geminiModel: cfg.geminiModel } : {}),
        ...(cfg.vapidPublicKey !== undefined
          ? { vapidPublicKey: cfg.vapidPublicKey }
          : {}),
        ...(cfg.vapidSubject !== undefined ? { vapidSubject: cfg.vapidSubject } : {}),
      },
    });

    if (
      vaultSecrets.vapidPrivateKey ||
      d.clearSecrets?.includes('vapidPrivateKey') ||
      cfg.vapidPublicKey !== undefined ||
      cfg.vapidSubject !== undefined
    ) {
      resetVapidConfigured();
    }

    const changedLabels = [
      ...Object.keys(maskedUpdated),
      ...(d.clearSecrets || []).map((k) => `${k} (cleared)`),
      ...(hasPublicChanges ? ['storefront_keys'] : []),
      ...(cfg.geminiModel !== undefined ? ['geminiModel'] : []),
      ...(cfg.vapidPublicKey !== undefined ? ['vapidPublicKey'] : []),
    ];

    if (changedLabels.length > 0) {
      await recordActivity(
        req.adminEmail!,
        'settings.integrations',
        `Updated API configuration: ${changedLabels.join(', ')}`
      );
    }

    const { integrations, publicSettings } = await buildIntegrationsResponse(req);
    res.json({ ok: true, integrations, settings: publicSettings });
  } catch (err) {
    handleServerError(res, err, 'Could not save API configuration.');
  }
});

adminRouter.post(
  '/integrations/generate-vapid',
  async (req: AdminRequest, res: Response) => {
    try {
      const pair = await generateVapidKeyPair();
      const { integrations: current } = await buildIntegrationsResponse(req);

      await saveIntegrationsVault({
        adminEmail: req.adminEmail!,
        secrets: { vapidPrivateKey: pair.privateKey },
        config: {
          vapidPublicKey: pair.publicKey,
          vapidSubject:
            current.config.vapidSubject || `mailto:${current.config.supportEmail}`,
        },
      });

      resetVapidConfigured();
      await recordActivity(
        req.adminEmail!,
        'settings.vapid_generated',
        'Generated new Web Push VAPID key pair'
      );

      const { integrations } = await buildIntegrationsResponse(req);
      res.json({
        ok: true,
        vapidPublicKey: pair.publicKey,
        integrations,
      });
    } catch (err) {
      handleServerError(res, err, 'Could not generate VAPID keys.');
    }
  }
);

const generateSecretSchema = z.object({
  target: z.enum(['unsubscribeSecret', 'cronSecret']),
});

adminRouter.post(
  '/integrations/generate-secret',
  async (req: AdminRequest, res: Response) => {
    const parsed = generateSecretSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid secret target.' });
      return;
    }

    try {
      const generated = crypto.randomBytes(32).toString('hex');
      const { maskedUpdated } = await saveIntegrationsVault({
        adminEmail: req.adminEmail!,
        secrets: { [parsed.data.target]: generated },
      });

      await recordActivity(
        req.adminEmail!,
        'settings.secret_generated',
        `Generated ${parsed.data.target} (${maskedUpdated[parsed.data.target] || '••••'})`
      );

      const { integrations } = await buildIntegrationsResponse(req);
      res.json({ ok: true, integrations });
    } catch (err) {
      handleServerError(res, err, 'Could not generate signing secret.');
    }
  }
);

const testProviderSchema = z.object({
  secretKey: z.string().trim().max(300).optional(),
  apiKey: z.string().trim().max(300).optional(),
  webhookSecret: z.string().trim().max(300).optional(),
  model: z.string().trim().max(80).optional(),
  cloudName: z.string().trim().max(80).optional(),
  uploadPreset: z.string().trim().max(120).optional(),
  publicKey: z.string().trim().max(300).optional(),
  privateKey: z.string().trim().max(300).optional(),
  subject: z.string().trim().max(200).optional(),
});

const TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

adminRouter.post(
  '/integrations/test/:provider',
  async (req: AdminRequest, res: Response) => {
    const provider = String(req.params.provider || '').trim() as IntegrationProviderId;
    const allowedProviders: IntegrationProviderId[] = [
      'korapay',
      'resend',
      'resend_webhook',
      'gemini',
      'cloudinary',
      'vapid',
      'firebase',
    ];
    if (!allowedProviders.includes(provider)) {
      res.status(400).json({ error: 'Unknown integration provider.' });
      return;
    }

    const parsed = testProviderSchema.safeParse(req.body || {});
    const input = parsed.success ? parsed.data : {};

    try {
      let result: { ok: boolean; message: string; details?: string };

      if (provider === 'korapay') {
        const keyToTest = input.secretKey || (await getDecryptedKorapaySecret()) || '';
        if (!keyToTest) {
          result = {
            ok: false,
            message: 'No Korapay secret key saved yet. Enter sk_test_... or sk_live_... first.',
          };
        } else {
          result = await testKorapayConnection(keyToTest);
        }
      } else if (provider === 'resend') {
        result = await testResendConnection(input.apiKey);
      } else if (provider === 'resend_webhook') {
        result = await testResendWebhookConfig(input.webhookSecret);
      } else if (provider === 'gemini') {
        result = await testGeminiConnection({
          apiKey: input.apiKey,
          model: input.model,
        });
      } else if (provider === 'cloudinary') {
        const settings = await getPublicSettings();
        const cloudName =
          (input.cloudName || '').trim() ||
          (settings.cloudinaryCloudName || '').trim() ||
          (process.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
        const uploadPreset =
          (input.uploadPreset || '').trim() ||
          (settings.cloudinaryUploadPreset || '').trim() ||
          (process.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();

        if (!cloudName || !uploadPreset) {
          result = {
            ok: false,
            message: 'Enter both your Cloudinary Cloud Name and Unsigned Upload Preset.',
          };
        } else if (!/^[a-zA-Z0-9_-]{1,80}$/.test(cloudName)) {
          result = {
            ok: false,
            message: 'Cloudinary Cloud Name contains invalid characters.',
          };
        } else {
          try {
            const body = new URLSearchParams({
              file: TINY_PNG_DATA_URI,
              upload_preset: uploadPreset,
              folder: 'silvwears/conn-test',
            });
            const cldRes = await fetch(
              `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: body.toString(),
                signal: AbortSignal.timeout(10000),
              }
            );
            const cldJson = (await cldRes.json().catch(() => null)) as {
              secure_url?: string;
              error?: { message?: string };
            } | null;

            if (cldRes.ok && cldJson?.secure_url) {
              result = {
                ok: true,
                message: `Cloudinary connected (${cloudName} / ${uploadPreset}).`,
                details: 'Unsigned browser uploads verified and ready.',
              };
            } else {
              const errMsg = cldJson?.error?.message || `HTTP ${cldRes.status}`;
              result = {
                ok: false,
                message: `Cloudinary error: ${errMsg}`,
                details:
                  errMsg.toLowerCase().includes('whitelisted') ||
                  errMsg.toLowerCase().includes('signed')
                    ? 'In Cloudinary → Settings → Upload → Upload presets, set Signing Mode to "Unsigned".'
                    : undefined,
              };
            }
          } catch {
            result = {
              ok: false,
              message: 'Could not reach Cloudinary API. Check network connectivity.',
            };
          }
        }
      } else if (provider === 'vapid') {
        result = await testVapidConnection({
          publicKey: input.publicKey,
          privateKey: input.privateKey,
          subject: input.subject,
        });
      } else {
        // firebase health & auth verification
        const [pubSnap, userList] = await Promise.all([
          adminDb.collection('settings').doc('public').get(),
          adminAuth.listUsers(1),
        ]);
        const project = firebaseProjectId || 'connected';
        result = {
          ok: true,
          message: `Firebase Firestore & Auth Admin SDK connected (${project}).`,
          details: `Settings doc ${pubSnap.exists ? 'present' : 'ready'}; Auth directory accessible (${userList.users.length >= 0 ? 'verified' : 'ok'}).`,
        };
      }

      await recordActivity(
        req.adminEmail!,
        'settings.integration_test',
        `Tested ${provider} connection: ${result.ok ? 'Passed' : 'Failed'}`
      );

      res.json({
        provider,
        ...result,
      } satisfies IntegrationTestResult);
    } catch (err) {
      res.status(200).json({
        ok: false,
        provider,
        message:
          err instanceof Error ? err.message : `Connection test failed for ${provider}.`,
      } satisfies IntegrationTestResult);
    }
  }
);

// ---------------- AI PRODUCT SYNTHESIS & COLOR SCAN (Gemini) ----------------

const synthesizeRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 240,
  keyPrefix: 'ai-synthesize',
});

const imageSourceSchema = z.object({
  image: z.string().max(6_500_000).optional(),
  imageUrl: z.string().trim().max(1500).optional(),
  mime: z
    .enum(['image/jpeg', 'image/png', 'image/webp'])
    .optional()
    .default('image/jpeg'),
});

const synthesizeSchema = z.object({
  image: z.string().max(6_500_000).optional(),
  imageUrl: z.string().trim().max(1500).optional(),
  mime: z
    .enum(['image/jpeg', 'image/png', 'image/webp'])
    .optional()
    .default('image/jpeg'),
  images: z.array(imageSourceSchema).max(8).optional(),
  brands: z.array(z.string().trim().max(80)).max(100).optional(),
  categories: z.array(z.string().trim().max(60)).max(60).optional(),
  tone: z.string().trim().max(400).optional(),
  currency: z.string().trim().max(12).optional(),
});

const analyzeColorsSchema = z.object({
  images: z.array(imageSourceSchema).min(1, 'Upload at least one image first.').max(8),
  name: z.string().trim().max(160).optional(),
  brand: z.string().trim().max(80).optional(),
  cat: z.string().trim().max(40).optional(),
  includeWebSearch: z.boolean().optional().default(false),
  webOnly: z.boolean().optional().default(false),
  existingColors: z
    .array(
      z.object({
        name: z.string().trim().max(40),
        hex: z.string().trim().max(16).optional().default('#6B7280'),
      })
    )
    .max(20)
    .optional(),
});

function isDisallowedImageHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '[::1]' ||
    h === 'metadata.google.internal' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) {
    return true;
  }
  const match172 = h.match(/^172\.(\d+)\./);
  if (match172) {
    const oct = Number(match172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  if (h.startsWith('[')) {
    return true;
  }
  return false;
}

function toFastVisionUrl(rawUrl: string, maxWidth = 768): string {
  if (!rawUrl.startsWith('https://res.cloudinary.com/')) {
    return rawUrl;
  }
  const marker = '/image/upload/';
  const idx = rawUrl.indexOf(marker);
  if (idx === -1) return rawUrl;
  const after = rawUrl.slice(idx + marker.length);
  // Insert lightweight resize/compression only when not already transformed
  if (/^(?:v\d+\/|silvwears\/)/.test(after)) {
    return `${rawUrl.slice(0, idx + marker.length)}w_${maxWidth},c_limit,q_auto:good,f_jpg/${after}`;
  }
  return rawUrl;
}

async function resolveImageForGemini(
  input: {
    image?: string;
    imageUrl?: string;
    mime?: 'image/jpeg' | 'image/png' | 'image/webp';
  },
  visionWidth = 768
): Promise<(GeminiImagePart & { sourceUrl: string }) | null> {
  let mimeType: 'image/jpeg' | 'image/png' | 'image/webp' = input.mime || 'image/jpeg';

  if (input.image && input.image.trim().length > 20) {
    const raw = input.image.trim();
    const dataUrlMatch = raw.match(
      /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/
    );
    const imageBase64 = dataUrlMatch
      ? dataUrlMatch[2].replace(/\s+/g, '')
      : raw.replace(/\s+/g, '');
    if (dataUrlMatch) {
      mimeType = dataUrlMatch[1] as 'image/jpeg' | 'image/png' | 'image/webp';
    }
    return {
      imageBase64,
      mimeType,
      sourceUrl: input.imageUrl?.trim() || '',
    };
  }

  const url = input.imageUrl?.trim() || '';
  if (!url) return null;

  const localAssetMatch = url.match(
    /^\/src\/assets\/images\/([a-zA-Z0-9_\-.]+)$/
  );
  if (localAssetMatch) {
    const fileName = localAssetMatch[1];
    const candidates = [
      path.resolve(process.cwd(), 'src/assets/images', fileName),
      path.resolve(process.cwd(), 'dist/src/assets/images', fileName),
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) {
      throw new Error('Could not locate product image on server.');
    }
    const buf = fs.readFileSync(found);
    mimeType = fileName.endsWith('.png')
      ? 'image/png'
      : fileName.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    return {
      imageBase64: buf.toString('base64'),
      mimeType,
      sourceUrl: url,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('Invalid product image URL.');
  }

  if (parsedUrl.protocol !== 'https:' || isDisallowedImageHost(parsedUrl.hostname)) {
    throw new Error('Product image URL must be a public https:// image.');
  }

  const originalTarget = parsedUrl.toString();
  const fastTarget = toFastVisionUrl(originalTarget, visionWidth);
  const candidates =
    fastTarget !== originalTarget
      ? [fastTarget, originalTarget]
      : [originalTarget];

  let imgRes: globalThis.Response | null = null;
  for (const target of candidates) {
    try {
      const attempt = await fetch(target, {
        signal: AbortSignal.timeout(7000),
        headers: {
          Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8',
          'User-Agent': 'silvwears-store/1.0',
        },
      });
      if (attempt.ok) {
        imgRes = attempt;
        break;
      }
    } catch {
      // try next fallback URL candidate
    }
  }

  if (!imgRes || !imgRes.ok) {
    throw new Error('Could not load stored product photo for analysis.');
  }
  const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
  if (!ct.startsWith('image/')) {
    throw new Error('Product image URL did not return an image.');
  }
  if (ct.includes('png')) mimeType = 'image/png';
  else if (ct.includes('webp')) mimeType = 'image/webp';
  else mimeType = 'image/jpeg';

  const buf = Buffer.from(await imgRes.arrayBuffer());
  if (buf.length > 5 * 1024 * 1024) {
    throw new Error('Image is too large for AI analysis.');
  }

  return {
    imageBase64: buf.toString('base64'),
    mimeType,
    sourceUrl: url,
  };
}

function sendGeminiError(res: Response, err: unknown, fallback: string): void {
  let msg = err instanceof Error ? err.message : '';
  if (msg.trim().startsWith('{')) {
    try {
      const parsedErr = JSON.parse(msg) as {
        error?: { message?: string; status?: string; code?: number };
      };
      if (parsedErr.error?.message) {
        msg = `${parsedErr.error.status || ''} ${parsedErr.error.message}`.trim();
      }
    } catch {
      // keep original msg
    }
  }
  if (msg.includes('GEMINI_API_KEY')) {
    res.status(500).json({
      error: 'Gemini API key is not configured yet. Add it in Admin → API Keys.',
    });
    return;
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    res.status(429).json({
      error: 'AI quota limit reached. Please try again in a moment.',
    });
    return;
  }
  if (msg.includes('UNAVAILABLE') || msg.includes('high demand') || msg.includes('503')) {
    res.status(503).json({
      error: 'AI service is temporarily busy. Please try again in a few seconds.',
    });
    return;
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    res.status(502).json({
      error: 'Gemini API key was rejected. Check your Gemini key in Admin → API Keys.',
    });
    return;
  }
  res.status(502).json({
    error: msg || fallback,
  });
}

function mapDetectedColorsToUrls(
  detected: Array<{ name: string; hex: string; imageIndex: number | null }>,
  resolvedImages: Array<GeminiImagePart & { sourceUrl: string }>
): ProductColor[] {
  return detected.map((c) => {
    const linkedUrl =
      c.imageIndex !== null && resolvedImages[c.imageIndex]?.sourceUrl
        ? resolvedImages[c.imageIndex].sourceUrl
        : undefined;
    return {
      name: c.name,
      hex: normalizeHexColor(c.hex),
      ...(linkedUrl ? { imageUrl: linkedUrl } : {}),
      source: 'uploaded' as const,
    };
  });
}

function mergeColorCandidates(
  existingApproved: ProductColor[],
  uploadedDetected: ProductColor[],
  webFound: Array<{
    name: string;
    hex: string;
    imageUrl: string;
    sourcePageUrl?: string;
    watermarkStatus?: 'clean' | 'minor' | 'cleaned';
  }>
): ProductColor[] {
  const byKey = new Map<string, ProductColor>();

  for (const c of existingApproved) {
    const key = c.name.trim().toLowerCase();
    if (!key) continue;
    byKey.set(key, {
      name: c.name.trim(),
      hex: normalizeHexColor(c.hex),
      ...(c.imageUrl?.trim() ? { imageUrl: c.imageUrl.trim() } : {}),
      source: 'uploaded',
    });
  }

  for (const c of uploadedDetected) {
    const key = c.name.trim().toLowerCase();
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, c);
    } else if (!prev.imageUrl && c.imageUrl) {
      byKey.set(key, { ...prev, imageUrl: c.imageUrl });
    }
  }

  for (const w of webFound) {
    const key = w.name.trim().toLowerCase();
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        name: w.name,
        hex: normalizeHexColor(w.hex),
        imageUrl: w.imageUrl,
        source: 'web',
        ...(w.sourcePageUrl ? { sourcePageUrl: w.sourcePageUrl } : {}),
        ...(w.watermarkStatus ? { watermarkStatus: w.watermarkStatus } : {}),
      });
    } else if (!prev.imageUrl && w.imageUrl) {
      byKey.set(key, {
        ...prev,
        imageUrl: w.imageUrl,
        source: 'web',
        ...(w.sourcePageUrl ? { sourcePageUrl: w.sourcePageUrl } : {}),
        ...(w.watermarkStatus ? { watermarkStatus: w.watermarkStatus } : {}),
      });
    }
  }

  return Array.from(byKey.values()).slice(0, 20);
}

function isFatalAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('GEMINI_API_KEY') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429')
  );
}

adminRouter.post(
  '/synthesize',
  synthesizeRateLimit,
  async (req: AdminRequest, res: Response) => {
    const parsed = synthesizeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid synthesis request.',
      });
      return;
    }

    const input = parsed.data;
    const rawInputs =
      Array.isArray(input.images) && input.images.length > 0
        ? input.images
        : input.image || input.imageUrl
          ? [{ image: input.image, imageUrl: input.imageUrl, mime: input.mime }]
          : [];

    if (rawInputs.length === 0) {
      res.status(400).json({
        error: 'Upload a product image first, then tap AI Synthesize.',
      });
      return;
    }

    try {
      const resolved = (
        await Promise.all(rawInputs.slice(0, 8).map(resolveImageForGemini))
      ).filter((x): x is GeminiImagePart & { sourceUrl: string } => x !== null);

      if (resolved.length === 0) {
        res.status(400).json({
          error: 'Upload a product image first, then tap AI Synthesize.',
        });
        return;
      }

      const settings = await getPublicSettings();
      const result = await synthesizeProductFromImage({
        images: resolved.map(({ imageBase64, mimeType }) => ({
          imageBase64,
          mimeType,
        })),
        brands: input.brands ?? settings.knownBrands ?? [],
        categories:
          input.categories && input.categories.length > 0
            ? input.categories
            : settings.categories,
        tone: input.tone || settings.aiTone || DEFAULT_AI_TONE,
        currency: input.currency || settings.currency || 'NGN',
      });

      const mappedColors = mapDetectedColorsToUrls(result.colors, resolved);

      await recordActivity(
        req.adminEmail!,
        'product.ai_synthesized',
        `AI synthesized listing details for "${result.name || 'product'}" (${result.category}, ${mappedColors.length} color(s))`
      );

      res.json({
        ...result,
        colors: mappedColors,
      });
    } catch (err) {
      sendGeminiError(res, err, 'Could not analyze the product image. Try again.');
    }
  }
);

const bulkGroupSchema = z.object({
  images: z
    .array(imageSourceSchema)
    .min(1, 'Upload at least 1 image.')
    .max(50, 'Bulk scan supports up to 50 images per batch.'),
});

adminRouter.post(
  '/bulk-group',
  synthesizeRateLimit,
  async (req: AdminRequest, res: Response) => {
    const parsed = bulkGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid bulk image batch.',
      });
      return;
    }

    try {
      const inputs = parsed.data.images;
      const settled: Array<(GeminiImagePart & { sourceUrl: string }) | null> =
        new Array(inputs.length).fill(null);

      // Fetch compact 384px thumbnails in batches of 10 so all 50 images resolve quickly
      for (let i = 0; i < inputs.length; i += 10) {
        const slice = inputs.slice(i, i + 10);
        const batchOutcomes = await Promise.allSettled(
          slice.map((item) => resolveImageForGemini(item, 384))
        );
        batchOutcomes.forEach((outcome, offset) => {
          settled[i + offset] =
            outcome.status === 'fulfilled' ? outcome.value : null;
        });
      }

      const resolvedWithOrigIdx: Array<{
        origIdx: number;
        part: GeminiImagePart & { sourceUrl: string };
      }> = [];
      const failedIndices: number[] = [];

      settled.forEach((part, idx) => {
        if (part) {
          resolvedWithOrigIdx.push({ origIdx: idx, part });
        } else {
          failedIndices.push(idx);
        }
      });

      if (resolvedWithOrigIdx.length === 0) {
        res.status(400).json({
          error: 'Could not read any of the uploaded product photos.',
        });
        return;
      }

      const rawGroups = await groupBulkProductImages(
        resolvedWithOrigIdx.map(({ part }) => ({
          imageBase64: part.imageBase64,
          mimeType: part.mimeType,
        }))
      );

      const groups = rawGroups
        .map((g) => ({
          imageIndices: g.imageIndices
            .map((compactIdx) => resolvedWithOrigIdx[compactIdx]?.origIdx)
            .filter((idx): idx is number => typeof idx === 'number'),
          hintTitle: g.hintTitle,
        }))
        .filter((g) => g.imageIndices.length > 0);

      for (const fIdx of failedIndices) {
        groups.push({ imageIndices: [fIdx], hintTitle: 'Product' });
      }

      res.json({ groups });
    } catch (err) {
      sendGeminiError(res, err, 'Could not group bulk product photos. Try again.');
    }
  }
);

const bulkSynthesizeSchema = z.object({
  groups: z
    .array(
      z.object({
        images: z.array(imageSourceSchema).min(1).max(8),
        hintTitle: z.string().trim().max(100).optional(),
      })
    )
    .min(1)
    .max(5),
  brands: z.array(z.string().trim().max(80)).max(100).optional(),
  categories: z.array(z.string().trim().max(60)).max(60).optional(),
  tone: z.string().trim().max(400).optional(),
  currency: z.string().trim().max(12).optional(),
});

adminRouter.post(
  '/bulk-synthesize',
  synthesizeRateLimit,
  async (req: AdminRequest, res: Response) => {
    const parsed = bulkSynthesizeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message || 'Invalid bulk synthesis request.',
      });
      return;
    }

    try {
      const settings = await getPublicSettings();
      const brands = parsed.data.brands ?? settings.knownBrands ?? [];
      const categories =
        parsed.data.categories && parsed.data.categories.length > 0
          ? parsed.data.categories
          : settings.categories;
      const tone = parsed.data.tone || settings.aiTone || DEFAULT_AI_TONE;
      const currency = parsed.data.currency || settings.currency || 'NGN';

      const items = await Promise.all(
        parsed.data.groups.map(async (group, index) => {
          try {
            const resolved = (
              await Promise.all(
                group.images.slice(0, 8).map((img) => resolveImageForGemini(img, 768))
              )
            ).filter(
              (x): x is GeminiImagePart & { sourceUrl: string } => x !== null
            );

            if (resolved.length === 0) {
              return { index, error: 'Could not read group images.' };
            }

            const result = await synthesizeProductFromImage({
              images: resolved.map(({ imageBase64, mimeType }) => ({
                imageBase64,
                mimeType,
              })),
              brands,
              categories,
              tone,
              currency,
              fastMode: true,
            });

            const mappedColors = mapDetectedColorsToUrls(result.colors, resolved);
            return {
              index,
              result: {
                ...result,
                colors: mappedColors,
              },
            };
          } catch (err) {
            if (isFatalAiError(err)) throw err;
            return {
              index,
              error:
                err instanceof Error ? err.message : 'Could not analyze product.',
            };
          }
        })
      );

      res.json({ items });
    } catch (err) {
      sendGeminiError(
        res,
        err,
        'Could not analyze bulk product details. Try again.'
      );
    }
  }
);

adminRouter.post(
  '/analyze-colors',
  synthesizeRateLimit,
  async (req: AdminRequest, res: Response) => {
    const parsed = analyzeColorsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Upload at least one image first.',
      });
      return;
    }

    try {
      const resolved = (
        await Promise.all(parsed.data.images.slice(0, 8).map(resolveImageForGemini))
      ).filter((x): x is GeminiImagePart & { sourceUrl: string } => x !== null);

      if (resolved.length === 0) {
        res.status(400).json({ error: 'No readable images were found.' });
        return;
      }

      const uploadedPromise = parsed.data.webOnly
        ? Promise.resolve([])
        : analyzeProductColorsFromImages(
            resolved.map(({ imageBase64, mimeType }) => ({ imageBase64, mimeType })),
            { name: parsed.data.name, cat: parsed.data.cat }
          ).then((det) => mapDetectedColorsToUrls(det, resolved));

      const webPromise =
        parsed.data.includeWebSearch || parsed.data.webOnly
          ? findWebColorImagesForProduct({
              name: parsed.data.name,
              brand: parsed.data.brand,
              cat: parsed.data.cat,
              coverImage: {
                imageBase64: resolved[0].imageBase64,
                mimeType: resolved[0].mimeType,
              },
              coverImageUrl: resolved[0].sourceUrl,
              existingColors: parsed.data.existingColors || [],
            })
          : Promise.resolve([]);

      const [uploadedColors, webColors] = await Promise.all([
        uploadedPromise,
        webPromise.catch((err) => {
          if (parsed.data.webOnly || isFatalAiError(err)) throw err;
          return [];
        }),
      ]);

      const colors = parsed.data.webOnly
        ? mergeColorCandidates([], [], webColors)
        : mergeColorCandidates([], uploadedColors, webColors);

      res.json({ colors });
    } catch (err) {
      sendGeminiError(res, err, 'Could not detect product colors right now.');
    }
  }
);

const scanStoreColorsSchema = z.object({
  productIds: z.array(z.string().trim().min(1).max(64)).min(1).max(2),
  includeWebSearch: z.boolean().optional().default(true),
});

adminRouter.post(
  '/colors/scan',
  synthesizeRateLimit,
  async (req: AdminRequest, res: Response) => {
    const parsed = scanStoreColorsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Select up to 2 products per scan batch.',
      });
      return;
    }

    try {
      const results: Array<{
        productId: string;
        pendingColors: ProductColor[];
        error?: string;
      }> = [];

      for (const productId of parsed.data.productIds) {
        const docRef = adminDb.collection('products').doc(productId);
        const snap = await docRef.get();
        if (!snap.exists) {
          results.push({ productId, pendingColors: [], error: 'Product not found.' });
          continue;
        }
        const prod = { ...(snap.data() as Product), id: snap.id };
        const imgUrls = (prod.images || []).map(getImageUrl).filter(Boolean).slice(0, 8);
        if (imgUrls.length === 0) {
          results.push({ productId, pendingColors: [], error: 'No uploaded photos.' });
          continue;
        }

        const settledImages = await Promise.allSettled(
          imgUrls.map((url) => resolveImageForGemini({ imageUrl: url }))
        );
        const resolved: Array<GeminiImagePart & { sourceUrl: string }> = [];
        let loadErr: string | null = null;
        for (const outcome of settledImages) {
          if (outcome.status === 'fulfilled' && outcome.value) {
            resolved.push(outcome.value);
          } else if (outcome.status === 'rejected') {
            loadErr =
              outcome.reason instanceof Error
                ? outcome.reason.message
                : 'Could not load image';
          }
        }

        if (resolved.length === 0) {
          results.push({
            productId,
            pendingColors: [],
            error: loadErr || 'Could not load product photos.',
          });
          continue;
        }

        const visionPromise = analyzeProductColorsFromImages(
          resolved.map(({ imageBase64, mimeType }) => ({ imageBase64, mimeType })),
          { name: prod.name, cat: prod.cat }
        ).then((det) => mapDetectedColorsToUrls(det, resolved));

        const webPromise = parsed.data.includeWebSearch
          ? findWebColorImagesForProduct({
              name: prod.name,
              brand: prod.brand,
              cat: prod.cat,
              coverImage: {
                imageBase64: resolved[0].imageBase64,
                mimeType: resolved[0].mimeType,
              },
              coverImageUrl: resolved[0].sourceUrl,
              existingColors: Array.isArray(prod.colors) ? prod.colors : [],
            }).catch((err) => {
              if (isFatalAiError(err)) throw err;
              return [];
            })
          : Promise.resolve([]);

        const [uploadedColors, webColors] = await Promise.all([
          visionPromise,
          webPromise,
        ]);

        const pendingColors = sanitizeProductColors(
          mergeColorCandidates(
            Array.isArray(prod.colors) ? prod.colors : [],
            uploadedColors,
            webColors
          ),
          { preserveSource: true }
        );

        await docRef.update({
          pendingColors,
          updatedAt: Date.now(),
        });

        results.push({ productId, pendingColors });
      }

      res.json({ results });
    } catch (err) {
      sendGeminiError(res, err, 'Could not scan store colors right now.');
    }
  }
);

const fetchImageDataSchema = z.object({
  url: httpUrlSchema,
});

adminRouter.post('/fetch-image-data', async (req: AdminRequest, res: Response) => {
  const parsed = fetchImageDataSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image URL.' });
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(parsed.data.url);
  } catch {
    res.status(400).json({ error: 'Invalid image URL.' });
    return;
  }

  if (parsedUrl.protocol !== 'https:' || isDisallowedImageHost(parsedUrl.hostname)) {
    res.status(400).json({ error: 'Only public https:// image URLs are allowed.' });
    return;
  }

  try {
    const imgRes = await fetch(parsedUrl.toString(), {
      redirect: 'follow',
      signal: AbortSignal.timeout(6000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SilvWearsCatalogBot/1.0)',
        Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8',
      },
    });
    if (!imgRes.ok) {
      res.status(400).json({ error: 'Could not download remote image.' });
      return;
    }

    const finalParsed = new URL(imgRes.url || parsedUrl.toString());
    if (
      finalParsed.protocol !== 'https:' ||
      isDisallowedImageHost(finalParsed.hostname)
    ) {
      res.status(400).json({ error: 'Blocked redirect image host.' });
      return;
    }

    const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
    const mimeType = ct.includes('png')
      ? 'image/png'
      : ct.includes('webp')
        ? 'image/webp'
        : ct.includes('jpeg') || ct.includes('jpg')
          ? 'image/jpeg'
          : null;
    if (!mimeType) {
      res.status(400).json({ error: 'URL did not return a JPEG, PNG, or WebP image.' });
      return;
    }

    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'Remote image exceeds 4 MB.' });
      return;
    }

    res.json({
      dataUrl: `data:${mimeType};base64,${buf.toString('base64')}`,
      mimeType,
    });
  } catch {
    res.status(502).json({ error: 'Could not fetch remote image.' });
  }
});

const removeWatermarkSchema = z.object({
  image: z.string().max(6_500_000).optional(),
  imageUrl: z.string().trim().max(1500).optional(),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional().default('image/jpeg'),
});

adminRouter.post(
  '/remove-watermark',
  synthesizeRateLimit,
  async (req: AdminRequest, res: Response) => {
    const parsed = removeWatermarkSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.image && !parsed.data.imageUrl)) {
      res.status(400).json({ error: 'Provide a photo URL or image data to clean.' });
      return;
    }

    try {
      const resolved = await resolveImageForGemini(parsed.data);
      if (!resolved) {
        res.status(400).json({ error: 'Could not read image for watermark cleanup.' });
        return;
      }

      const cleaned = await removeWatermarkWithAi({
        imageBase64: resolved.imageBase64,
        mimeType: resolved.mimeType,
      });

      res.json({
        dataUrl: `data:${cleaned.mimeType};base64,${cleaned.imageBase64}`,
        mimeType: cleaned.mimeType,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('paid GEMINI_API_KEY')) {
        res.status(402).json({ error: msg });
        return;
      }
      sendGeminiError(res, err, 'Could not clean watermark from this image right now.');
    }
  }
);

const approveColorsSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1).max(64),
        colors: z.array(productColorSchema).max(20),
        images: z.array(productImageSchema).max(8).optional(),
      })
    )
    .min(1)
    .max(100),
});

adminRouter.post('/colors/approve', async (req: AdminRequest, res: Response) => {
  const parsed = approveColorsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid color approval payload.',
    });
    return;
  }

  try {
    const now = Date.now();
    const batch = adminDb.batch();
    let updatedCount = 0;

    for (const item of parsed.data.items) {
      const ref = adminDb.collection('products').doc(item.productId);
      const snap = await ref.get();
      if (!snap.exists) continue;
      const cleanColors = sanitizeProductColors(item.colors);
      const patch: Record<string, unknown> = {
        colors: cleanColors.length > 0 ? cleanColors : FieldValue.delete(),
        pendingColors: FieldValue.delete(),
        updatedAt: now,
      };
      if (Array.isArray(item.images)) {
        patch.images = item.images;
      }
      batch.update(ref, patch);
      updatedCount++;
    }

    if (updatedCount > 0) {
      await batch.commit();
      await recordActivity(
        req.adminEmail!,
        'product.colors_approved',
        `Reviewed and saved color options for ${updatedCount} product(s)`
      );
    }

    res.json({ ok: true, updatedCount });
  } catch (err) {
    handleServerError(res, err, 'Could not save approved colors.');
  }
});

const dismissColorsSchema = z.object({
  productIds: z.array(z.string().trim().min(1).max(64)).min(1).max(100),
});

adminRouter.post('/colors/dismiss', async (req: AdminRequest, res: Response) => {
  const parsed = dismissColorsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid product IDs.' });
    return;
  }

  try {
    const now = Date.now();
    const batch = adminDb.batch();
    for (const pid of parsed.data.productIds) {
      batch.update(adminDb.collection('products').doc(pid), {
        pendingColors: FieldValue.delete(),
        updatedAt: now,
      });
    }
    await batch.commit();
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Could not dismiss color suggestions.');
  }
});

// ---------------- CSV EXPORTS & JSON BACKUP ----------------

function toCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? '');
          const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
          return `"${safe.replace(/"/g, '""')}"`;
        })
        .join(',')
    )
    .join('\n');
}

adminRouter.get('/export/:type', async (req: AdminRequest, res: Response) => {
  const type = String(req.params.type || '').toLowerCase();
  const dateTag = new Date().toISOString().slice(0, 10);

  try {
    const [settings, products, orders, expenses, logs, promotions] =
      await Promise.all([
        getPublicSettings(),
        listProducts(),
        listOrders(5000),
        listExpenses(2000),
        listActivityLogs(1000),
        listPromotions(),
      ]);

    if (type === 'orders') {
      const rows = [
        [
          'Order No',
          'Date',
          'Customer',
          'Email',
          'Phone',
          'Items',
          'Subtotal',
          'Discount',
          'Promotion',
          'Total',
          'Currency',
          'Payment Method',
          'Verified Paid',
          'Korapay Ref',
          'Status',
          'Refunded',
          'Note',
        ],
        ...orders.map((o) => [
          o.orderNo,
          new Date(o.createdAt).toISOString().slice(0, 10),
          o.customerName,
          o.customerEmail,
          o.customerPhone,
          o.items
            .map((i) => {
              const opts = [
                i.size ? `Size: ${i.size}` : '',
                i.color ? `Color: ${i.color}` : '',
              ].filter(Boolean);
              return `${i.qty} x ${i.name}${opts.length ? ` (${opts.join(', ')})` : ''}`;
            })
            .join('; '),
          ((o.subtotalCents ?? o.totalCents) / 100).toFixed(2),
          ((o.discountCents ?? 0) / 100).toFixed(2),
          o.promotionTitle || '',
          (o.totalCents / 100).toFixed(2),
          o.currency,
          o.paymentMethod,
          o.paymentVerified ? 'Yes' : 'No',
          o.korapayReference || '',
          o.status,
          ((o.refunds || []).reduce((s, r) => s + r.amountCents, 0) / 100).toFixed(2),
          o.note,
        ]),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="orders-${dateTag}.csv"`);
      res.send(toCsv(rows));
      return;
    }

    if (type === 'customers') {
      const map = new Map<
        string,
        { name: string; email: string; phone: string; count: number; spentCents: number; last: number }
      >();
      orders
        .filter((o) => o.status !== 'Cancelled')
        .forEach((o) => {
          const key = o.customerEmail || o.customerPhone || o.customerName;
          const prev = map.get(key) || {
            name: o.customerName,
            email: o.customerEmail,
            phone: o.customerPhone,
            count: 0,
            spentCents: 0,
            last: 0,
          };
          prev.count += 1;
          prev.spentCents += o.totalCents;
          prev.last = Math.max(prev.last, o.createdAt);
          map.set(key, prev);
        });
      const rows = [
        ['Name', 'Email', 'Phone', 'Orders', 'Total Spent', 'Last Order'],
        ...Array.from(map.values()).map((c) => [
          c.name,
          c.email,
          c.phone,
          c.count,
          (c.spentCents / 100).toFixed(2),
          new Date(c.last).toISOString().slice(0, 10),
        ]),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="customers-${dateTag}.csv"`);
      res.send(toCsv(rows));
      return;
    }

    if (type === 'expenses') {
      const rows = [
        ['Date', 'Category', 'Amount', 'Note', 'Recorded By'],
        ...expenses.map((x) => [
          new Date(x.ts).toISOString().slice(0, 10),
          x.cat,
          (x.amountCents / 100).toFixed(2),
          x.note,
          x.createdBy,
        ]),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="expenses-${dateTag}.csv"`);
      res.send(toCsv(rows));
      return;
    }

    if (type === 'products') {
      const rows = [
        ['ID', 'Name', 'Category', 'Sizes', 'Colors', 'Price', 'Cost', 'Stock', 'Sold Out', 'Photos'],
        ...products.map((p) => [
          p.id,
          p.name,
          p.cat,
          Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes.join(' ') : 'None',
          Array.isArray(p.colors) && p.colors.length > 0
            ? p.colors.map((c) => c.name).join(', ')
            : 'None',
          (p.priceCents / 100).toFixed(2),
          p.costCents != null ? (p.costCents / 100).toFixed(2) : '',
          p.stockQty != null ? p.stockQty : '',
          p.outOfStock ? 'Yes' : 'No',
          (p.images || []).length,
        ]),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="products-${dateTag}.csv"`);
      res.send(toCsv(rows));
      return;
    }

    if (type === 'backup') {
      const itemRequests = await listItemRequests(1000);
      const backup = {
        exportedAt: new Date().toISOString(),
        exportedBy: req.adminEmail,
        settings,
        promotions,
        products,
        orders,
        expenses,
        itemRequests,
        activityLogs: logs,
      };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="silv-wears-backup-${dateTag}.json"`);
      res.send(JSON.stringify(backup, null, 2));
      return;
    }

    res.status(400).json({ error: 'Unknown export type.' });
  } catch (err) {
    handleServerError(res, err, 'Could not generate export.');
  }
});

// ---------------- ITEM REQUESTS ----------------

const itemRequestStatusSchema = z.object({
  status: z.enum(['new', 'reviewed', 'resolved']),
});

adminRouter.patch('/item-requests/:id', async (req: AdminRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid request ID.' });
    return;
  }
  const parsed = itemRequestStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }

  try {
    const ref = adminDb.collection('item_requests').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Item request not found.' });
      return;
    }
    const now = Date.now();
    await ref.update({ status: parsed.data.status, updatedAt: now });
    await recordActivity(
      req.adminEmail!,
      'item_request.status',
      `Marked item request ${id} as ${parsed.data.status}`
    );
    res.json({ ok: true, status: parsed.data.status, updatedAt: now });
  } catch (err) {
    handleServerError(res, err, 'Could not update item request.');
  }
});

adminRouter.delete('/item-requests/:id', async (req: AdminRequest, res: Response) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid request ID.' });
    return;
  }

  try {
    const ref = adminDb.collection('item_requests').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: 'Item request not found.' });
      return;
    }
    await ref.delete();
    await recordActivity(
      req.adminEmail!,
      'item_request.deleted',
      `Deleted item request ${id}`
    );
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, 'Could not delete item request.');
  }
});
