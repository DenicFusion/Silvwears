import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  normalizeNigerianSizes,
  SIZE_TYPE_DEFAULTS,
} from '../src/shared/defaults.js';
import { normalizeHexColor, sanitizeCategoryName } from '../src/shared/types.js';
import { getResolvedSecret, getVaultConfigValue } from './secretsVault.js';

export interface GeminiImagePart {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface DetectedColorFromAi {
  name: string;
  hex: string;
  imageIndex: number | null;
}

export interface WebFoundColorImage {
  name: string;
  hex: string;
  imageUrl: string;
  sourcePageUrl?: string;
  watermarkStatus: 'clean' | 'minor';
}

export interface SynthesizeProductInput {
  imageBase64?: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  images?: GeminiImagePart[];
  brands: string[];
  categories: string[];
  tone: string;
  currency: string;
  fastMode?: boolean;
}

export interface SynthesizeProductResult {
  name: string;
  short_name: string;
  brand: string;
  category: string;
  description: string;
  base_price: number;
  size_type: 'clothing' | 'shoes' | 'none';
  sizes: string[];
  colors: DetectedColorFromAi[];
}

const VALID_FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
] as const;

const DEPRECATED_MODEL_RE = /(gemini-1\.|gemini-2\.|gemini-pro$)/i;

const BLOCKED_WATERMARK_HOSTS = [
  'shutterstock.com',
  'gettyimages.com',
  'gettyimages.co.uk',
  'alamy.com',
  'istockphoto.com',
  'dreamstime.com',
  '123rf.com',
  'depositphotos.com',
  'vecteezy.com',
  'canstockphoto.com',
  'pond5.com',
  'agefotostock.com',
  'bigstockphoto.com',
  'vectorstock.com',
  'megapixl.com',
  'colourbox.com',
  'panthermedia.net',
];

const BAD_IMAGE_URL_RE =
  /(shutterstock|gettyimages|alamy|istockphoto|dreamstime|123rf|depositphotos|vecteezy|placeholder|no[-_]?image|avatar|favicon|sprite|spacer|1x1|blank\.|\.svg(\?|$)|\.gif(\?|$))/i;

async function getModelQueue(
  preferFast = false,
  overrideModel?: string
): Promise<string[]> {
  const configuredModel =
    (overrideModel || '').trim() ||
    (await getVaultConfigValue('geminiModel', ['GEMINI_MODEL']));
  const safePreferred =
    configuredModel && !DEPRECATED_MODEL_RE.test(configuredModel)
      ? configuredModel
      : preferFast
        ? 'gemini-3.5-flash-lite'
        : 'gemini-4-hydrogen';
  const ordered = preferFast
    ? [safePreferred, 'gemini-3.5-flash-lite', 'gemini-4-hydrogen']
    : [safePreferred, ...VALID_FALLBACK_MODELS];
  return Array.from(new Set(ordered));
}

function getThinkingConfig(model: string): { thinkingLevel: ThinkingLevel } | undefined {
  if (model === 'gemini-4-hydrogen') {
    return { thinkingLevel: ThinkingLevel.LOW };
  }
  if (model === 'gemini-3.5-flash-lite') {
    return { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  return undefined;
}

async function getGeminiClient(overrideApiKey?: string): Promise<GoogleGenAI> {
  const apiKey =
    (overrideApiKey || '').trim() ||
    (await getResolvedSecret('geminiApiKey', ['GEMINI_API_KEY']));
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set. Add your Gemini API key in Admin → API Keys.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function testGeminiConnection(options?: {
  apiKey?: string;
  model?: string;
}): Promise<{ ok: boolean; message: string; details?: string }> {
  try {
    const ai = await getGeminiClient(options?.apiKey);
    const queue = await getModelQueue(true, options?.model);
    let lastErr: unknown = null;

    for (const model of queue) {
      try {
        const thinkingConfig = getThinkingConfig(model);
        const res = await ai.models.generateContent({
          model,
          contents: 'Reply with OK',
          config: {
            maxOutputTokens: 8,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
        const text = res.text?.trim() || 'OK';
        return {
          ok: true,
          message: `Gemini API connected cleanly (${model}).`,
          details: `Model responded: "${text.slice(0, 40)}"`,
        };
      } catch (err) {
        lastErr = err;
        if (!isRetryableModelError(err)) {
          throw err;
        }
      }
    }

    throw lastErr || new Error('No Gemini model succeeded.');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    if (msg.includes('GEMINI_API_KEY is not set')) {
      return { ok: false, message: 'No Gemini API key saved yet. Enter an AIza... key first.' };
    }
    if (msg.includes('API_KEY_INVALID') || msg.includes('API key not valid') || msg.includes('401')) {
      return {
        ok: false,
        message: 'Gemini rejected this API key. Check your key from Google AI Studio.',
      };
    }
    if (msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
      return {
        ok: false,
        message: 'Gemini API access denied (403). Check API restrictions on this key.',
      };
    }
    return {
      ok: false,
      message: msg.slice(0, 180) || 'Gemini connection test failed.',
    };
  }
}

function getErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as { status?: unknown; code?: unknown };
  if (typeof e.status === 'number') return e.status;
  if (typeof e.code === 'number') return e.code;
  return undefined;
}

function isRetryableModelError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 404
  ) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('overloaded') ||
    msg.includes('try again')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toTitleCaseCategory(raw: string): string {
  const clean = sanitizeCategoryName(raw);
  if (!clean) return '';
  return clean
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
    .slice(0, 40);
}

function sanitizeDetectedColors(
  rawColors: unknown,
  imageCount: number
): DetectedColorFromAi[] {
  if (!Array.isArray(rawColors)) return [];
  const seen = new Set<string>();
  const out: DetectedColorFromAi[] = [];

  for (const item of rawColors) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { name?: unknown; hex?: unknown; imageIndex?: unknown };
    const cleanName = String(obj.name || '')
      .replace(/["'<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!cleanName) continue;

    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rawIdx =
      typeof obj.imageIndex === 'number' && Number.isFinite(obj.imageIndex)
        ? Math.round(obj.imageIndex)
        : null;
    const validIdx =
      rawIdx !== null && rawIdx >= 0 && rawIdx < imageCount ? rawIdx : null;

    out.push({
      name: cleanName,
      hex: normalizeHexColor(typeof obj.hex === 'string' ? obj.hex : ''),
      imageIndex: validIdx,
    });

    if (out.length >= 20) break;
  }

  return out;
}

async function generateStructuredJson(
  parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  >,
  responseSchema: Record<string, unknown>,
  options?: { preferFast?: boolean }
): Promise<string> {
  const ai = await getGeminiClient();
  const modelQueue = await getModelQueue(Boolean(options?.preferFast));

  let responseText = '';
  let lastError: unknown = null;

  for (let i = 0; i < modelQueue.length; i++) {
    const model = modelQueue[i];
    const thinkingConfig = getThinkingConfig(model);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
        const text = response.text?.trim() || '';
        if (!text) {
          throw new Error('Empty response from Gemini.');
        }
        responseText = text;
        break;
      } catch (err) {
        lastError = err;
        if (!isRetryableModelError(err)) {
          throw err;
        }
        if (attempt === 0) {
          await sleep(400);
        }
      }
    }
    if (responseText) break;
  }

  if (!responseText) {
    throw lastError || new Error('Empty response from Gemini. Please try again.');
  }

  return responseText;
}

function buildNumberedImageParts(
  prompt: string,
  images: GeminiImagePart[]
): Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> {
  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: prompt }];

  images.forEach((img, idx) => {
    parts.push({ text: `Image ${idx}:` });
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.imageBase64,
      },
    });
  });

  return parts;
}

