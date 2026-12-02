import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  CATEGORIES,
  DEFAULT_AI_TONE,
  EXPENSE_CATEGORIES,
  ORDER_STATUSES,
  slugifyProductName,
  SUPPORTED_CURRENCIES,
} from '../../src/shared/defaults.js';
import {
  formatMoney,
  sanitizeDigits,
  type Order,
  type OrderItem,
  type Product,
  type RefundRecord,
} from '../../src/shared/types.js';
import { adminDb, adminStorage, firebaseStorageBucket } from '../firebaseAdmin.js';
import { synthesizeProductFromImage } from '../gemini.js';
import { testKorapayConnection } from '../korapay.js';
import {
  createRateLimiter,
  handleServerError,
  requireAdmin,
  type AdminRequest,
} from '../middleware.js';
import {
  getDecryptedKorapaySecret,
  getPublicSettings,
  getSecretSummary,
  getSiteUrl,
  listActivityLogs,
  listExpenses,
  listOrders,
  listProducts,
  recordActivity,
  releaseExpiredOrders,
  saveKorapaySecretKey,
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
    const [settings, secretSummary, products, orders, expenses, logs] =
      await Promise.all([
        getPublicSettings(),
        getSecretSummary(webhookUrl),
        listProducts(),
        listOrders(1000),
        listExpenses(500),
        listActivityLogs(200),
      ]);

    res.json({
      adminEmail: req.adminEmail,
      settings,
      secretSummary,
      products,
      orders,
      expenses,
      logs,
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

const productSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(160),
  brand: z.string().trim().max(80).optional().default(''),
  slug: z.string().trim().max(80).optional(),
  status: z.enum(['draft', 'published']).optional().default('published'),
  cat: z.enum(CATEGORIES as [string, ...string[]]),
  priceCents: z.number().int().min(0).max(1_000_000_000),
  costCents: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  markupPercent: z.number().min(0).max(10000).nullable().optional(),
  stockQty: z.number().int().min(0).max(1_000_000).nullable().optional(),
  outOfStock: z.boolean().optional().default(false),
  images: z.array(httpUrlSchema).max(8).optional().default([]),
  description: z.string().trim().max(2000).optional().default(''),
  sizeType: z.enum(['clothing', 'shoes', 'none']).optional(),
  sizes: z.array(z.string().trim().min(1).max(32)).max(20).nullable().optional(),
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
    const existing = await listProducts();
    const minSort = existing.reduce((m, p) => Math.min(m, p.sortOrder ?? 0), 0);
    const cleanSizes =
      Array.isArray(parsed.data.sizes) && parsed.data.sizes.length > 0
        ? Array.from(new Set(parsed.data.sizes))
        : undefined;
    const slug = buildUniqueSlug(parsed.data.slug, parsed.data.name, existing, id);

    const product: Product = {
      id,
      name: parsed.data.name,
      ...(parsed.data.brand ? { brand: parsed.data.brand } : {}),
      slug,
      status: parsed.data.status,
      cat: parsed.data.cat as Product['cat'],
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
      sortOrder: minSort - 1,
      createdAt: now,
      updatedAt: now,
    };

    await adminDb.collection('products').doc(id).set(product);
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
    const { sizes: incomingSizes, slug: incomingSlug, brand: incomingBrand, ...restData } = parsed.data;
    const updated: Product = {
      ...prev,
      ...restData,
      cat: (parsed.data.cat as Product['cat']) || prev.cat,
      id: productId,
      updatedAt: Date.now(),
    };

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
      if (Array.isArray(incomingSizes) && incomingSizes.length > 0) {
        updated.sizes = Array.from(new Set(incomingSizes));
      } else {
        delete updated.sizes;
      }
    }

    await docRef.set(updated);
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
    const settings = await getPublicSettings();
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
      let totalCents = 0;

      for (const item of input.items) {
        const pSnap = snapByPid.get(item.productId);
        if (!pSnap || !pSnap.exists) {
          throw new Error('Selected product no longer exists.');
        }
        const prod = pSnap.data() as Product;
        const priceCents = Math.max(0, Math.round(prod.priceCents));
        const costCents = Math.max(0, Math.round(prod.costCents || 0));
        totalCents += priceCents * item.qty;
        const cleanSize = item.size?.trim() || undefined;
        orderItems.push({
          productId: pSnap.id,
          name: prod.name,
          ...(cleanSize ? { size: cleanSize } : {}),
          qty: item.qty,
          priceCents,
          costCents,
        });
      }

      // Deduct tracked stock once per unique product document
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
        totalCents,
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

// Orders are NEVER deleted — only status transitions (cancelling restocks in a transaction)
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

      // Cancelling an order restocks tracked inventory (if not already released)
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
        // Restoring a cancelled order deducts stock again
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
        expiresAt: newStatus === 'Paid' || newStatus === 'Packed' || newStatus === 'Delivered' ? null : order.expiresAt,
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
    if (err instanceof Error && (err.message === 'Order not found.' || err.message.includes('exceeds'))) {
      res.status(400).json({ error: err.message });
      return;
    }
    handleServerError(res, err, 'Could not record refund.');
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

// ---------------- SETTINGS & KORAPAY KEYS ----------------

const slideSchema = z.object({
  c: z.enum(CATEGORIES as [string, ...string[]]),
  t: z.string().trim().min(1).max(160),
  d: z.string().trim().max(300),
  img: httpUrlSchema.optional().or(z.literal('')),
});

const welcomeModalSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().max(120).optional().default(''),
  message: z.string().trim().max(800).optional().default(''),
  buttonText: z.string().trim().max(60).optional().default('Start shopping'),
  image: httpUrlSchema.optional().or(z.literal('')),
});

