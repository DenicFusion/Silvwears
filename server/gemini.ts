import { GoogleGenAI, Type } from '@google/genai';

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
  brand: string;
  category: string;
  description: string;
  base_price: number;
  size_type: 'clothing' | 'shoes' | 'none';
  sizes: string[];
}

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

export async function synthesizeProductFromImage(
  input: SynthesizeProductInput
): Promise<SynthesizeProductResult> {
  const ai = getGeminiClient();
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';

  const cats = input.categories.slice(0, 30).map(String).filter(Boolean);
  const known = input.brands.slice(0, 100).map(String).filter(Boolean);

  const prompt = `You are a product copywriter for a clothing and accessories store. Look at the product photo and fill in the listing.
Rules:
- name: a refined, appealing product title (max 8 words). No brand in the title unless it is clearly visible on the item.
- brand: only if a logo or label is clearly visible; otherwise an empty string. If it matches one of these known brands, use that exact spelling: ${known.join(', ') || '(none)'}.
- category: the best fit from this list: ${cats.join(', ') || 'Women, Men, Kids, Accessories'}.
- description: persuasive, 80 to 100 words, in this tone: ${input.tone || 'warm and confident'}. Plain text, no emojis, no hype claims you cannot see in the photo.
- base_price: your estimate of the raw cost / market value as a number in ${input.currency || 'NGN'}. It is only a starting point for the owner to review.
- size_type: "clothing", "shoes" or "none". sizes: sensible default sizes for that type (empty array for none).`;

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: [
        { text: prompt },
        {
          inlineData: {
            mimeType: input.mimeType,
            data: input.imageBase64,
          },
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          brand: { type: Type.STRING },
          category: cats.length
            ? { type: Type.STRING, enum: cats }
            : { type: Type.STRING },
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
          'brand',
          'category',
          'description',
          'base_price',
          'size_type',
          'sizes',
        ],
      },
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Empty response from Gemini. Please try again.');
  }

  const parsed = JSON.parse(text) as Partial<SynthesizeProductResult>;
  const sizeType =
    parsed.size_type === 'clothing' ||
    parsed.size_type === 'shoes' ||
    parsed.size_type === 'none'
      ? parsed.size_type
      : 'none';

  return {
    name: String(parsed.name || '').trim().slice(0, 120),
    brand: String(parsed.brand || '').trim().slice(0, 80),
    category: String(parsed.category || cats[0] || 'Women').trim(),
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