export async function synthesizeProductFromImage(
  input: SynthesizeProductInput
): Promise<SynthesizeProductResult> {
  const normalizedImages: GeminiImagePart[] =
    Array.isArray(input.images) && input.images.length > 0
      ? input.images.slice(0, 8)
      : input.imageBase64
        ? [
            {
              imageBase64: input.imageBase64,
              mimeType: input.mimeType || 'image/jpeg',
            },
          ]
        : [];

  if (normalizedImages.length === 0) {
    throw new Error('No product images supplied for analysis.');
  }

  const cats = input.categories
    .slice(0, 50)
    .map((c) => sanitizeCategoryName(c))
    .filter(Boolean);
  const known = input.brands.slice(0, 100).map(String).filter(Boolean);

  const prompt = `You are a product copywriter and fashion merchandiser for a clothing and accessories store. You are given ${normalizedImages.length} photo(s) of this product, labeled Image 0 through Image ${normalizedImages.length - 1}. Image 0 is the main cover photo.
Analyze ALL uploaded photos and fill in the listing:
Rules:
- name: a refined, appealing product title (max 8 words). No brand in the title unless it is clearly visible on the item. Do not lock the title to a single color if multiple color variants are shown across the photos.
- short_name: a crisp short label for product cards, 2 to 4 words and at most 28 characters (no brand unless essential).
- brand: only if a logo or label is clearly visible; otherwise an empty string. If it matches one of these known brands, use that exact spelling: ${known.join(', ') || '(none)'}.
- category: pick the best fit from the store's current categories (${cats.join(', ') || 'Women, Men, Kids, Accessories'}). If nothing in that list fits the item well, return a new short category name (1 to 2 words, singular, Title Case, like "Hoodie" or "Wrist Watch").
- description: a crisp promotional blurb of 10 to 20 words, in this tone: ${input.tone || 'warm and confident'}. Plain text, no emojis, no hype claims you cannot see in the photos.
- base_price: your estimate of the raw cost / market value as a number in ${input.currency || 'NGN'}. It is only a starting point for the owner to review.
- size_type: "clothing", "shoes" or "none".
- sizes: ALWAYS use standard Nigerian retail sizes — NEVER use "US" or "UK" labels (do not write "US 7" or "UK 8"). For "shoes", use Nigerian/EU numbers like ["38", "39", "40", "41", "42", "43", "44", "45", "46"] (choose the realistic range for that footwear). For "clothing", ALWAYS use sizes from M up to XXXL (or XXXXL at most): e.g. ["M", "L", "XL", "XXL", "XXXL"] (never return "XS", "S", or anything above "XXXXL"), or standard waist numbers like ["30", "32", "34", "36", "38"] for trousers/jeans. For "none", return [].
- colors: inspect EVERY image (Image 0 to Image ${normalizedImages.length - 1}) and list every distinct available color of the garment/accessory shown (ignore background props/walls/skin tones). For each color return:
  - name: concise retail color name in Title Case (e.g. "Midnight Black", "Royal Blue", "Cream", "Olive Green").
  - hex: accurate 6-digit hex color code (e.g. "#1E3A8A").
  - imageIndex: integer index (0 to ${normalizedImages.length - 1}) of the photo that best showcases that color (multiple colors may point to the same imageIndex if shown side-by-side in one collage photo). Deduplicate identical colors across photos.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING },
      short_name: { type: Type.STRING },
      brand: { type: Type.STRING },
      category: { type: Type.STRING },
      description: { type: Type.STRING },
      base_price: { type: Type.NUMBER },
      size_type: {
        type: Type.STRING,
        enum: ['clothing', 'shoes', 'none'],
      },
      sizes: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      colors: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            hex: { type: Type.STRING },
            imageIndex: { type: Type.INTEGER },
          },
          required: ['name', 'hex', 'imageIndex'],
        },
      },
    },
    required: [
      'name',
      'short_name',
      'brand',
      'category',
      'description',
      'base_price',
      'size_type',
      'sizes',
      'colors',
    ],
  };

  const parts = buildNumberedImageParts(prompt, normalizedImages);
  const responseText = await generateStructuredJson(parts, responseSchema, {
    preferFast: Boolean(input.fastMode),
  });
  const parsed = JSON.parse(responseText) as Partial<SynthesizeProductResult>;

  const sizeType =
    parsed.size_type === 'clothing' ||
    parsed.size_type === 'shoes' ||
    parsed.size_type === 'none'
      ? parsed.size_type
      : 'none';

  const rawName = String(parsed.name || '').trim().slice(0, 120);
  const rawShortName = String(parsed.short_name || '')
    .replace(/[<>|]/g, '')
    .trim()
    .slice(0, 28);

  const rawCategory = toTitleCaseCategory(String(parsed.category || ''));
  const matchedExisting = cats.find(
    (c) => c.toLowerCase() === rawCategory.toLowerCase()
  );

  const rawSizes = Array.isArray(parsed.sizes)
    ? parsed.sizes.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
    : [];
  const normalizedSizesRaw = normalizeNigerianSizes(rawSizes, sizeType).sizes;
  const normalizedSizes =
    normalizedSizesRaw.length > 0
      ? normalizedSizesRaw
      : sizeType === 'clothing'
        ? SIZE_TYPE_DEFAULTS.clothing
        : sizeType === 'shoes'
          ? SIZE_TYPE_DEFAULTS.shoes
          : [];

  return {
    name: rawName,
    short_name: rawShortName,
    brand: String(parsed.brand || '').trim().slice(0, 80),
    category: matchedExisting || rawCategory || cats[0] || 'Women',
    description: String(parsed.description || '').trim().slice(0, 2000),
    base_price:
      typeof parsed.base_price === 'number' && Number.isFinite(parsed.base_price)
        ? Math.max(0, parsed.base_price)
        : 0,
    size_type: sizeType,
    sizes: normalizedSizes,
    colors: sanitizeDetectedColors(parsed.colors, normalizedImages.length),
  };
}

export async function analyzeProductColorsFromImages(
  images: GeminiImagePart[],
  context?: { name?: string; cat?: string }
): Promise<DetectedColorFromAi[]> {
  const limited = images.slice(0, 8);
  if (limited.length === 0) {
    throw new Error('No product images supplied for color analysis.');
  }

  const label = [context?.name, context?.cat].filter(Boolean).join(' · ');
  const prompt = `You are a fashion merchandiser analyzing ${limited.length} product photo(s)${label ? ` for "${label}"` : ''}, labeled Image 0 through Image ${limited.length - 1}.
Inspect EVERY uploaded image carefully and identify all distinct product colors available for this item (focus ONLY on the garment, footwear, or accessory being sold — ignore backgrounds, walls, mannequins, or skin tones).
Rules:
- Return one entry per distinct color found across the images (deduplicate if multiple photos show the exact same color variant).
- name: clear, shopper-friendly Title Case color name (max 3 words, e.g. "Midnight Black", "Royal Blue", "Sage Green", "Burgundy", "Off White").
- hex: accurate 6-digit hex color code representing that fabric/material shade (e.g. "#1F2937").
- imageIndex: integer (0 to ${limited.length - 1}) of the photo that best displays that color. If multiple colors are shown together in one collage/multi-item photo, map each of those colors to that photo's imageIndex.`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      colors: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            hex: { type: Type.STRING },
            imageIndex: { type: Type.INTEGER },
          },
          required: ['name', 'hex', 'imageIndex'],
        },
      },
    },
    required: ['colors'],
  };

  const parts = buildNumberedImageParts(prompt, limited);
  const responseText = await generateStructuredJson(parts, responseSchema);
  const parsed = JSON.parse(responseText) as { colors?: unknown };

  return sanitizeDetectedColors(parsed.colors, limited.length);
}