const publicSettingsSchema = z.object({
  storeName: z.string().trim().min(1).max(80).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES as [string, ...string[]]).optional(),
  whatsappEnabled: z.boolean().optional(),
  whatsappNumber: z.string().trim().max(32).optional(),
  korapayEnabled: z.boolean().optional(),
  korapayMode: z.enum(['test', 'live']).optional(),
  korapayPublicKey: z.string().trim().max(200).optional(),
  lowStockThreshold: z.number().int().min(0).max(500).optional(),
  defaultMarkupPercent: z.number().min(0).max(10000).optional(),
  aiTone: z.string().trim().max(400).optional(),
  knownBrands: z.array(z.string().trim().min(1).max(60)).max(100).optional(),
  aboutBgImage: httpUrlSchema.optional().or(z.literal('')),
  welcomeModal: welcomeModalSchema.optional(),
  slides: z.array(slideSchema).min(1).max(8).optional(),
  catImages: z.record(z.string(), httpUrlSchema.or(z.literal(''))).optional(),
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
    const cleanCatImages: Record<string, string> = {};
    if (d.catImages) {
      for (const cat of CATEGORIES) {
        const val = d.catImages[cat];
        if (val) cleanCatImages[cat] = val;
      }
    }

    const next = {
      ...current,
      ...d,
      whatsappNumber:
        d.whatsappNumber !== undefined
          ? sanitizeDigits(d.whatsappNumber)
          : current.whatsappNumber,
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
      slides: d.slides
        ? d.slides.map((s) => ({
            c: s.c,
            t: s.t,
            d: s.d,
            ...(s.img ? { img: s.img } : {}),
          }))
        : current.slides,
      catImages: d.catImages !== undefined ? cleanCatImages : current.catImages,
      updatedAt: Date.now(),
    };

    await adminDb.collection('settings').doc('public').set(next);
    await recordActivity(
      req.adminEmail!,
      'settings.updated',
      `Updated store settings (currency: ${next.currency}, Korapay: ${next.korapayEnabled ? next.korapayMode : 'disabled'})`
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

// ---------------- IMAGE UPLOAD (Firebase Storage) ----------------

const uploadSchema = z.object({
  dataUrl: z.string().min(30).max(7_000_000),
  folder: z.enum(['products', 'slides', 'categories', 'branding']).default('products'),
});

adminRouter.post('/upload', async (req: AdminRequest, res: Response) => {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid image payload.' });
    return;
  }

  const match = parsed.data.dataUrl.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    res.status(400).json({ error: 'Only JPEG, PNG, and WebP images are supported.' });
    return;
  }

  const mimeType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 4 * 1024 * 1024) {
    res.status(413).json({ error: 'Image is too large (max 4 MB after resizing).' });
    return;
  }

  // Verify file magic bytes
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (
    (mimeType === 'image/jpeg' && !isJpeg) ||
    (mimeType === 'image/png' && !isPng) ||
    (mimeType === 'image/webp' && !isWebp)
  ) {
    res.status(400).json({ error: 'Image file signature does not match declared type.' });
    return;
  }

  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const filePath = `${parsed.data.folder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const downloadToken = crypto.randomUUID();

  try {
    const bucket = firebaseStorageBucket
      ? adminStorage.bucket(firebaseStorageBucket)
      : adminStorage.bucket();

    const file = bucket.file(filePath);
    await file.save(buffer, {
      resumable: false,
      metadata: {
        contentType: mimeType,
        cacheControl: 'public, max-age=31536000, immutable',
        metadata: {
          firebaseStorageDownloadTokens: downloadToken,
        },
      },
    });

    const encodedPath = encodeURIComponent(filePath);
    const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodedPath}?alt=media&token=${downloadToken}`;
    res.status(201).json({ url });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('does not exist') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
      res.status(500).json({
        error:
          'Firebase Storage upload requires Storage to be enabled in Firebase Console and roles/storage.objectAdmin on the preview service account.',
      });
      return;
    }
    handleServerError(res, err, 'Could not upload photo to Firebase Storage.');
  }
});

