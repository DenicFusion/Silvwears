import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  buildSeedProducts,
  DEFAULT_SETTINGS,
  getProductSizes,
} from '../../src/shared/defaults.js';
import { PUBLIC_ORIGIN, SUPPORT_EMAIL } from '../../src/shared/domains.js';
import { calculateOrderPricing } from '../../src/shared/promotions.js';
import {
  formatMoney,
  getImageUrl,
  sanitizeDigits,
  type ItemRequest,
  type Order,
  type OrderItem,
  type Product,
} from '../../src/shared/types.js';
import { verifyKorapayWebhookSignature } from '../crypto.js';
import {
  adminAuth,
  adminDb,
  isFirestoreIamError,
  isVercelMissingCredentialsError,
} from '../firebaseAdmin.js';
import { initializeKorapayCharge, verifyKorapayCharge } from '../korapay.js';
import { sendSubscriberWelcomeEmail } from '../mail/mailService.js';
import { verifyOrderReviewTokenAsync } from '../mail/resendClient.js';
import { getResolvedSecret } from '../secretsVault.js';
import {
  createRateLimiter,
  getAdminAllowlist,
  handleServerError,
} from '../middleware.js';
import type { MailSubscriber } from '../../src/shared/mailTypes.js';
import {
  getDecryptedKorapaySecret,
  getPublicSettings,
  getReservationExpiry,
  getSiteUrl,
  listActivePromotions,
  listProducts,
  markOrderVerifiedPaid,
  recordActivity,
  releaseExpiredOrders,
  syncCatalogCategoriesAndSizes,
} from '../storeService.js';

export const publicRouter = Router();

const orderRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  keyPrefix: 'orders',
});

const verifyRateLimit = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 30,
  keyPrefix: 'verify',
});

const itemRequestRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 25,
  keyPrefix: 'item-requests',
});

const requestImageSchema = z
  .string()
  .trim()
  .min(10)
  .max(280_000, 'Image is too large')
  .refine(
    (u) =>
      u.startsWith('https://') ||
      u.startsWith('http://') ||
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u),
    'Invalid image format'
  );

const createItemRequestSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^req-[a-f0-9]{8}$/, 'Invalid request ID format')
    .optional(),
  message: z.string().trim().max(1000).optional().default(''),
  searchQuery: z.string().trim().max(160).optional().default(''),
  images: z.array(requestImageSchema).max(4, 'Maximum 4 images allowed').optional().default([]),
});

const deliveryAddressSchema = z.object({
  state: z.string().trim().min(2, 'Please select your delivery state').max(60),
  lga: z.string().trim().min(2, 'Please select or enter your LGA').max(80),
  city: z.string().trim().min(2, 'Please enter your town or city').max(80),
  street: z.string().trim().min(4, 'Please enter your street address').max(200),
  landmark: z.string().trim().max(160).optional().default(''),
});

const createOrderSchema = z.object({
  channel: z.enum(['korapay', 'whatsapp']),
  customerName: z.string().trim().min(2, 'Please enter your name').max(120),
  customerEmail: z.string().trim().email('Please enter a valid email address').max(160),
  customerPhone: z
    .string()
    .trim()
    .min(7, 'Please enter a valid phone number')
    .max(32),
  deliveryAddress: deliveryAddressSchema.optional(),
  note: z.string().trim().max(500).optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1).max(64),
        size: z.string().trim().max(32).optional(),
        color: z.string().trim().max(40).optional(),
        qty: z.number().int().min(1).max(50),
      })
    )
    .min(1, 'Your cart is empty')
    .max(50),
});

function formatDeliveryAddressLine(order: Order): string {
  const addr = order.deliveryAddress;
  if (!addr) return '';
  const base = `${addr.street}, ${addr.city}, ${addr.lga} LGA, ${addr.state} State`;
  return addr.landmark ? `${base} (Landmark: ${addr.landmark})` : base;
}

function buildWhatsAppReceipt(storeName: string, order: Order): string {
  const lines = order.items.map((item) => {
    const opts = [
      item.size ? `Size: ${item.size}` : '',
      item.color ? `Color: ${item.color}` : '',
    ].filter(Boolean);
    const optSuffix = opts.length > 0 ? ` (${opts.join(', ')})` : '';
    return `${item.qty} x ${item.name}${optSuffix} (${formatMoney(item.priceCents * item.qty, order.currency)})`;
  });
  const parts = [
    `Hi ${storeName}, I just placed order ${order.orderNo}:`,
    ...lines,
  ];
  if (order.discountCents && order.discountCents > 0) {
    parts.push(
      `Subtotal: ${formatMoney(order.subtotalCents ?? order.totalCents + order.discountCents, order.currency)}`
    );
    parts.push(
      `Discount${order.promotionTitle ? ` (${order.promotionTitle})` : ''}: -${formatMoney(order.discountCents, order.currency)}`
    );
  }
  parts.push(
    `Total: ${formatMoney(order.totalCents, order.currency)}`,
    `Name: ${order.customerName}`,
    `Phone: ${order.customerPhone}`,
    `Email: ${order.customerEmail}`
  );
  const addrLine = formatDeliveryAddressLine(order);
  if (addrLine) {
    parts.push(`Delivery: ${addrLine}`);
  } else if (order.note) {
    parts.push(`Note: ${order.note}`);
  }
  return parts.join('\n');
}