export interface BulkImageGroup {
  imageIndices: number[];
  hintTitle: string;
}

export async function groupBulkProductImages(
  images: GeminiImagePart[]
): Promise<BulkImageGroup[]> {
  const limited = images.slice(0, 50);
  if (limited.length === 0) {
    return [];
  }
  if (limited.length === 1) {
    return [{ imageIndices: [0], hintTitle: 'Product 1' }];
  }

  const prompt = `You are a visual fashion merchandiser organizing ${limited.length} uploaded product photos (labeled Image 0 through Image ${limited.length - 1}) for bulk store listing.
Your job is to group photos that belong to the EXACT SAME product into one group:
Rules:
1. PAIR INTO THE SAME GROUP whenever two or more photos show:
   - Different colorways / colors of the EXACT SAME item design (matching silhouette, cut, collar/neckline, pockets, stitching, embroidery/print motif, pattern layout, or shoe paneling/sole — only the color differs).
   - Different angles, close-ups, front/back views, or hanger vs model shots of the EXACT SAME item.
2. KEEP IN SEPARATE GROUPS whenever photos show genuinely different products/designs (even if they are the same category like two different shirts or two different sneakers).
3. Every image index from 0 to ${limited.length - 1} MUST appear in EXACTLY ONE group (do not omit any index and do not duplicate any index).
4. For each group, provide:
   - imageIndices: array of integer indices belonging to that product (ordered with the best cover shot first).
   - hintTitle: short 2–5 word product label (e.g. "Embroidered Camp Collar Shirt").`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      groups: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            imageIndices: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
            },
            hintTitle: { type: Type.STRING },
          },
          required: ['imageIndices', 'hintTitle'],
        },
      },
    },
    required: ['groups'],
  };

  const parts = buildNumberedImageParts(prompt, limited);
  const responseText = await generateStructuredJson(parts, responseSchema, {
    preferFast: true,
  });
  const parsed = JSON.parse(responseText) as {
    groups?: Array<{ imageIndices?: unknown; hintTitle?: unknown }>;
  };

  const assigned = new Set<number>();
  const sanitizedGroups: BulkImageGroup[] = [];

  for (const rawGroup of parsed.groups || []) {
    if (!Array.isArray(rawGroup?.imageIndices)) continue;
    const validIndices: number[] = [];
    for (const rawIdx of rawGroup.imageIndices) {
      if (typeof rawIdx !== 'number' || !Number.isFinite(rawIdx)) continue;
      const idx = Math.round(rawIdx);
      if (idx < 0 || idx >= limited.length || assigned.has(idx)) continue;
      assigned.add(idx);
      validIndices.push(idx);
    }
    if (validIndices.length === 0) continue;

    const cleanHint = String(rawGroup.hintTitle || '')
      .replace(/["'<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);

    // Respect max 8 photos per product by splitting overflow deterministically if needed
    for (let offset = 0; offset < validIndices.length; offset += 8) {
      const slice = validIndices.slice(offset, offset + 8);
      sanitizedGroups.push({
        imageIndices: slice,
        hintTitle: cleanHint || `Product ${sanitizedGroups.length + 1}`,
      });
    }
  }

  // Ensure no uploaded image is ever dropped if omitted by the model
  for (let idx = 0; idx < limited.length; idx++) {
    if (!assigned.has(idx)) {
      sanitizedGroups.push({
        imageIndices: [idx],
        hintTitle: `Product ${sanitizedGroups.length + 1}`,
      });
    }
  }

  return sanitizedGroups;
}

// ---------------- WEB SEARCH FOR UNWATERMARKED PRODUCT COLORWAY IMAGES ----------------

function isPublicWebHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (!h || h === 'localhost' || h === '0.0.0.0' || h === '::1' || h === '[::1]') {
    return false;
  }
  if (
    h === 'metadata.google.internal' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return false;
  }
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) {
    return false;
  }
  const match172 = h.match(/^172\.(\d+)\./);
  if (match172) {
    const oct = Number(match172[1]);
    if (oct >= 16 && oct <= 31) return false;
  }
  if (h.startsWith('[')) {
    return false;
  }
  return true;
}

