import fs from 'fs';
import path from 'path';
import type { Request } from 'express';
import {
  centsToMajor,
  formatMoney,
  getImageUrl,
  type Product,
} from '../src/shared/types.js';
import { adminDb } from './firebaseAdmin.js';
import { getPublicSettings, getSiteUrl } from './storeService.js';

export interface OgMetaPayload {
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  canonicalUrl: string;
  siteName: string;
  type: 'website' | 'product';
  priceAmount?: number;
  priceCurrency?: string;
  availability?: 'in stock' | 'out of stock';
  jsonLd: Record<string, unknown>;
}

export function getPublicOrigin(req: Request): string {
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)
    ?.split(',')[0]
    ?.trim();
  const proto = protoHeader || req.protocol || 'https';
  const hostHeader = (req.headers['x-forwarded-host'] as string | undefined)
    ?.split(',')[0]
    ?.trim();
  const host = hostHeader || req.get('host');
  const reqOrigin = host ? `${proto}://${host}` : '';
  return getSiteUrl(reqOrigin);
}

function escapeAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonLd(obj: Record<string, unknown>): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

export async function findPublishedProductBySlugOrId(
  slugOrId: string
): Promise<Product | null> {
  const clean = slugOrId.trim().slice(0, 120);
  if (!clean || !/^[a-zA-Z0-9_-]{1,120}$/.test(clean)) {
    return null;
  }

  try {
    const directSnap = await adminDb.collection('products').doc(clean).get();
    if (directSnap.exists) {
      const data = { ...(directSnap.data() as Product), id: directSnap.id };
      if (data.status !== 'draft') {
        return data;
      }
      return null;
    }

    const bySlug = await adminDb
      .collection('products')
      .where('slug', '==', clean)
      .limit(1)
      .get();
    if (!bySlug.empty) {
      const doc = bySlug.docs[0];
      const data = { ...(doc.data() as Product), id: doc.id };
      if (data.status !== 'draft') {
        return data;
      }
    }
  } catch {
    // Fall back gracefully to store brand preview if Firestore is unreachable
  }

  return null;
}

function pickProductPreviewImage(product: Product, origin: string): string {
  const candidates: string[] = [];
  for (const entry of product.images || []) {
    const u = getImageUrl(entry);
    if (u) candidates.push(u);
  }
  for (const col of product.colors || []) {
    const u = col.imageUrl?.trim();
    if (u) candidates.push(u);
  }

  for (const raw of candidates) {
    if (raw.startsWith('https://') || raw.startsWith('http://')) {
      return raw;
    }
    if (raw.startsWith('/')) {
      return `${origin}${raw}`;
    }
  }

  return `${origin}/og-brand.png`;
}

export async function buildProductOgMeta(
  slugOrId: string,
  origin: string
): Promise<OgMetaPayload> {
  const [product, settings] = await Promise.all([
    findPublishedProductBySlugOrId(slugOrId),
    getPublicSettings().catch(() => null),
  ]);

  const storeName = settings?.storeName || 'Silv Wears';
  const currency = settings?.currency || 'NGN';
  const brandImage = `${origin}/og-brand.png`;

  if (!product) {
    return {
      title: `${storeName} — Clothing & accessories for the whole family`,
      description:
        'Clothing and accessories for women, men, and kids. Shop online with Korapay or order via WhatsApp.',
      imageUrl: brandImage,
      imageAlt: `${storeName} storefront logo`,
      canonicalUrl: `${origin}/`,
      siteName: storeName,
      type: 'website',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Store',
        name: storeName,
        url: `${origin}/`,
        image: brandImage,
      },
    };
  }

  const priceFormatted = formatMoney(product.priceCents, currency);
  const imageUrl = pickProductPreviewImage(product, origin);
  const slugPath = encodeURIComponent(product.slug || product.id);
  const canonicalUrl = `${origin}/product/${slugPath}`;
  const isAvailable =
    !product.outOfStock &&
    (typeof product.stockQty !== 'number' || product.stockQty > 0);

  const metaBits = [
    priceFormatted,
    product.brand ? `${product.brand}` : '',
    product.cat ? `${product.cat}` : '',
    isAvailable ? `Shop online on ${storeName}` : `Currently out of stock`,
  ].filter(Boolean);

  return {
    title: `${product.name} (${priceFormatted}) — ${storeName}`,
    description: metaBits.join(' · ').slice(0, 160),
    imageUrl,
    imageAlt: product.name,
    canonicalUrl,
    siteName: storeName,
    type: 'product',
    priceAmount: centsToMajor(product.priceCents),
    priceCurrency: currency,
    availability: isAvailable ? 'in stock' : 'out of stock',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      image: [imageUrl],
      category: product.cat,
      ...(product.brand
        ? { brand: { '@type': 'Brand', name: product.brand } }
        : {}),
      offers: {
        '@type': 'Offer',
        price: centsToMajor(product.priceCents),
        priceCurrency: currency,
        availability: isAvailable
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
        url: canonicalUrl,
      },
    },
  };
}

export function injectOgMetaIntoHtml(
  baseHtml: string,
  meta: OgMetaPayload
): string {
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeAttr(meta.description)}" />`,
    `<link rel="canonical" href="${escapeAttr(meta.canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeAttr(meta.siteName)}" />`,
    `<meta property="og:type" content="${meta.type}" />`,
    `<meta property="og:url" content="${escapeAttr(meta.canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    `<meta property="og:image" content="${escapeAttr(meta.imageUrl)}" />`,
    `<meta property="og:image:secure_url" content="${escapeAttr(meta.imageUrl)}" />`,
    `<meta property="og:image:alt" content="${escapeAttr(meta.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(meta.imageUrl)}" />`,
    ...(meta.priceAmount !== undefined && meta.priceCurrency
      ? [
          `<meta property="product:price:amount" content="${meta.priceAmount}" />`,
          `<meta property="product:price:currency" content="${escapeAttr(meta.priceCurrency)}" />`,
        ]
      : []),
    ...(meta.availability
      ? [
          `<meta property="product:availability" content="${escapeAttr(meta.availability)}" />`,
        ]
      : []),
    `<script type="application/ld+json">${safeJsonLd(meta.jsonLd)}</script>`,
  ].join('\n    ');

  // Strip existing static SEO/OG/Twitter tags before injecting product-specific ones
  const cleaned = baseHtml
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta[^>]+name=["']description["'][^>]*>\s*/gi, '')
    .replace(/<meta[^>]+property=["']og:[^"']+["'][^>]*>\s*/gi, '')
    .replace(/<meta[^>]+property=["']product:[^"']+["'][^>]*>\s*/gi, '')
    .replace(/<meta[^>]+name=["']twitter:[^"']+["'][^>]*>\s*/gi, '')
    .replace(/<link[^>]+rel=["']canonical["'][^>]*>\s*/gi, '')
    .replace(/<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  if (cleaned.includes('</head>')) {
    return cleaned.replace('</head>', `    ${tags}\n  </head>`);
  }
  return cleaned;
}

export function readBaseHtmlTemplate(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'dist/index.html'),
    path.resolve(process.cwd(), '../dist/index.html'),
    path.resolve(process.cwd(), 'index.html'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        return fs.readFileSync(p, 'utf8');
      }
    } catch {
      // continue checking
    }
  }
  return null;
}

export function renderFallbackOgHtml(meta: OgMetaPayload): string {
  return injectOgMetaIntoHtml(
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <p><a href="${escapeAttr(meta.canonicalUrl)}">${escapeHtml(meta.title)}</a></p>
  </body>
</html>`,
    meta
  );
}