function getRequestOrigin(req: Request): string {
  const proto =
    (req.headers['x-forwarded-proto'] as string)?.split(',')[0] || req.protocol;
  const host =
    (req.headers['x-forwarded-host'] as string)?.split(',')[0] || req.get('host');
  return host ? `${proto}://${host}` : 'http://localhost:3000';
}

// GET /api/storefront — public catalog, settings & active promotions (zero secrets!)
publicRouter.get('/storefront', async (_req: Request, res: Response) => {
  try {
    await releaseExpiredOrders().catch(() => {});
    const [rawSettings, rawProducts, promotions] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listActivePromotions(),
    ]);

    const { settings, products } = await syncCatalogCategoriesAndSizes(
      rawProducts,
      rawSettings
    );

    const publicProducts = products
      .filter((p) => p.status !== 'draft')
      .map((p) => ({
        id: p.id,
        name: p.name,
        ...(p.shortName ? { shortName: p.shortName } : {}),
        ...(p.brand ? { brand: p.brand } : {}),
        ...(p.slug ? { slug: p.slug } : {}),
        cat: p.cat,
        priceCents: p.priceCents,
        stockQty: p.stockQty,
        outOfStock:
          p.outOfStock || (typeof p.stockQty === 'number' && p.stockQty <= 0),
        images: (p.images || []).map(getImageUrl).filter(Boolean),
        description: p.description || '',
        ...(p.sizeType ? { sizeType: p.sizeType } : {}),
        ...(Array.isArray(p.sizes) ? { sizes: p.sizes } : {}),
        ...(Array.isArray(p.colors) && p.colors.length > 0
          ? { colors: p.colors }
          : {}),
        sortOrder: p.sortOrder,
      }));

    res.json({ settings, products: publicProducts, promotions, dbStatus: 'connected' });
  } catch (err) {
    if (isVercelMissingCredentialsError(err)) {
      const seedProducts = buildSeedProducts().map((p) => ({
        id: p.id,
        name: p.name,
        cat: p.cat,
        priceCents: p.priceCents,
        stockQty: p.stockQty,
        outOfStock: p.outOfStock,
        images: (p.images || []).map(getImageUrl).filter(Boolean),
        description: p.description || '',
        ...(p.sizeType ? { sizeType: p.sizeType } : {}),
        ...(Array.isArray(p.sizes) ? { sizes: p.sizes } : {}),
        sortOrder: p.sortOrder,
      }));
      res.json({
        settings: DEFAULT_SETTINGS,
        products: seedProducts,
        promotions: [],
        dbStatus: 'iam_pending',
        dbNotice:
          'Preview catalog shown because FIREBASE_SERVICE_ACCOUNT is not set in Vercel yet. Add your Firebase service account JSON in Vercel Project Settings → Environment Variables and redeploy to connect live inventory, checkout, and admin updates.',
      });
      return;
    }
    if (isFirestoreIamError(err)) {
      const seedProducts = buildSeedProducts().map((p) => ({
        id: p.id,
        name: p.name,
        cat: p.cat,
        priceCents: p.priceCents,
        stockQty: p.stockQty,
        outOfStock: p.outOfStock,
        images: (p.images || []).map(getImageUrl).filter(Boolean),
        description: p.description || '',
        ...(p.sizeType ? { sizeType: p.sizeType } : {}),
        ...(Array.isArray(p.sizes) ? { sizes: p.sizes } : {}),
        sortOrder: p.sortOrder,
      }));
      res.json({
        settings: DEFAULT_SETTINGS,
        products: seedProducts,
        promotions: [],
        dbStatus: 'iam_pending',
        dbNotice:
          'Preview catalog shown while Firestore IAM is pending. Grant roles/datastore.user to ais-sandbox@ais-europe-west1-267b82424c7c4.iam.gserviceaccount.com in Google Cloud IAM for desl-store to connect live inventory, checkout, and admin updates.',
      });
      return;
    }
    handleServerError(res, err, 'Could not load storefront catalog.');
  }
});