function isWatermarkOrStockUrl(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  if (BAD_IMAGE_URL_RE.test(lower)) return true;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    return BLOCKED_WATERMARK_HOSTS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`)
    );
  } catch {
    return true;
  }
}

function normalizeCandidateUrl(raw: string, baseUrl: string): string | null {
  const trimmed = raw
    .trim()
    .replace(/&amp;/g, '&')
    .replace(/\\u002F/g, '/')
    .replace(/\\"/g, '');
  if (!trimmed || trimmed.startsWith('data:')) return null;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'https:') return null;
    if (!isPublicWebHost(resolved.hostname)) return null;
    const str = resolved.toString();
    if (str.length > 1200 || isWatermarkOrStockUrl(str)) return null;
    return str;
  } catch {
    return null;
  }
}

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function extractImageUrlsFromHtml(html: string, pageUrl: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  const push = (raw: string) => {
    const clean = normalizeCandidateUrl(raw, pageUrl);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    found.push(clean);
  };

  // 1. OpenGraph & Twitter product meta images
  const metaMatches = html.matchAll(
    /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*content=["']([^"']+)["'][^>]*>/gi
  );
  for (const m of metaMatches) {
    if (m[1]) push(m[1]);
  }
  const metaRevMatches = html.matchAll(
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi
  );
  for (const m of metaRevMatches) {
    if (m[1]) push(m[1]);
  }

  // 2. JSON-LD schema.org Product images
  const ldMatches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of ldMatches) {
    const rawJson = m[1]?.trim();
    if (!rawJson || rawJson.length > 100_000) continue;
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      const collectLdImages = (node: unknown, depth = 0) => {
        if (!node || depth > 5) return;
        if (typeof node === 'string' && /^https?:\/\//i.test(node)) {
          push(node);
          return;
        }
        if (Array.isArray(node)) {
          for (const item of node.slice(0, 10)) collectLdImages(item, depth + 1);
          return;
        }
        if (typeof node === 'object') {
          const rec = node as Record<string, unknown>;
          if (rec.image !== undefined) collectLdImages(rec.image, depth + 1);
          if (rec.contentUrl !== undefined) collectLdImages(rec.contentUrl, depth + 1);
          if (rec.hasVariant !== undefined) collectLdImages(rec.hasVariant, depth + 1);
          if (rec['@graph'] !== undefined) collectLdImages(rec['@graph'], depth + 1);
        }
      };
      collectLdImages(parsed);
    } catch {
      // ignore malformed JSON-LD blocks
    }
  }

  // 3. Embedded product media URLs inside JSON/script hydration data or attributes
  const embeddedImgMatches = html.matchAll(
    /https?:\\?\/\\?\/[^"'\s<>\\]+\.(?:jpe?g|png|webp)(?:\?[^"'\s<>\\]*)?/gi
  );
  for (const m of embeddedImgMatches) {
    if (m[0]) push(m[0]);
    if (found.length >= 16) break;
  }

  // 4. High-res srcset candidates on <img> / <source>
  const srcsetMatches = html.matchAll(
    /(?:data-srcset|srcset)=["']([^"']+)["']/gi
  );
  for (const m of srcsetMatches) {
    const entries = String(m[1] || '')
      .split(',')
      .map((s) => s.trim().split(/\s+/)[0])
      .filter(Boolean);
    if (entries.length > 0) {
      push(entries[entries.length - 1]);
    }
    if (found.length >= 18) break;
  }

  // 5. Fallback product <img> URLs on ecommerce pages
  const imgMatches = html.matchAll(
    /<img[^>]+(?:src|data-src|data-original|data-lazy-src)=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)["'][^>]*>/gi
  );
  for (const m of imgMatches) {
    if (m[1]) push(m[1]);
    if (found.length >= 20) break;
  }

  return found.slice(0, 14);
}

interface DownloadedCandidateImage {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  imageUrl: string;
  sourcePageUrl: string;
}

async function fetchCandidateImage(
  imageUrl: string,
  sourcePageUrl: string
): Promise<DownloadedCandidateImage | null> {
  if (isWatermarkOrStockUrl(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(3200),
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'image/jpeg,image/png,image/webp;q=0.9',
      },
    });
    if (!res.ok) return null;

    const finalUrl = res.url || imageUrl;
    const parsedFinal = new URL(finalUrl);
    if (
      parsedFinal.protocol !== 'https:' ||
      !isPublicWebHost(parsedFinal.hostname) ||
      isWatermarkOrStockUrl(finalUrl)
    ) {
      return null;
    }

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    let mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | null = null;
    if (ct.includes('image/jpeg') || ct.includes('image/jpg')) {
      mimeType = 'image/jpeg';
    } else if (ct.includes('image/png')) {
      mimeType = 'image/png';
    } else if (ct.includes('image/webp')) {
      mimeType = 'image/webp';
    }
    if (!mimeType) return null;

    const buf = Buffer.from(await res.arrayBuffer());
    // Skip tiny icons/tracking pixels (< 3KB) and huge files (> 2MB) for fast Vision audit
    if (buf.length < 3_000 || buf.length > 2 * 1024 * 1024) {
      return null;
    }

    return {
      imageBase64: buf.toString('base64'),
      mimeType,
      imageUrl: finalUrl,
      sourcePageUrl,
    };
  } catch {
    return null;
  }
}

interface ImageSearchLead {
  imageUrl: string;
  sourcePageUrl: string;
}

async function searchBingImages(query: string): Promise<ImageSearchLead[]> {
  try {
    const url = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC3&first=1`;
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) return [];
    const html = (await res.text()).slice(0, 1_200_000);

    const out: ImageSearchLead[] = [];
    const seen = new Set<string>();
    const metaAttrMatches = html.matchAll(/class=["']iusc["'][^>]*\bm=["']([^"']+)["']/gi);
    for (const match of metaAttrMatches) {
      const decoded = match[1]
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'");
      try {
        const meta = JSON.parse(decoded) as { murl?: unknown; purl?: unknown };
        const rawImg = typeof meta.murl === 'string' ? meta.murl : '';
        const rawPage = typeof meta.purl === 'string' ? meta.purl : '';
        const cleanImg = normalizeCandidateUrl(rawImg, 'https://www.bing.com');
        if (!cleanImg || seen.has(cleanImg)) continue;
        const cleanPage =
          rawPage && /^https:\/\//i.test(rawPage) && !isWatermarkOrStockUrl(rawPage)
            ? rawPage
            : cleanImg;
        seen.add(cleanImg);
        out.push({ imageUrl: cleanImg, sourcePageUrl: cleanPage });
        if (out.length >= 12) break;
      } catch {
        // ignore malformed item metadata
      }
    }

    if (out.length === 0) {
      const murlMatches = html.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+)&quot;/gi);
      for (const m of murlMatches) {
        const cleanImg = normalizeCandidateUrl(m[1], 'https://www.bing.com');
        if (!cleanImg || seen.has(cleanImg)) continue;
        seen.add(cleanImg);
        out.push({ imageUrl: cleanImg, sourcePageUrl: cleanImg });
        if (out.length >= 12) break;
      }
    }

    return out;
  } catch {
    return [];
  }
}

