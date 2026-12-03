import { GoogleGenAI, Type } from '@google/genai';
import { sanitizeCategoryName } from '../src/shared/types.js';

export interface SynthesizeProductInput {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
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
}

const FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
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

export async function synthesizeProductFromImage(
  input: SynthesizeProductInput
): Promise<SynthesizeProductResult> {
  const ai = getGeminiClient();
  const preferredModel = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const modelQueue = Array.from(new Set([preferredModel, ...FALLBACK_MODELS]));

  const cats = input.categories
    .slice(0, 50)
    .map((c) => sanitizeCategoryName(c))
    .filter(Boolean);
  const known = input.brands.slice(0, 100).map(String).filter(Boolean);

  const prompt = `You are a product copywriter for a clothing and accessories store. Look at the product photo and fill in the listing.
Rules:
- name: a refined, appealing product title (max 8 words). No brand in the title unless it is clearly visible on the item.
- short_name: a crisp short label for product cards, 2 to 4 words and at most 28 characters (no brand unless essential).
- brand: only if a logo or label is clearly visible; otherwise an empty string. If it matches one of these known brands, use that exact spelling: ${known.join(', ') || '(none)'}.
- category: pick the best fit from the store's current categories (${cats.join(', ') || 'Women, Men, Kids, Accessories'}). If nothing in that list fits the item well, return a new short category name (1 to 2 words, singular, Title Case, like "Hoodie" or "Wrist Watch").
- description: a crisp promotional blurb of 10 to 20 words, in this tone: ${input.tone || 'warm and confident'}. Plain text, no emojis, no hype claims you cannot see in the photo.
- base_price: your estimate of the raw cost / market value as a number in ${input.currency || 'NGN'}. It is only a starting point for the owner to review.
- size_type: "clothing", "shoes" or "none". sizes: sensible default sizes for that type (empty array for none).`;

  const requestConfig = {
    responseMimeType: 'application/json',
    responseSchema: {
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
      ],
    },
  };

  const contents = {
    parts: [
      { text: prompt },
      {
        inlineData: {
          mimeType: input.mimeType,
          data: input.imageBase64,
        },
      },
    ],
  };

  let responseText = '';
  let lastError: unknown = null;

  for (let i = 0; i < modelQueue.length; i++) {
    const model = modelQueue[i];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: requestConfig,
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
  };
}