// POST /api/orders — server-priced transactional order creation + promotion discounts + stock reservation
publicRouter.post('/orders', orderRateLimit, async (req: Request, res: Response) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid checkout information.',
    });
    return;
  }

  const input = parsed.data;
  const cleanPhone = sanitizeDigits(input.customerPhone);
  if (cleanPhone.length < 7) {
    res.status(400).json({ error: 'Please enter a valid phone number with country code.' });
    return;
  }

  try {
    const now = Date.now();
    const [settings, activePromos] = await Promise.all([
      getPublicSettings(),
      listActivePromotions(now),
    ]);

    if (input.channel === 'korapay' && !settings.korapayEnabled) {
      res.status(400).json({ error: 'Online card/bank payment is currently disabled.' });
      return;
    }
    if (input.channel === 'whatsapp' && !settings.whatsappEnabled) {
      res.status(400).json({ error: 'WhatsApp ordering is currently disabled.' });
      return;
    }

    let korapaySecret: string | null = null;
    if (input.channel === 'korapay') {
      korapaySecret = await getDecryptedKorapaySecret();
      if (!korapaySecret) {
        res.status(400).json({
          error:
            'Korapay checkout is not configured yet. Store admin must add a Korapay secret key in Admin → Settings → Payments.',
        });
        return;
      }
    }

    const lineMap = new Map<
      string,
      { productId: string; size?: string; color?: string; qty: number }
    >();
    for (const item of input.items) {
      const cleanSize = item.size?.trim() || undefined;
      const cleanColor = item.color?.trim() || undefined;
      const key = `${item.productId}::${cleanSize || ''}::${cleanColor || ''}`;
      const existing = lineMap.get(key);
      if (existing) {
        existing.qty += item.qty;
      } else {
        lineMap.set(key, {
          productId: item.productId,
          ...(cleanSize ? { size: cleanSize } : {}),
          ...(cleanColor ? { color: cleanColor } : {}),
          qty: item.qty,
        });
      }
    }
    const mergedItems = Array.from(lineMap.values());

    const qtyByProductId = new Map<string, number>();
    for (const item of mergedItems) {
      qtyByProductId.set(
        item.productId,
        (qtyByProductId.get(item.productId) || 0) + item.qty
      );
    }
    const uniqueProductIds = Array.from(qtyByProductId.keys());

    const orderDocRef = adminDb.collection('orders').doc();

    const createdOrder = await adminDb.runTransaction(async (tx) => {
      const counterRef = adminDb.collection('counters').doc('orders');
      const counterSnap = await tx.get(counterRef);
      const nextNum = ((counterSnap.data()?.value as number | undefined) || 0) + 1;
      const orderNo = `SW-${String(nextNum).padStart(4, '0')}`;
      const reference = `${orderNo}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      const productRefs = uniqueProductIds.map((pid) =>
        adminDb.collection('products').doc(pid)
      );
      const productSnaps = await Promise.all(productRefs.map((r) => tx.get(r)));
      const productSnapById = new Map<string, FirebaseFirestore.DocumentSnapshot>();
      uniqueProductIds.forEach((pid, idx) => {
        productSnapById.set(pid, productSnaps[idx]);
      });

      for (const pid of uniqueProductIds) {
        const pSnap = productSnapById.get(pid);
        if (!pSnap || !pSnap.exists) {
          throw new Error('One of the items in your cart is no longer available.');
        }
        const prod = pSnap.data() as Product;
        const neededQty = qtyByProductId.get(pid) || 0;
        if (prod.outOfStock) {
          throw new Error(`"${prod.name}" is currently sold out.`);
        }
        if (typeof prod.stockQty === 'number' && prod.stockQty < neededQty) {
          throw new Error(
            prod.stockQty <= 0
              ? `"${prod.name}" is currently out of stock.`
              : `Only ${prod.stockQty} left of "${prod.name}".`
          );
        }
      }

      const orderItems: OrderItem[] = [];
      const pricingLines: Array<{ product: Product; qty: number }> = [];

      for (const reqItem of mergedItems) {
        const pSnap = productSnapById.get(reqItem.productId)!;
        const prod = { ...(pSnap.data() as Product), id: pSnap.id };
        const allowedSizes = getProductSizes(prod);
        if (allowedSizes.length > 0 && !reqItem.size) {
          throw new Error(`Please choose a size for "${prod.name}".`);
        }

        const availableColors = Array.isArray(prod.colors) ? prod.colors : [];
        let resolvedColor = reqItem.color;
        if (availableColors.length > 0 && !resolvedColor) {
          if (availableColors.length === 1) {
            resolvedColor = availableColors[0].name;
          } else {
            throw new Error(`Please choose a color for "${prod.name}".`);
          }
        }

        const priceCents = Math.max(0, Math.round(prod.priceCents));
        const costCents = Math.max(0, Math.round(prod.costCents || 0));

        orderItems.push({
          productId: pSnap.id,
          name: prod.name,
          ...(reqItem.size ? { size: reqItem.size } : {}),
          ...(resolvedColor ? { color: resolvedColor } : {}),
          qty: reqItem.qty,
          priceCents,
          costCents,
        });
        pricingLines.push({ product: prod, qty: reqItem.qty });
      }

      const pricing = calculateOrderPricing(pricingLines, activePromos, now);
      if (pricing.finalTotalCents <= 0) {
        throw new Error('Order total must be greater than zero.');
      }

      for (const pid of uniqueProductIds) {
        const pSnap = productSnapById.get(pid)!;
        const prod = pSnap.data() as Product;
        if (typeof prod.stockQty === 'number') {
          const remaining = prod.stockQty - (qtyByProductId.get(pid) || 0);
          tx.update(pSnap.ref, {
            stockQty: remaining,
            outOfStock: remaining <= 0 ? true : prod.outOfStock,
            updatedAt: now,
          });
        }
      }

      tx.set(counterRef, { value: nextNum, updatedAt: now }, { merge: true });

      const formattedAddr = input.deliveryAddress
        ? `${input.deliveryAddress.street}, ${input.deliveryAddress.city}, ${input.deliveryAddress.lga} LGA, ${input.deliveryAddress.state}${input.deliveryAddress.landmark ? ` (Landmark: ${input.deliveryAddress.landmark})` : ''}`
        : '';
      const combinedNote = [formattedAddr, input.note]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 500);

      const orderData: Omit<Order, 'id'> = {
        orderNo,
        reference,
        status: 'New',
        paymentMethod:
          input.channel === 'korapay' ? 'Korapay (Pending)' : 'Pending (WhatsApp)',
        paymentVerified: false,
        korapayReference: input.channel === 'korapay' ? reference : '',
        customerName: input.customerName,
        customerEmail: input.customerEmail.toLowerCase(),
        customerPhone: cleanPhone,
        ...(input.deliveryAddress
          ? { deliveryAddress: input.deliveryAddress }
          : {}),
        currency: settings.currency,
        subtotalCents: pricing.subtotalCents,
        discountCents: pricing.discountCents,
        promotionId: pricing.primaryPromotion?.id || null,
        promotionTitle:
          pricing.appliedPromotions.map((p) => p.title).join(' + ') || null,
        totalCents: pricing.finalTotalCents,
        items: orderItems,
        note: combinedNote,
        refunds: [],
        stockReserved: true,
        stockReleased: false,
        expiresAt: input.channel === 'korapay' ? getReservationExpiry() : null,
        createdAt: now,
        updatedAt: now,
      };

      tx.set(orderDocRef, orderData);
      return { id: orderDocRef.id, ...orderData } as Order;
    });

    await recordActivity(
      createdOrder.customerName,
      'order.created',
      `Order ${createdOrder.orderNo} placed via ${input.channel === 'korapay' ? 'Korapay' : 'WhatsApp'} (${formatMoney(createdOrder.totalCents, createdOrder.currency)}${createdOrder.discountCents ? `, saved ${formatMoney(createdOrder.discountCents, createdOrder.currency)}` : ''})`
    );

    if (input.channel === 'whatsapp') {
      const waTarget = sanitizeDigits(settings.whatsappNumber);
      const receipt = buildWhatsAppReceipt(settings.storeName, createdOrder);
      const whatsappUrl = `https://wa.me/${waTarget}?text=${encodeURIComponent(receipt)}`;
      res.status(201).json({
        order: {
          orderNo: createdOrder.orderNo,
          reference: createdOrder.reference,
          subtotalCents: createdOrder.subtotalCents,
          discountCents: createdOrder.discountCents,
          promotionTitle: createdOrder.promotionTitle,
          totalCents: createdOrder.totalCents,
          currency: createdOrder.currency,
          status: createdOrder.status,
          paymentMethod: createdOrder.paymentMethod,
        },
        whatsappUrl,
      });
      return;
    }

    const siteUrl = getSiteUrl(getRequestOrigin(req));
    try {
      const charge = await initializeKorapayCharge({
        secretKey: korapaySecret!,
        amountMajor: createdOrder.totalCents / 100,
        currency: createdOrder.currency,
        reference: createdOrder.reference,
        narration: `${settings.storeName} Order ${createdOrder.orderNo}`,
        redirectUrl: `${siteUrl}/checkout/success?reference=${encodeURIComponent(createdOrder.reference)}`,
        notificationUrl: `${siteUrl}/api/webhooks/korapay`,
        customerName: createdOrder.customerName,
        customerEmail: createdOrder.customerEmail,
      });

      res.status(201).json({
        order: {
          orderNo: createdOrder.orderNo,
          reference: charge.reference,
          subtotalCents: createdOrder.subtotalCents,
          discountCents: createdOrder.discountCents,
          promotionTitle: createdOrder.promotionTitle,
          totalCents: createdOrder.totalCents,
          currency: createdOrder.currency,
          status: createdOrder.status,
        },
        checkoutUrl: charge.checkoutUrl,
      });
    } catch (koraErr) {
      await adminDb.runTransaction(async (tx) => {
        const oSnap = await tx.get(orderDocRef);
        if (!oSnap.exists) return;
        const fresh = oSnap.data() as Order;
        if (fresh.stockReleased) return;

        const restoreMap = new Map<string, number>();
        for (const item of fresh.items) {
          restoreMap.set(item.productId, (restoreMap.get(item.productId) || 0) + item.qty);
        }
        const restoreIds = Array.from(restoreMap.keys());
        const pRefs = restoreIds.map((pid) => adminDb.collection('products').doc(pid));
        const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
        pSnaps.forEach((ps, idx) => {
          if (!ps.exists) return;
          const pData = ps.data() as Product;
          if (typeof pData.stockQty === 'number') {
            const restored = pData.stockQty + (restoreMap.get(restoreIds[idx]) || 0);
            tx.update(ps.ref, {
              stockQty: restored,
              outOfStock: restored <= 0,
              updatedAt: Date.now(),
            });
          }
        });
        tx.update(orderDocRef, {
          status: 'Cancelled',
          stockReleased: true,
          note: `${fresh.note ? `${fresh.note} · ` : ''}Korapay initialization failed`,
          updatedAt: Date.now(),
        });
      });

      await recordActivity(
        'system',
        'korapay.init_failed',
        `${createdOrder.orderNo} cancelled and stock restored after Korapay init error`
      );

      res.status(500).json({
        error:
          koraErr instanceof Error
            ? koraErr.message
            : 'Could not initialize payment with Korapay. Please try again.',
      });
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Please choose a size') ||
        err.message.includes('Please choose a color'))
    ) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (
      err instanceof Error &&
      (err.message.includes('sold out') ||
        err.message.includes('out of stock') ||
        err.message.includes('Only ') ||
        err.message.includes('no longer available'))
    ) {
      res.status(409).json({ error: err.message });
      return;
    }
    handleServerError(res, err, 'Could not place your order. Please try again.');
  }
});