async function searchDuckDuckGoImages(query: string): Promise<ImageSearchLead[]> {
  try {
    const pageRes = await fetch(
      `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
      {
        redirect: 'follow',
        signal: AbortSignal.timeout(4500),
        headers: { 'User-Agent': BROWSER_USER_AGENT },
      }
    );
    if (!pageRes.ok) return [];
    const html = await pageRes.text();
    const vqd =
      html.match(/vqd=(["']?)([0-9-]+)\1/)?.[2] ||
      html.match(/vqd=([0-9-]+)/)?.[1];
    if (!vqd) return [];

    const jsonRes = await fetch(
      `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${encodeURIComponent(vqd)}&f=,,,&p=1`,
      {
        redirect: 'follow',
        signal: AbortSignal.timeout(4500),
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Referer: 'https://duckduckgo.com/',
          Accept: 'application/json',
        },
      }
    );
    if (!jsonRes.ok) return [];
    const data = (await jsonRes.json()) as {
      results?: Array<{ image?: unknown; url?: unknown }>;
    };

    const out: ImageSearchLead[] = [];
    const seen = new Set<string>();
    for (const item of data.results || []) {
      const rawImg = typeof item.image === 'string' ? item.image : '';
      const cleanImg = normalizeCandidateUrl(rawImg, 'https://duckduckgo.com');
      if (!cleanImg || seen.has(cleanImg)) continue;
      const rawPage = typeof item.url === 'string' ? item.url : '';
      const cleanPage =
        rawPage && /^https:\/\//i.test(rawPage) && !isWatermarkOrStockUrl(rawPage)
          ? rawPage
          : cleanImg;
      seen.add(cleanImg);
      out.push({ imageUrl: cleanImg, sourcePageUrl: cleanPage });
      if (out.length >= 12) break;
    }
    return out;
  } catch {
    return [];
  }
}

function decodeHtmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function isUsableCoverUrl(rawUrl?: string): string | null {
  const clean = String(rawUrl || '').trim();
  if (!clean) return null;
  try {
    const u = new URL(clean);
    if (u.protocol !== 'https:') return null;
    if (!isPublicWebHost(u.hostname)) return null;
    if (isWatermarkOrStockUrl(clean)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

interface ReverseImageResult {
  visualLeads: ImageSearchLead[];
  exactSitePages: string[];
  recognizedTitles: string[];
}

async function searchYandexReverseImages(
  coverImageUrl: string
): Promise<ReverseImageResult> {
  const empty: ReverseImageResult = {
    visualLeads: [],
    exactSitePages: [],
    recognizedTitles: [],
  };
  const validCover = isUsableCoverUrl(coverImageUrl);
  if (!validCover) return empty;

  try {
    const url = `https://yandex.com/images/search?rpt=imageview&url=${encodeURIComponent(validCover)}`;
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(5500),
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) return empty;
    const html = (await res.text()).slice(0, 1_400_000);

    const visualLeads: ImageSearchLead[] = [];
    const seenImg = new Set<string>([validCover]);
    const exactSitePages: string[] = [];
    const seenPages = new Set<string>();
    const recognizedTitles: string[] = [];
    const seenTitles = new Set<string>();

    const pushTitle = (raw: string | undefined) => {
      if (!raw) return;
      const clean = decodeHtmlEntities(raw).slice(0, 120);
      if (clean.length < 4) return;
      const key = clean.toLowerCase();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        recognizedTitles.push(clean);
      }
    };

    // 1. Exact matching site pages & images ("Sites with information about the image")
    const siteBlocks = html.matchAll(/<li class="CbirSites-Item">([\s\S]*?)<\/li>/gi);
    for (const m of siteBlocks) {
      const block = m[1];
      const rawThumb = block.match(
        /CbirSites-ItemThumb[\s\S]*?<a[^>]+href="([^"]+)"/i
      )?.[1];
      const rawPage = block.match(
        /CbirSites-ItemTitle[\s\S]*?<a[^>]+href="([^"]+)"/i
      )?.[1];
      const rawTitle = block.match(
        /CbirSites-ItemTitle[\s\S]*?<a[^>]*>([^<]+)<\/a>/i
      )?.[1];

      pushTitle(rawTitle);

      let cleanPage = '';
      if (rawPage) {
        const normalizedPage = normalizeCandidateUrl(rawPage, 'https://yandex.com');
        if (normalizedPage && !seenPages.has(normalizedPage)) {
          seenPages.add(normalizedPage);
          exactSitePages.push(normalizedPage);
          cleanPage = normalizedPage;
        }
      }

      if (rawThumb) {
        const cleanImg = normalizeCandidateUrl(rawThumb, 'https://yandex.com');
        if (cleanImg && !seenImg.has(cleanImg)) {
          seenImg.add(cleanImg);
          visualLeads.push({
            imageUrl: cleanImg,
            sourcePageUrl: cleanPage || cleanImg,
          });
        }
      }
      if (exactSitePages.length >= 6 && visualLeads.length >= 8) break;
    }

    // 2. Visually identical / closely matching product images (CbirSimilarList)
    const simItems = html.matchAll(
      /<a\s+href="([^"]*img_url=[^"]+)"[^>]*class="[^"]*CbirSimilarList-ThumbImage[^"]*"[^>]*>[\s\S]{0,400}?aria-label="([^"]*)"/gi
    );
    for (const m of simItems) {
      const decodedHref = m[1].replace(/&amp;/g, '&');
      pushTitle(m[2]);
      try {
        const linkUrl = new URL(decodedHref, 'https://yandex.com');
        const rawImg = linkUrl.searchParams.get('img_url') || '';
        const cleanImg = normalizeCandidateUrl(rawImg, 'https://yandex.com');
        if (cleanImg && !seenImg.has(cleanImg)) {
          seenImg.add(cleanImg);
          visualLeads.push({
            imageUrl: cleanImg,
            sourcePageUrl: cleanImg,
          });
        }
      } catch {
        // ignore malformed link
      }
      if (visualLeads.length >= 24) break;
    }

    return {
      visualLeads,
      exactSitePages,
      recognizedTitles: recognizedTitles.slice(0, 8),
    };
  } catch {
    return empty;
  }
}

