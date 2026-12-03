import type { Promotion } from './types.js';

export interface PriceableProduct {
  id: string;
  cat: string;
  priceCents: number;
}

export interface ProductSalePricing {
  basePriceCents: number;
  finalPriceCents: number;
  discountCents: number;
  discountPercent: number;
  promotion: Promotion | null;
}

export interface SpendOverNudge {
  promotion: Promotion;
  remainingCents: number;
  progressPercent: number;
}

export interface OrderPricingResult {
  subtotalCents: number;
  discountCents: number;
  finalTotalCents: number;
  appliedPromotions: Promotion[];
  primaryPromotion: Promotion | null;
  itemDiscountByProductId: Record<string, number>;
  spendOverNudge: SpendOverNudge | null;
}

export function isPromotionActiveNow(
  promo: Promotion,
  now: number = Date.now()
): boolean {
  if (!promo.active) return false;
  if (Number.isFinite(promo.startAt) && promo.startAt > 0 && now < promo.startAt) {
    return false;
  }
  if (Number.isFinite(promo.endAt) && promo.endAt > 0 && now > promo.endAt) {
    return false;
  }
  return true;
}

export function doesSaleApplyToProduct(
  promo: Promotion,
  product: { id: string; cat: string }
): boolean {
  if (promo.type !== 'sale') return false;
  if (promo.appliesTo === 'all') return true;
  if (promo.appliesTo === 'categories') {
    const targetLower = (promo.targetCategories || []).map((c) =>
      c.trim().toLowerCase()
    );
    return targetLower.includes(product.cat.trim().toLowerCase());
  }
  if (promo.appliesTo === 'products') {
    return (promo.targetProductIds || []).includes(product.id);
  }
  return false;
}

/**
 * Computes unit sale pricing for cards & product detail pages.
 * Follows single-best-promo rule for non-stackable sales plus any stackable sales.
 */
export function getProductSalePricing(
  product: PriceableProduct,
  promotions: Promotion[],
  now: number = Date.now()
): ProductSalePricing {
  const basePriceCents = Math.max(0, Math.round(product.priceCents));
  const activeSales = promotions.filter(
    (p) =>
      isPromotionActiveNow(p, now) &&
      p.type === 'sale' &&
      p.discountPercent > 0 &&
      doesSaleApplyToProduct(p, product)
  );

  if (activeSales.length === 0 || basePriceCents <= 0) {
    return {
      basePriceCents,
      finalPriceCents: basePriceCents,
      discountCents: 0,
      discountPercent: 0,
      promotion: null,
    };
  }

  const nonStackable = activeSales.filter((p) => !p.stackable);
  const stackable = activeSales.filter((p) => p.stackable);

  let bestSingle: Promotion | null = null;
  let bestSinglePct = 0;
  for (const promo of nonStackable) {
    const pct = Math.min(95, Math.max(0, Math.round(promo.discountPercent)));
    if (pct > bestSinglePct) {
      bestSinglePct = pct;
      bestSingle = promo;
    }
  }

  let runningPrice = basePriceCents;
  if (bestSingle && bestSinglePct > 0) {
    const off = Math.round((runningPrice * bestSinglePct) / 100);
    runningPrice = Math.max(0, runningPrice - off);
  }

  for (const promo of stackable) {
    const pct = Math.min(95, Math.max(0, Math.round(promo.discountPercent)));
    if (pct > 0) {
      const off = Math.round((runningPrice * pct) / 100);
      runningPrice = Math.max(0, runningPrice - off);
    }
  }

  const discountCents = Math.max(0, basePriceCents - runningPrice);
  const discountPercent =
    basePriceCents > 0
      ? Math.round((discountCents / basePriceCents) * 100)
      : 0;

  return {
    basePriceCents,
    finalPriceCents: runningPrice,
    discountCents,
    discountPercent,
    promotion: bestSingle || stackable[0] || null,
  };
}