async function findOrderDocByReference(
  reference: string
): Promise<FirebaseFirestore.QueryDocumentSnapshot | null> {
  const byRef = await adminDb
    .collection('orders')
    .where('reference', '==', reference)
    .limit(1)
    .get();
  if (!byRef.empty) return byRef.docs[0];

  const byKoraRef = await adminDb
    .collection('orders')
    .where('korapayReference', '==', reference)
    .limit(1)
    .get();
  return byKoraRef.empty ? null : byKoraRef.docs[0];
}

async function cancelOrderFromFailedPayment(
  orderRef: FirebaseFirestore.DocumentReference,
  reason: string
): Promise<Order | null> {
  const cancelledOrder = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) return null;
    const order = { ...(snap.data() as Order), id: snap.id };

    if (
      order.paymentVerified ||
      order.status === 'Paid' ||
      order.status === 'Packed' ||
      order.status === 'Delivered'
    ) {
      return null;
    }
    if (order.status === 'Cancelled' && order.stockReleased) {
      return null;
    }

    if (order.stockReserved && !order.stockReleased) {
      const restoreMap = new Map<string, number>();
      for (const item of order.items) {
        restoreMap.set(
          item.productId,
          (restoreMap.get(item.productId) || 0) + item.qty
        );
      }
      const restoreIds = Array.from(restoreMap.keys());
      const pRefs = restoreIds.map((pid) => adminDb.collection('products').doc(pid));
      const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
      pSnaps.forEach((ps, idx) => {
        if (!ps.exists) return;
        const pData = ps.data() as Product;
        if (typeof pData.stockQty === 'number') {
          const restored = pData.stockQty + (restoreMap.get(restoreIds[idx]) || 0);
          tx.update(ps.ref, {
            stockQty: restored,
            outOfStock: restored <= 0,
            updatedAt: Date.now(),
          });
        }
      });
    }

    tx.update(orderRef, {
      status: 'Cancelled',
      stockReleased: true,
      note: order.note ? `${order.note} · ${reason}` : reason,
      updatedAt: Date.now(),
    });

    return order;
  });

  if (cancelledOrder) {
    await recordActivity(
      'korapay',
      'payment.failed',
      `${cancelledOrder.orderNo} marked Cancelled (${reason}) — reserved stock restored`
    );
  }

  return cancelledOrder;
}