async function generateColorwaySearchQueries(input: {
  productLabel: string;
  cat?: string;
  existingDesc: string;
  recognizedTitles?: string[];
  coverImage?: GeminiImagePart;
}): Promise<string[]> {
  const fallbackBase = [input.productLabel, input.cat].filter(Boolean).join(' ').trim();
  const fallbackQueries = fallbackBase
    ? [
        `${fallbackBase} product`,
        `${fallbackBase} black white navy`,
      ]
    : [];

  try {
    const titleHint =
      input.recognizedTitles && input.recognizedTitles.length > 0
        ? `Reverse-image web matches found these possible exact listing titles:\n${input.recognizedTitles.map((t) => `- ${t}`).join('\n')}\nUse any title that genuinely matches the garment/shoe shown in the photo (especially brand & model name).`
        : '';

    const prompt = `You are a visual product sourcer (like Google Lens) finding OTHER COLORWAYS of the EXACT SAME item shown in the attached photo.
Product title/category: "${input.productLabel || input.cat || 'fashion item'}"
Already uploaded color(s): ${input.existingDesc || 'none'}
${titleHint}
${input.coverImage ? 'Inspect the attached photo closely: identify brand/logo if visible, exact silhouette/cut, collar/lapel/neck shape, buttons/zip/placket, pocket placement, exact embroidery/print motifs & positions, trim/stripes, or exact shoe silhouette/paneling/sole.' : ''}

Generate 4 precise e-commerce search queries (5 to 10 words each) to locate photos of this EXACT SAME product design in other available colorways (for example: black, white, cream, navy, olive, brown, burgundy — avoid colors already uploaded).
Rules:
- Be specific to THIS exact item's brand, model name, or distinctive visual motif/construction — never write vague generic category queries.
- Query 1 should search for the exact product model/design without a color word.
- Queries 2, 3, and 4 should pair the exact product model/design with contrasting colorway names (e.g. black, white, navy/olive).
- Do NOT include words like "watermark", "shutterstock", or "stock".
Return JSON { "queries": string[] }.`;

    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [{ text: prompt }];
    if (input.coverImage) {
      parts.push({
        inlineData: {
          mimeType: input.coverImage.mimeType,
          data: input.coverImage.imageBase64,
        },
      });
    }

    const raw = await generateStructuredJson(
      parts,
      {
        type: Type.OBJECT,
        properties: {
          queries: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['queries'],
      },
      { preferFast: true }
    );
    const parsed = JSON.parse(raw) as { queries?: unknown };
    const clean = Array.isArray(parsed.queries)
      ? parsed.queries
          .map((q) => String(q || '').replace(/["<>]/g, '').trim())
          .filter((q) => q.length >= 3)
          .slice(0, 4)
      : [];
    return clean.length > 0 ? clean : fallbackQueries;
  } catch {
    return fallbackQueries;
  }
}

async function fetchProductPageLeads(
  pageUrl: string
): Promise<{
  direct: DownloadedCandidateImage[];
  leads: ImageSearchLead[];
}> {
  const direct: DownloadedCandidateImage[] = [];
  const leads: ImageSearchLead[] = [];
  try {
    const res = await fetch(pageUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,image/jpeg,image/png,image/webp',
      },
    });
    if (!res.ok) return { direct, leads };

    const finalPageUrl = res.url || pageUrl;
    const parsedFinal = new URL(finalPageUrl);
    if (
      parsedFinal.protocol !== 'https:' ||
      !isPublicWebHost(parsedFinal.hostname) ||
      isWatermarkOrStockUrl(finalPageUrl)
    ) {
      return { direct, leads };
    }

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.startsWith('image/')) {
      const mimeType = ct.includes('png')
        ? 'image/png'
        : ct.includes('webp')
          ? 'image/webp'
          : ct.includes('jpeg') || ct.includes('jpg')
            ? 'image/jpeg'
            : null;
      if (mimeType && !isWatermarkOrStockUrl(finalPageUrl)) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length >= 3_000 && buf.length <= 2 * 1024 * 1024) {
          direct.push({
            imageBase64: buf.toString('base64'),
            mimeType,
            imageUrl: finalPageUrl,
            sourcePageUrl: finalPageUrl,
          });
        }
      }
      return { direct, leads };
    }

    if (!ct.includes('html')) return { direct, leads };
    const html = (await res.text()).slice(0, 420_000);
    const extracted = extractImageUrlsFromHtml(html, finalPageUrl);
    for (const imgUrl of extracted) {
      leads.push({ imageUrl: imgUrl, sourcePageUrl: finalPageUrl });
    }
  } catch {
    // skip unresponsive pages
  }
  return { direct, leads };
}

