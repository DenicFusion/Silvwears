import { GoogleGenAI, Type } from '@google/genai';
import { normalizeHexColor, sanitizeCategoryName } from '../src/shared/types.js';

export interface GeminiImagePart {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface DetectedColorFromAi {
  name: string;
  hex: string;
  imageIndex: number | null;
}

export interface SynthesizeProductInput {
  imageBase64?: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  images?: GeminiImagePart[];
  brands: string[];
  categories: string[];
  tone: string;
  currency: string;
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

const FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set on the server.');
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
  responseSchema: Record<string, unknown>
): Promise<string> {
  const ai = getGeminiClient();
  const preferredModel = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
  const modelQueue = Array.from(new Set([preferredModel, ...FALLBACK_MODELS]));

  let responseText = '';
  let lastError: unknown = null;

  for (let i = 0; i < modelQueue.length; i++) {
    const model = modelQueue[i];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            responseMimeType: 'application/json',
            responseSchema,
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
          await sleep(600);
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
- size_type: "clothing", "shoes" or "none". sizes: sensible default sizes for that type (empty array for none).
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
  const responseText = await generateStructuredJson(parts, responseSchema);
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
    sizes: Array.isArray(parsed.sizes)
      ? parsed.sizes.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
      : [],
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