publicRouter.post('/webhooks/korapay', async (req: Request, res: Response) => {
  try {
    const signature = (req.headers['x-korapay-signature'] ||
      req.headers['x-kora-signature']) as string | undefined;

    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    let payload: { event?: string; data?: Record<string, unknown> };

    try {
      const rawText = rawBody
        ? rawBody.toString('utf8')
        : JSON.stringify(req.body || {});
      payload = JSON.parse(rawText);
    } catch {
      res.status(400).json({ error: 'Invalid webhook JSON.' });
      return;
    }

    if (!payload?.event || !payload?.data || typeof payload.data !== 'object') {
      res.status(400).json({ error: 'Malformed webhook payload.' });
      return;
    }

    const secretKey = await getDecryptedKorapaySecret();
    if (!secretKey) {
      res.status(500).json({ error: 'Gateway secret key is not configured.' });
      return;
    }

    const isValidSig = verifyKorapayWebhookSignature(
      payload.data,
      signature,
      secretKey
    );
    if (!isValidSig) {
      await recordActivity(
        'security',
        'webhook.rejected',
        `Rejected Korapay webhook with invalid signature (event: ${String(payload.event).slice(0, 40)})`
      );
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const eventType = String(payload.event);
    const reference = String(
      payload.data.reference || payload.data.payment_reference || ''
    ).trim();

    if (!reference) {
      res.status(200).json({ received: true });
      return;
    }

    const eventDocId = `${eventType}_${reference}`
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .slice(0, 120);
    const eventRef = adminDb.collection('webhook_events').doc(eventDocId);
    const alreadyProcessed = await eventRef.get();
    if (alreadyProcessed.exists) {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }

    const orderDoc = await findOrderDocByReference(reference);

    if (!orderDoc) {
      res.status(200).json({ received: true, ignored: 'order_not_found' });
      return;
    }

    if (eventType === 'charge.success') {
      const verified = await verifyKorapayCharge(secretKey, reference);
      if (!verified.ok || verified.status !== 'success') {
        await recordActivity(
          'security',
          'webhook.verify_mismatch',
          `Korapay charge.success webhook failed API re-verification for ${reference} (status: ${verified.status})`
        );
        res.status(200).json({ received: true, verified: false });
        return;
      }

      const outcome = await markOrderVerifiedPaid(orderDoc.ref, verified, 'webhook');
      if (!outcome.ok) {
        await recordActivity(
          'security',
          'webhook.amount_mismatch',
          `Korapay webhook mismatch for ${reference}: ${outcome.mismatchReason}`
        );
        res.status(200).json({ received: true, verified: false });
        return;
      }

      await eventRef.set({
        reference,
        event: eventType,
        processedAt: Date.now(),
      });
      res.status(200).json({ received: true, status: 'paid' });
      return;
    }

    if (eventType === 'charge.failed') {
      await cancelOrderFromFailedPayment(orderDoc.ref, 'Korapay payment failed');
      await eventRef.set({
        reference,
        event: eventType,
        processedAt: Date.now(),
      });
      res.status(200).json({ received: true, status: 'cancelled' });
      return;
    }

    res.status(200).json({ received: true });
  } catch (err) {
    handleServerError(res, err, 'Webhook processing error.');
  }
});

publicRouter.get('/checkout/verify', verifyRateLimit, async (req: Request, res: Response) => {
  const reference = String(req.query.reference || '').trim();
  if (!reference || reference.length > 120) {
    res.status(400).json({ error: 'Missing or invalid payment reference.' });
    return;
  }

  try {
    const orderDoc = await findOrderDocByReference(reference);

    if (!orderDoc) {
      res.status(404).json({ error: 'Order not found for this reference.' });
      return;
    }

    let order = { ...(orderDoc.data() as Order), id: orderDoc.id };

    const isKorapayOrder = Boolean(
      order.korapayReference || order.paymentMethod?.startsWith('Korapay')
    );
    const hasRefunds = Array.isArray(order.refunds) && order.refunds.length > 0;

    if (
      !order.paymentVerified &&
      !hasRefunds &&
      (order.status !== 'Cancelled' || isKorapayOrder)
    ) {
      const secretKey = await getDecryptedKorapaySecret();
      if (secretKey) {
        const refToVerify = order.korapayReference || order.reference || reference;
        const verified = await verifyKorapayCharge(secretKey, refToVerify);
        if (verified.ok && verified.status === 'success') {
          const outcome = await markOrderVerifiedPaid(
            orderDoc.ref,
            verified,
            'redirect_verify'
          );
          if (outcome.ok && outcome.order) {
            order = outcome.order;
          } else if (!outcome.ok && outcome.mismatchReason) {
            await recordActivity(
              'security',
              'redirect.amount_mismatch',
              `Korapay redirect verification mismatch for ${reference}: ${outcome.mismatchReason}`
            );
          }
        } else if (
          verified.ok &&
          (verified.status === 'failed' || verified.status === 'expired') &&
          order.status !== 'Cancelled'
        ) {
          await cancelOrderFromFailedPayment(
            orderDoc.ref,
            `Korapay payment ${verified.status}`
          );
          const refreshed = await orderDoc.ref.get();
          if (refreshed.exists) {
            order = { ...(refreshed.data() as Order), id: refreshed.id };
          }
        }
      }
    }

    const settings = await getPublicSettings();
    const waTarget = sanitizeDigits(settings.whatsappNumber);
    const waText = `Hi ${settings.storeName}, confirming my paid order ${order.orderNo} (${formatMoney(order.totalCents, order.currency)}).`;

    res.json({
      verified: order.paymentVerified,
      status: order.status,
      order: {
        orderNo: order.orderNo,
        reference: order.reference,
        status: order.status,
        paymentVerified: order.paymentVerified,
        paymentMethod: order.paymentMethod,
        currency: order.currency,
        subtotalCents: order.subtotalCents,
        discountCents: order.discountCents,
        promotionTitle: order.promotionTitle,
        totalCents: order.totalCents,
        customerName: order.customerName,
        ...(order.deliveryAddress
          ? { deliveryAddress: order.deliveryAddress }
          : {}),
        ...(order.note ? { note: order.note } : {}),
        items: order.items.map((i) => ({
          name: i.name,
          ...(i.size ? { size: i.size } : {}),
          ...(i.color ? { color: i.color } : {}),
          qty: i.qty,
          priceCents: i.priceCents,
        })),
        createdAt: order.createdAt,
      },
      whatsappUrl: waTarget
        ? `https://wa.me/${waTarget}?text=${encodeURIComponent(waText)}`
        : null,
    });
  } catch (err) {
    handleServerError(res, err, 'Could not verify payment status.');
  }
});

publicRouter.post('/cron/cleanup', async (req: Request, res: Response) => {
  const cronSecret = await getResolvedSecret('cronSecret', ['CRON_SECRET']);
  if (cronSecret) {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${cronSecret}`) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
  }
  try {
    const released = await releaseExpiredOrders();
    res.json({ ok: true, released });
  } catch (err) {
    handleServerError(res, err, 'Cleanup failed.');
  }
});

const adminClaimRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyPrefix: 'admin-claim',
});

const adminClaimSchema = z.object({
  email: z.string().trim().email('Enter a valid admin email address.').max(160),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters.')
    .max(128, 'Password is too long.'),
});

publicRouter.get('/admin-setup/status', async (_req: Request, res: Response) => {
  try {
    const bootstrapSnap = await adminDb
      .collection('settings')
      .doc('admin_bootstrap')
      .get();

    if (bootstrapSnap.exists && bootstrapSnap.data()?.claimed) {
      res.json({ canClaim: false, claimed: true });
      return;
    }

    const allowlist = getAdminAllowlist();
    const primaryEmail =
      allowlist.find((e) => e === 'admin@silvwears.com') || allowlist[0] || '';

    if (!primaryEmail) {
      res.json({ canClaim: false, claimed: false });
      return;
    }

    try {
      await adminAuth.getUserByEmail(primaryEmail);
      await adminDb.collection('settings').doc('admin_bootstrap').set({
        claimed: true,
        email: primaryEmail,
        claimedAt: Date.now(),
      });
      res.json({ canClaim: false, claimed: true });
    } catch (authErr) {
      const code = (authErr as { code?: string })?.code || '';
      if (code === 'auth/user-not-found') {
        res.json({
          canClaim: true,
          claimed: false,
          defaultEmail: primaryEmail,
        });
        return;
      }
      res.json({ canClaim: false, claimed: false });
    }
  } catch {
    res.json({ canClaim: false, claimed: false });
  }
});

publicRouter.post(
  '/admin-setup/claim',
  adminClaimRateLimit,
  async (req: Request, res: Response) => {
    const parsed = adminClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid admin credentials.',
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const allowlist = getAdminAllowlist();
    if (!allowlist.includes(email)) {
      res.status(401).json({
        error: 'Only allowlisted administrator emails can be created here.',
      });
      return;
    }

    try {
      const bootstrapRef = adminDb.collection('settings').doc('admin_bootstrap');
      const bootstrapSnap = await bootstrapRef.get();
      if (bootstrapSnap.exists && bootstrapSnap.data()?.claimed) {
        res.status(409).json({
          error: 'Admin setup is already complete. Sign in with your password.',
        });
        return;
      }

      try {
        await adminAuth.getUserByEmail(email);
        await bootstrapRef.set({
          claimed: true,
          email,
          claimedAt: Date.now(),
        });
        res.status(409).json({
          error:
            'This admin account already exists in Firebase Authentication. Sign in with your password.',
        });
        return;
      } catch (lookupErr) {
        const code = (lookupErr as { code?: string })?.code || '';
        if (code !== 'auth/user-not-found') {
          throw lookupErr;
        }
      }

      await adminAuth.createUser({
        email,
        password: parsed.data.password,
        emailVerified: true,
        displayName: 'Silv Wears Admin',
      });

      await bootstrapRef.set({
        claimed: true,
        email,
        claimedAt: Date.now(),
      });

      await recordActivity(
        email,
        'admin.account_created',
        `Created primary Firebase Auth admin account (${email}) via first-run setup`
      );

      res.status(201).json({ ok: true, email });
    } catch (err) {
      handleServerError(
        res,
        err,
        'Could not create the admin account automatically.'
      );
    }
  }
);

// POST /api/item-requests — save shopper request with up to 4 optional images & return shareable site link + WhatsApp URL
publicRouter.post(
  '/item-requests',
  itemRequestRateLimit,
  async (req: Request, res: Response) => {
    const parsed = createItemRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid item request.',
      });
      return;
    }

    const { message, searchQuery, images } = parsed.data;
    if (!message && !searchQuery && images.length === 0) {
      res.status(400).json({
        error: 'Please enter a short message or attach at least one photo.',
      });
      return;
    }

    try {
      const now = Date.now();
      let id = parsed.data.id || `req-${crypto.randomBytes(4).toString('hex')}`;
      const existingSnap = await adminDb.collection('item_requests').doc(id).get();
      if (existingSnap.exists) {
        id = `req-${crypto.randomBytes(4).toString('hex')}`;
      }
      const docData: Omit<ItemRequest, 'id'> = {
        message: message || (searchQuery ? `Looking for "${searchQuery}"` : 'Looking for this item'),
        ...(searchQuery ? { searchQuery } : {}),
        images,
        status: 'new',
        createdAt: now,
        updatedAt: now,
      };

      await adminDb.collection('item_requests').doc(id).create(docData);
      const settings = await getPublicSettings();
      const siteUrl = getSiteUrl(getRequestOrigin(req));
      const viewPath = `/request/${id}`;
      const viewUrl = `${siteUrl}${viewPath}`;
      const waTarget = sanitizeDigits(settings.whatsappNumber);

      const lines = [
        `Hi ${settings.storeName}, I couldn't find this in your store:`,
        docData.message,
      ];
      if (images.length > 0) {
        lines.push(`View uploaded photos (${images.length}): ${viewUrl}`);
      } else {
        lines.push(`View request link: ${viewUrl}`);
      }

      const whatsappUrl = waTarget
        ? `https://wa.me/${waTarget}?text=${encodeURIComponent(lines.join('\n\n'))}`
        : viewUrl;

      await recordActivity(
        'shopper',
        'item_request.created',
        `New item request ${id}${images.length > 0 ? ` (${images.length} photo(s))` : ''}: "${docData.message.slice(0, 80)}"`
      );

      res.status(201).json({
        request: { id, ...docData },
        viewPath,
        viewUrl,
        whatsappUrl,
      });
    } catch (err) {
      handleServerError(res, err, 'Could not submit your item request.');
    }
  }
);