export async function findWebColorImagesForProduct(input: {
  name?: string;
  brand?: string;
  cat?: string;
  coverImage?: GeminiImagePart;
  coverImageUrl?: string;
  existingColors?: Array<{ name: string; hex: string }>;
}): Promise<WebFoundColorImage[]> {
  const ai = await getGeminiClient();
  const productLabel = [input.brand, input.name, input.cat]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' ');

  if (!productLabel && !input.coverImage && !input.coverImageUrl) {
    return [];
  }

  const existingColorNames = new Set(
    (input.existingColors || []).map((c) => c.name.trim().toLowerCase()).filter(Boolean)
  );
  const existingDesc = (input.existingColors || [])
    .map((c) => c.name.trim())
    .filter(Boolean)
    .join(', ');

  // Step 1A: Reverse visual image search using the public product photo URL (Google-Lens-like exact product matching)
  const reverseResult: ReverseImageResult = input.coverImageUrl
    ? await searchYandexReverseImages(input.coverImageUrl)
    : { visualLeads: [], exactSitePages: [], recognizedTitles: [] };

  // Step 1B: Gemini Vision exact-design fingerprinting + reverse-image title synthesis -> search queries
  const queries = await generateColorwaySearchQueries({
    productLabel,
    cat: input.cat,
    existingDesc,
    recognizedTitles: reverseResult.recognizedTitles,
    coverImage: input.coverImage,
  });

  // Step 1C: Fetch exact matching product pages (which often list variant colors) + query image search in parallel
  const [pageExtractions, queryBatches] = await Promise.all([
    Promise.all(
      reverseResult.exactSitePages.slice(0, 3).map((pUrl) => fetchProductPageLeads(pUrl))
    ),
    queries.length > 0
      ? Promise.all([
          ...queries.slice(0, 3).map((q) => searchBingImages(q)),
          searchDuckDuckGoImages(queries[0]),
        ])
      : Promise.resolve([] as ImageSearchLead[][]),
  ]);

  const directCandidates: DownloadedCandidateImage[] = [];
  const imageLeads: ImageSearchLead[] = [];
  const seenImageUrls = new Set<string>();
  const validCoverUrl = isUsableCoverUrl(input.coverImageUrl);
  if (validCoverUrl) seenImageUrls.add(validCoverUrl);

  const pushLead = (lead: ImageSearchLead) => {
    if (!lead.imageUrl || seenImageUrls.has(lead.imageUrl)) return;
    seenImageUrls.add(lead.imageUrl);
    imageLeads.push(lead);
  };

  // Prioritize leads from exact matching site pages first, then visual reverse-search matches
  for (const res of pageExtractions) {
    for (const d of res.direct) directCandidates.push(d);
    for (const lead of res.leads.slice(0, 6)) pushLead(lead);
  }
  for (const vLead of reverseResult.visualLeads.slice(0, 12)) {
    pushLead(vLead);
  }

  // Interleave exact-query search results across Bing & DuckDuckGo
  const maxLen = Math.max(0, ...queryBatches.map((b) => b.length));
  for (let idx = 0; idx < maxLen; idx++) {
    for (const batch of queryBatches) {
      const lead = batch[idx];
      if (lead) pushLead(lead);
      if (imageLeads.length >= 22) break;
    }
    if (imageLeads.length >= 22) break;
  }

  // Optional Fallback Step 1D: Google Search Grounding (for paid keys) if still fewer than 5 leads
  if (imageLeads.length < 5) {
    const searchPrompt = `Search the web for retail, brand, fashion store, or catalog product pages showing this EXACT product design and its available colorways:
Item: "${queries[0] || productLabel || 'fashion item shown in attached photo'}"
Already uploaded color(s): ${existingDesc || 'not specified'}
Include direct product/colorway page URLs.`;

    const searchParts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [{ text: searchPrompt }];
    if (input.coverImage) {
      searchParts.push({
        inlineData: {
          mimeType: input.coverImage.mimeType,
          data: input.coverImage.imageBase64,
        },
      });
    }

    const candidatePageUrls: string[] = [];
    const seenPageUrls = new Set<string>(reverseResult.exactSitePages);
    const addPageUrl = (raw: string) => {
      const clean = raw.trim().replace(/[),.;]+$/, '');
      if (!clean) return;
      try {
        const u = new URL(clean);
        if (u.protocol !== 'https:') return;
        if (!isPublicWebHost(u.hostname)) return;
        if (isWatermarkOrStockUrl(clean)) return;
        if (seenPageUrls.has(clean)) return;
        seenPageUrls.add(clean);
        candidatePageUrls.push(clean);
      } catch {
        // ignore invalid URL
      }
    };

    const fallbackModels = await getModelQueue();
    for (const model of fallbackModels) {
      try {
        const thinkingConfig = getThinkingConfig(model);
        const searchRes = await ai.models.generateContent({
          model,
          contents: { parts: searchParts },
          config: {
            tools: [{ googleSearch: {} }],
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        });
        const chunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(chunks)) {
          for (const chunk of chunks) {
            if (typeof chunk?.web?.uri === 'string') addPageUrl(chunk.web.uri);
          }
        }
        const inlineUrls = (searchRes.text || '').match(/https:\/\/[^\s"'<>]+/g) || [];
        for (const u of inlineUrls) addPageUrl(u);
        break;
      } catch (err) {
        if (!isRetryableModelError(err)) break;
      }
    }

    if (candidatePageUrls.length > 0) {
      const extraPages = await Promise.all(
        candidatePageUrls.slice(0, 5).map((pageUrl) => fetchProductPageLeads(pageUrl))
      );
      for (const res of extraPages) {
        for (const d of res.direct) directCandidates.push(d);
        for (const lead of res.leads.slice(0, 6)) pushLead(lead);
      }
    }
  }

  if (imageLeads.length === 0 && directCandidates.length === 0) {
    return [];
  }

  // Step 2: Download top leads in parallel, excluding duplicates of the exact uploaded bytes
  const fetchedLeads = await Promise.all(
    imageLeads
      .slice(0, 15)
      .map((lead) => fetchCandidateImage(lead.imageUrl, lead.sourcePageUrl))
  );

  const coverBase64Prefix = input.coverImage?.imageBase64.slice(0, 180) || '';
  const candidates: DownloadedCandidateImage[] = [];
  const usedFinalUrls = new Set<string>();
  for (const item of [...directCandidates, ...fetchedLeads]) {
    if (!item || usedFinalUrls.has(item.imageUrl)) continue;
    if (
      coverBase64Prefix &&
      item.imageBase64.slice(0, 180) === coverBase64Prefix &&
      item.imageBase64 === input.coverImage?.imageBase64
    ) {
      continue;
    }
    usedFinalUrls.add(item.imageUrl);
    candidates.push(item);
    if (candidates.length >= 10) break;
  }

  if (candidates.length === 0) {
    return [];
  }

  // Step 3: Strict Google-Lens-grade Gemini Vision audit — ONLY exact same product design
  const auditPrompt = `You are a strict fashion product authenticator & visual matcher (like Google Lens exact-product search).
${input.coverImage ? 'Reference Product photo is shown first. ' : ''}Product title: "${productLabel || 'fashion item'}"${input.cat ? ` (category: ${input.cat})` : ''}.
Already uploaded color(s): ${existingDesc || 'none'}.
Below are ${candidates.length} candidate web photo(s) labeled Candidate 0 through Candidate ${candidates.length - 1}.

For EACH candidate (0 to ${candidates.length - 1}), inspect closely against the Reference Product photo and judge:
1. matchesProduct:
   - Return TRUE ONLY if this candidate shows the EXACT SAME product design/model (matching silhouette/cut, collar/neckline, button/zip placket, pockets, exact embroidery/print/pattern motifs & positions, trim, logos, or exact footwear paneling & sole geometry) — in a different colorway OR a clean studio/hanger view of that exact same item.
   - Return FALSE for generic lookalikes, different designs/brands, different prints/graphics/embroidery, different collar or pocket construction, multi-item banners/collages, website screenshots, blank icons, or size charts — even if they belong to the same garment category.
2. isNewColorway: true if the item in this candidate is a noticeably DIFFERENT colorway than the Reference Product and the already uploaded color(s); false if it is the exact same colorway.
3. watermarkSeverity:
   - "clean": No visible watermark or stamp anywhere.
   - "minor": Acceptable light corner store/brand watermark, small price badge, or faint mark leaving the product clearly visible for admin review.
   - "heavy": Dense tiled/diagonal stock-agency watermarks across the product itself.
4. colorName: Title Case colorway name shown on the item (1-3 words, e.g. "Midnight Black", "Royal Blue", "Burgundy", "Cream White").
5. hex: accurate 6-digit hex color code for the item's main colorway in that candidate photo.`;

  const auditParts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: auditPrompt }];

  if (input.coverImage) {
    auditParts.push({ text: 'Reference Product:' });
    auditParts.push({
      inlineData: {
        mimeType: input.coverImage.mimeType,
        data: input.coverImage.imageBase64,
      },
    });
  }

  candidates.forEach((cand, idx) => {
    auditParts.push({ text: `Candidate ${idx}:` });
    auditParts.push({
      inlineData: {
        mimeType: cand.mimeType,
        data: cand.imageBase64,
      },
    });
  });

  const auditSchema = {
    type: Type.OBJECT,
    properties: {
      candidates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            candidateIndex: { type: Type.INTEGER },
            matchesProduct: { type: Type.BOOLEAN },
            isNewColorway: { type: Type.BOOLEAN },
            watermarkSeverity: {
              type: Type.STRING,
              enum: ['clean', 'minor', 'heavy'],
            },
            colorName: { type: Type.STRING },
            hex: { type: Type.STRING },
          },
          required: [
            'candidateIndex',
            'matchesProduct',
            'isNewColorway',
            'watermarkSeverity',
            'colorName',
            'hex',
          ],
        },
      },
    },
    required: ['candidates'],
  };

  const auditText = await generateStructuredJson(auditParts, auditSchema, {
    preferFast: true,
  });
  const parsedAudit = JSON.parse(auditText) as {
    candidates?: Array<{
      candidateIndex?: number;
      matchesProduct?: boolean;
      isNewColorway?: boolean;
      watermarkSeverity?: 'clean' | 'minor' | 'heavy';
      colorName?: string;
      hex?: string;
    }>;
  };

  const scored: Array<WebFoundColorImage & { priority: number }> = [];

  for (const verdict of parsedAudit.candidates || []) {
    if (!verdict.matchesProduct || verdict.watermarkSeverity === 'heavy') continue;
    const idx =
      typeof verdict.candidateIndex === 'number'
        ? Math.round(verdict.candidateIndex)
        : -1;
    if (idx < 0 || idx >= candidates.length) continue;

    const cleanName = String(verdict.colorName || '')
      .replace(/["'<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!cleanName) continue;

    const cand = candidates[idx];
    const isNew =
      Boolean(verdict.isNewColorway) &&
      !existingColorNames.has(cleanName.toLowerCase());
    const cleanScore = verdict.watermarkSeverity === 'clean' ? 2 : 0;
    const newScore = isNew ? 1 : 0;

    scored.push({
      name: cleanName,
      hex: normalizeHexColor(verdict.hex),
      imageUrl: cand.imageUrl,
      sourcePageUrl: cand.sourcePageUrl,
      watermarkStatus: verdict.watermarkSeverity === 'minor' ? 'minor' : 'clean',
      priority: cleanScore + newScore,
    });
  }

  // Prioritize clean + different colorways first, then clean same-color angles, then minor-watermark
  scored.sort((a, b) => b.priority - a.priority);

  const out: WebFoundColorImage[] = [];
  const seenColorNames = new Set<string>();
  for (const item of scored) {
    const key = item.name.toLowerCase();
    if (seenColorNames.has(key)) continue;
    seenColorNames.add(key);
    out.push({
      name: item.name,
      hex: item.hex,
      imageUrl: item.imageUrl,
      sourcePageUrl: item.sourcePageUrl,
      watermarkStatus: item.watermarkStatus,
    });
    if (out.length >= 6) break;
  }

  return out;
}

export async function removeWatermarkWithAi(
  image: GeminiImagePart
): Promise<{
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}> {
  const ai = await getGeminiClient();
  const prompt =
    'Remove any watermarks, corner logos, text stamps, and promotional badges from this product photo while preserving the exact product design, colors, textures, background, and lighting naturally.';

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: image.mimeType,
              data: image.imageBase64,
            },
          },
          { text: prompt },
        ],
      },
    });

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.thought) continue;
      if (part.inlineData?.data) {
        const mimeRaw = (part.inlineData.mimeType || 'image/png').toLowerCase();
        const mimeType: 'image/jpeg' | 'image/png' | 'image/webp' = mimeRaw.includes('webp')
          ? 'image/webp'
          : mimeRaw.includes('jpeg') || mimeRaw.includes('jpg')
            ? 'image/jpeg'
            : 'image/png';
        return {
          imageBase64: part.inlineData.data,
          mimeType,
        };
      }
    }

    throw new Error('AI image editor did not return a cleaned image.');
  } catch (err) {
    const status = getErrorStatus(err);
    const msg = err instanceof Error ? err.message : String(err || '');
    if (
      status === 400 ||
      status === 403 ||
      status === 404 ||
      status === 429 ||
      msg.includes('PERMISSION_DENIED') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('API_KEY_INVALID') ||
      msg.includes('NOT_FOUND')
    ) {
      throw new Error(
        'AI watermark removal requires a paid GEMINI_API_KEY in Settings -> Secrets. You can still approve this photo as-is or upload another.'
      );
    }
    throw err;
  }
}