// ---------------- AI PRODUCT SYNTHESIS (Gemini) ----------------

const synthesizeRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 25,
  keyPrefix: 'ai-synthesize',
});

const synthesizeSchema = z.object({
  image: z.string().max(6_500_000).optional(),
  imageUrl: z.string().trim().max(1500).optional(),
  mime: z
    .enum(['image/jpeg', 'image/png', 'image/webp'])
    .optional()
    .default('image/jpeg'),
  brands: z.array(z.string().trim().max(80)).max(100).optional(),
  categories: z.array(z.string().trim().max(60)).max(30).optional(),
  tone: z.string().trim().max(400).optional(),
  currency: z.string().trim().max(12).optional(),
});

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
    let imageBase64 = '';
    let mimeType: 'image/jpeg' | 'image/png' | 'image/webp' = input.mime;

    try {
      if (input.image && input.image.trim().length > 20) {
        const raw = input.image.trim();
        const dataUrlMatch = raw.match(
          /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/
        );
        if (dataUrlMatch) {
          mimeType = dataUrlMatch[1] as 'image/jpeg' | 'image/png' | 'image/webp';
          imageBase64 = dataUrlMatch[2].replace(/\s+/g, '');
        } else {
          imageBase64 = raw.replace(/\s+/g, '');
        }
      } else if (input.imageUrl) {
        const url = input.imageUrl;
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
            res.status(400).json({ error: 'Could not locate product image on server.' });
            return;
          }
          const buf = fs.readFileSync(found);
          imageBase64 = buf.toString('base64');
          mimeType = fileName.endsWith('.png')
            ? 'image/png'
            : fileName.endsWith('.webp')
              ? 'image/webp'
              : 'image/jpeg';
        } else if (
          url.startsWith('https://firebasestorage.googleapis.com/') ||
          url.startsWith('https://storage.googleapis.com/')
        ) {
          const imgRes = await fetch(url);
          if (!imgRes.ok) {
            res.status(400).json({ error: 'Could not load stored product photo for analysis.' });
            return;
          }
          const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
          if (ct.includes('png')) mimeType = 'image/png';
          else if (ct.includes('webp')) mimeType = 'image/webp';
          else mimeType = 'image/jpeg';
          const buf = Buffer.from(await imgRes.arrayBuffer());
          if (buf.length > 5 * 1024 * 1024) {
            res.status(413).json({ error: 'Image is too large for AI analysis.' });
            return;
          }
          imageBase64 = buf.toString('base64');
        } else {
          res.status(400).json({
            error: 'Upload a product image first, then tap AI Synthesize.',
          });
          return;
        }
      } else {
        res.status(400).json({
          error: 'Upload a product image first, then tap AI Synthesize.',
        });
        return;
      }

      const settings = await getPublicSettings();
      const result = await synthesizeProductFromImage({
        imageBase64,
        mimeType,
        brands: input.brands ?? settings.knownBrands ?? [],
        categories:
          input.categories && input.categories.length > 0
            ? input.categories
            : CATEGORIES,
        tone: input.tone || settings.aiTone || DEFAULT_AI_TONE,
        currency: input.currency || settings.currency || 'NGN',
      });

      await recordActivity(
        req.adminEmail!,
        'product.ai_synthesized',
        `AI synthesized listing details for "${result.name || 'product'}" (${result.category})`
      );

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('GEMINI_API_KEY')) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: 'Gemini quota limit reached. Please try again in a moment.',
        });
        return;
      }
      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        res.status(502).json({
          error: 'Gemini API key was rejected. Check GEMINI_API_KEY in your server environment.',
        });
        return;
      }
      res.status(502).json({
        error: msg || 'Could not analyze the product image. Try again.',
      });
    }
  }
);

// ---------------- CSV EXPORTS & JSON BACKUP ----------------

function toCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell ?? '');
          // Guard spreadsheet formula injection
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
    const [settings, products, orders, expenses, logs] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listOrders(5000),
      listExpenses(2000),
      listActivityLogs(1000),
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
            .map((i) => `${i.qty} x ${i.name}${i.size ? ` (Size: ${i.size})` : ''}`)
            .join('; '),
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
        ['ID', 'Name', 'Category', 'Sizes', 'Price', 'Cost', 'Stock', 'Sold Out', 'Photos'],
        ...products.map((p) => [
          p.id,
          p.name,
          p.cat,
          Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes.join(' ') : 'Default',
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
      const backup = {
        exportedAt: new Date().toISOString(),
        exportedBy: req.adminEmail,
        settings,
        products,
        orders,
        expenses,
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