// GET /api/item-requests/:id — public view of shopper's uploaded photos & message via site link
publicRouter.get('/item-requests/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(id)) {
    res.status(400).json({ error: 'Invalid request link.' });
    return;
  }

  try {
    const snap = await adminDb.collection('item_requests').doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: 'This item request was not found or was removed.' });
      return;
    }
    const data = snap.data() as Omit<ItemRequest, 'id'>;
    res.json({
      request: {
        id: snap.id,
        message: data.message || '',
        ...(data.searchQuery ? { searchQuery: data.searchQuery } : {}),
        images: Array.isArray(data.images) ? data.images : [],
        status: data.status || 'new',
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      },
    });
  } catch (err) {
    handleServerError(res, err, 'Could not load item request.');
  }
});

// ---------------- NOTIFICATION SUBSCRIPTION ----------------

const subscribeRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  keyPrefix: 'subscribe',
});

const subscribeSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  name: z.string().trim().max(80).optional().default(''),
});

publicRouter.post(
  '/subscribe',
  subscribeRateLimit,
  async (req: Request, res: Response) => {
    const parsed = subscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ||
          'Please enter a valid email address.',
      });
      return;
    }

    try {
      const email = parsed.data.email.toLowerCase();
      const name = parsed.data.name || '';
      const docId = email.replace(/[^a-zA-Z0-9._@-]/g, '_').slice(0, 120);
      const now = Date.now();

      const subRef = adminDb.collection('mail_subscribers').doc(docId);
      const existing = await subRef.get();
      const prev = existing.exists ? (existing.data() as MailSubscriber) : null;

      const record: MailSubscriber = {
        id: docId,
        email,
        ...(name ? { name } : prev?.name ? { name: prev.name } : {}),
        active: true,
        source: prev?.source || 'footer',
        createdAt: prev?.createdAt || now,
        updatedAt: now,
      };

      await Promise.all([
        subRef.set(record, { merge: true }),
        adminDb.collection('mail_unsubscribes').doc(docId).delete().catch(() => {}),
      ]);

      await recordActivity(
        email,
        'mail.subscribed',
        `Customer subscribed for drop & restock notifications (${email})`
      );

      if (!prev?.active) {
        sendSubscriberWelcomeEmail(email, name).catch(() => {});
      }

      res.status(201).json({
        ok: true,
        subscribed: true,
        email,
        message: "You're subscribed for drops, restocks & offers.",
      });
    } catch (err) {
      handleServerError(res, err, 'Could not subscribe email address.');
    }
  }
);