function evaluatePromoSavingsOnCart(
  promo: Promotion,
  lines: Array<{ product: PriceableProduct; qty: number }>,
  subtotalCents: number
): {
  savingsCents: number;
  byProductId: Record<string, number>;
} {
  const byProductId: Record<string, number> = {};
  if (subtotalCents <= 0) {
    return { savingsCents: 0, byProductId };
  }

  if (promo.type === 'sale') {
    const pct = Math.min(95, Math.max(0, Number(promo.discountPercent) || 0));
    if (pct <= 0) return { savingsCents: 0, byProductId };
    let totalOff = 0;
    for (const line of lines) {
      if (!doesSaleApplyToProduct(promo, line.product)) continue;
      const lineSub = Math.max(0, Math.round(line.product.priceCents)) * line.qty;
      const off = Math.round((lineSub * pct) / 100);
      totalOff += off;
      byProductId[line.product.id] = (byProductId[line.product.id] || 0) + off;
    }
    return {
      savingsCents: Math.min(subtotalCents, totalOff),
      byProductId,
    };
  }

  // spend_over
  const minSpend = Math.max(0, Math.round(promo.minSpendCents || 0));
  if (subtotalCents < minSpend) {
    return { savingsCents: 0, byProductId };
  }

  if (promo.discountMode === 'fixed') {
    const fixedOff = Math.max(0, Math.round(promo.discountCents || 0));
    return {
      savingsCents: Math.min(subtotalCents, fixedOff),
      byProductId,
    };
  }

  const pct = Math.min(95, Math.max(0, Number(promo.discountPercent) || 0));
  const pctOff = Math.round((subtotalCents * pct) / 100);
  return {
    savingsCents: Math.min(subtotalCents, pctOff),
    byProductId,
  };
}

/**
 * Authoritative cart/order discount engine shared identically by server checkout
 * and client cart drawer. Only the single best non-stackable promotion applies
 * per order unless additional promotions are explicitly marked `stackable: true`.
 */
export function calculateOrderPricing(
  items: Array<{ product: PriceableProduct; qty: number }>,
  promotions: Promotion[],
  now: number = Date.now()
): OrderPricingResult {
  const cleanItems = items.filter(
    (item) => item.qty > 0 && item.product && item.product.priceCents >= 0
  );
  const subtotalCents = cleanItems.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.product.priceCents)) * item.qty,
    0
  );

  const activePromos = promotions.filter((p) => isPromotionActiveNow(p, now));

  const nonStackable = activePromos.filter((p) => !p.stackable);
  const stackable = activePromos.filter((p) => p.stackable);

  let bestNonStackable: Promotion | null = null;
  let bestNonStackableSavings = 0;
  let bestNonStackableByPid: Record<string, number> = {};

  for (const promo of nonStackable) {
    const res = evaluatePromoSavingsOnCart(promo, cleanItems, subtotalCents);
    if (res.savingsCents > bestNonStackableSavings) {
      bestNonStackableSavings = res.savingsCents;
      bestNonStackable = promo;
      bestNonStackableByPid = res.byProductId;
    }
  }

  let runningRemaining = Math.max(0, subtotalCents - bestNonStackableSavings);
  const appliedPromotions: Promotion[] = [];
  const itemDiscountByProductId: Record<string, number> = { ...bestNonStackableByPid };

  if (bestNonStackable && bestNonStackableSavings > 0) {
    appliedPromotions.push(bestNonStackable);
  }

  // Apply stackable promotions on top (respecting remaining total so finalTotal >= 0)
  for (const promo of stackable) {
    if (runningRemaining <= 0) break;
    const res = evaluatePromoSavingsOnCart(promo, cleanItems, runningRemaining);
    if (res.savingsCents > 0) {
      const capped = Math.min(runningRemaining, res.savingsCents);
      runningRemaining -= capped;
      appliedPromotions.push(promo);
      for (const [pid, off] of Object.entries(res.byProductId)) {
        itemDiscountByProductId[pid] = (itemDiscountByProductId[pid] || 0) + off;
      }
    }
  }

  const discountCents = Math.max(0, subtotalCents - runningRemaining);
  const finalTotalCents = Math.max(0, subtotalCents - discountCents);

  // Spend-over nudge: find the closest unmet active spend_over promotion
  let spendOverNudge: SpendOverNudge | null = null;
  if (subtotalCents > 0) {
    const unmetSpendPromos = activePromos
      .filter(
        (p) =>
          p.type === 'spend_over' &&
          p.minSpendCents > subtotalCents &&
          (p.discountMode === 'fixed' ? p.discountCents > 0 : p.discountPercent > 0)
      )
      .sort((a, b) => a.minSpendCents - b.minSpendCents);

    if (unmetSpendPromos.length > 0) {
      const nextPromo = unmetSpendPromos[0];
      const remainingCents = Math.max(0, nextPromo.minSpendCents - subtotalCents);
      const progressPercent = Math.min(
        99,
        Math.max(4, Math.round((subtotalCents / nextPromo.minSpendCents) * 100))
      );
      spendOverNudge = {
        promotion: nextPromo,
        remainingCents,
        progressPercent,
      };
    }
  }

  return {
    subtotalCents,
    discountCents,
    finalTotalCents,
    appliedPromotions,
    primaryPromotion: appliedPromotions[0] || null,
    itemDiscountByProductId,
    spendOverNudge,
  };
}