// ---------------- SIGNED ORDER STAR RATING / REVIEW ----------------

const reviewRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyPrefix: 'order-review',
});

const submitReviewSchema = z.object({
  token: z.string().trim().min(10).max(600),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().default(''),
});

publicRouter.get(
  '/orders/review',
  reviewRateLimit,
  async (req: Request, res: Response) => {
    const token = String(req.query.token || '').trim();
    const verified = await verifyOrderReviewTokenAsync(token);
    if (!verified) {
      res.status(400).json({ error: 'This review link is invalid or expired.' });
      return;
    }

    try {
      const snap = await adminDb.collection('orders').doc(verified.orderId).get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const order = snap.data() as Order;
      if (order.orderNo !== verified.orderNo) {
        res.status(400).json({ error: 'This review link does not match this order.' });
        return;
      }

      const firstName =
        (order.customerName || '').trim().split(/\s+/)[0] || 'there';
      const settings = await getPublicSettings().catch(() => null);

      res.json({
        storeName: settings?.storeName || 'Silv Wears',
        orderNo: order.orderNo,
        customerFirstName: firstName,
        items: (order.items || []).map((i) => ({
          name: i.name,
          ...(i.size ? { size: i.size } : {}),
          ...(i.color ? { color: i.color } : {}),
          qty: i.qty,
        })),
        createdAt: order.createdAt,
        rating: typeof order.rating === 'number' ? order.rating : null,
        reviewComment: order.reviewComment || '',
        reviewedAt: order.reviewedAt || null,
      });
    } catch (err) {
      handleServerError(res, err, 'Could not load order review details.');
    }
  }
);

publicRouter.post(
  '/orders/review',
  reviewRateLimit,
  async (req: Request, res: Response) => {
    const parsed = submitReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid rating submission.',
      });
      return;
    }

    const verified = await verifyOrderReviewTokenAsync(parsed.data.token);
    if (!verified) {
      res.status(400).json({ error: 'This review link is invalid or expired.' });
      return;
    }

    try {
      const orderRef = adminDb.collection('orders').doc(verified.orderId);
      const snap = await orderRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const order = snap.data() as Order;
      if (order.orderNo !== verified.orderNo) {
        res.status(400).json({ error: 'Review link mismatch.' });
        return;
      }

      const now = Date.now();
      const reviewComment = parsed.data.comment.trim();
      await orderRef.update({
        rating: parsed.data.rating,
        reviewComment,
        reviewedAt: now,
        updatedAt: now,
      });

      await recordActivity(
        order.customerName || verified.email,
        'order.reviewed',
        `${order.orderNo} rated ${parsed.data.rating}/5 ★${reviewComment ? ` — "${reviewComment.slice(0, 120)}"` : ''}`
      );

      res.json({
        ok: true,
        orderNo: order.orderNo,
        rating: parsed.data.rating,
        reviewComment,
        reviewedAt: now,
      });
    } catch (err) {
      handleServerError(res, err, 'Could not save your rating.');
    }
  }
);

// ---------------- BRANDED VCARD CONTACT CARD ----------------

function foldVcardLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) {
    parts.push(` ${line.slice(i, i + 74)}`);
  }
  return parts.join('\r\n');
}

function readBrandLogoBase64(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'pwa', 'store-192.png'),
    path.resolve(process.cwd(), 'dist', 'pwa', 'store-192.png'),
    path.resolve(process.cwd(), 'public', 'favicon-192x192.png'),
    path.resolve(process.cwd(), 'dist', 'favicon-192x192.png'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        return fs.readFileSync(filePath).toString('base64');
      }
    } catch {
      // try next
    }
  }
  return null;
}

publicRouter.get('/contact.vcf', async (_req: Request, res: Response) => {
  try {
    const settings = await getPublicSettings().catch(() => DEFAULT_SETTINGS);
    const storeName = (settings.storeName || 'Silv Wears').replace(/[\r\n;]/g, ' ').trim();
    const waDigits = sanitizeDigits(settings.whatsappNumber || '');
    const logoB64 = readBrandLogoBase64();

    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${storeName} Support`,
      `N:${storeName};Support;;;`,
      `ORG:${storeName}`,
      'TITLE:Customer Support',
      `EMAIL;TYPE=INTERNET,WORK:${SUPPORT_EMAIL}`,
      `URL:${PUBLIC_ORIGIN}`,
    ];

    if (waDigits.length >= 7) {
      lines.push(`TEL;TYPE=CELL:+${waDigits}`);
    }

    if (logoB64) {
      lines.push(foldVcardLine(`PHOTO;ENCODING=b;TYPE=PNG:${logoB64}`));
    }

    lines.push(
      `NOTE:Official ${storeName} customer support (${SUPPORT_EMAIL})`,
      'END:VCARD'
    );

    const vcard = `${lines.join('\r\n')}\r\n`;
    res
      .status(200)
      .setHeader('Content-Type', 'text/vcard; charset=utf-8')
      .setHeader(
        'Content-Disposition',
        'attachment; filename="silv-wears-support.vcf"'
      )
      .setHeader('Cache-Control', 'public, max-age=300')
      .send(vcard);
  } catch (err) {
    handleServerError(res, err, 'Could not generate contact card.');
  }
});
