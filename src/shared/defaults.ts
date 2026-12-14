import {
  getImageUrl,
  type ActiveSeasonalThemeId,
  type BannerSlide,
  type Category,
  type CurrencyCode,
  type ExpenseCategory,
  type ItemRequestSettings,
  type OrderStatus,
  type Product,
  type SeasonalSchedule,
  type SeasonalSettings,
  type SizeType,
  type SocialLinks,
  type StorePublicSettings,
  type WelcomeModalSettings,
} from './types.js';

export const DEFAULT_CATEGORIES: Category[] = ['Women', 'Men', 'Kids', 'Accessories'];

// Backwards alias for any remaining imports during refactoring
export const CATEGORIES: Category[] = DEFAULT_CATEGORIES;

export const CLOTHING_SIZE_OPTIONS = ['M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL'] as const;

export const SIZE_TYPE_DEFAULTS = {
  clothing: ['M', 'L', 'XL', 'XXL', 'XXXL'],
  shoes: ['38', '39', '40', '41', '42', '43', '44', '45', '46'],
  none: [] as string[],
};

const US_TO_NG_SHOE: Record<string, string> = {
  '5': '38',
  '5.5': '38',
  '6': '39',
  '6.5': '39',
  '7': '40',
  '7.5': '40',
  '8': '41',
  '8.5': '42',
  '9': '42',
  '9.5': '43',
  '10': '43',
  '10.5': '44',
  '11': '44',
  '11.5': '45',
  '12': '45',
  '12.5': '46',
  '13': '46',
  '13.5': '47',
  '14': '47',
};

const UK_TO_NG_SHOE: Record<string, string> = {
  '5': '38',
  '5.5': '39',
  '6': '40',
  '6.5': '40',
  '7': '41',
  '7.5': '42',
  '8': '42',
  '8.5': '43',
  '9': '43',
  '9.5': '44',
  '10': '44',
  '10.5': '45',
  '11': '45',
  '11.5': '46',
  '12': '46',
  '13': '47',
};

const US_DRESS_TO_LETTER: Record<string, string> = {
  '0': 'M',
  '2': 'M',
  '4': 'M',
  '6': 'M',
  '8': 'M',
  '10': 'M',
  '12': 'L',
  '14': 'XL',
  '16': 'XXL',
  '18': 'XXXL',
  '20': 'XXXXL',
};

function normalizeClothingLetterSize(val: string): string {
  const upper = val.replace(/\s+/g, '').toUpperCase();
  if (upper === 'XXS' || upper === 'XS' || upper === 'S') {
    return '';
  }
  if (upper === '2XL') return 'XXL';
  if (upper === '3XL') return 'XXXL';
  if (upper === '4XL') return 'XXXXL';
  if (/^(?:[5-9]XL|\d{2}XL|X{5,}L)$/.test(upper)) {
    return 'XXXXL';
  }
  if (/^(?:M|L|XL|XXL|XXXL|XXXXL)$/.test(upper)) {
    return upper;
  }
  return val;
}

function convertSingleToNigerianSize(raw: string, sizeType?: SizeType): string {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';

  const usMatch = s.match(/^(?:US|U\.S\.?)\s+(.+)$/i);
  if (usMatch) {
    const val = usMatch[1].trim();
    if (sizeType === 'clothing' && US_DRESS_TO_LETTER[val]) {
      return US_DRESS_TO_LETTER[val];
    }
    if ((sizeType === 'shoes' || sizeType !== 'clothing') && US_TO_NG_SHOE[val]) {
      return US_TO_NG_SHOE[val];
    }
    const upper = val.toUpperCase();
    return sizeType === 'clothing' ? normalizeClothingLetterSize(upper) : upper;
  }

  const ukMatch = s.match(/^(?:UK|U\.K\.?)\s+(.+)$/i);
  if (ukMatch) {
    const val = ukMatch[1].trim();
    if ((sizeType === 'shoes' || UK_TO_NG_SHOE[val]) && UK_TO_NG_SHOE[val]) {
      return UK_TO_NG_SHOE[val];
    }
    const upper = val.toUpperCase();
    return sizeType === 'clothing' ? normalizeClothingLetterSize(upper) : upper;
  }

  const euMatch = s.match(/^(?:EU|EUR|NG)\s+(\d{2}(?:\.\d)?)$/i);
  if (euMatch) {
    return euMatch[1].replace(/\.0$/, '');
  }

  if (sizeType === 'clothing') {
    return normalizeClothingLetterSize(s);
  }

  return s;
}

export function normalizeNigerianSizes(
  rawSizes: unknown,
  sizeType?: SizeType
): { sizes: string[]; changed: boolean } {
  if (sizeType === 'none') {
    const hadItems = Array.isArray(rawSizes) && rawSizes.length > 0;
    return { sizes: [], changed: hadItems };
  }
  if (!Array.isArray(rawSizes)) {
    return { sizes: [], changed: false };
  }

  const seen = new Set<string>();
  const out: string[] = [];
  let changed = false;

  for (const item of rawSizes) {
    const orig = String(item || '').trim();
    if (!orig) {
      changed = true;
      continue;
    }
    const mapped = convertSingleToNigerianSize(orig, sizeType);
    if (!mapped) {
      changed = true;
      continue;
    }
    if (mapped !== orig) {
      changed = true;
    }
    const key = mapped.toLowerCase();
    if (seen.has(key)) {
      changed = true;
      continue;
    }
    seen.add(key);
    out.push(mapped);
  }

  return { sizes: out, changed };
}

export function fillMissingCategoryImages(
  products: Array<Pick<Product, 'cat' | 'images' | 'status'>>,
  categories: string[],
  existingCatImages: Record<string, string> | undefined
): { catImages: Record<string, string>; changed: boolean } {
  const nextCatImages: Record<string, string> = { ...(existingCatImages || {}) };
  let changed = false;

  const allCats = new Set<string>(categories.filter(Boolean));
  for (const p of products) {
    if (p.cat) allCats.add(p.cat);
  }

  for (const cat of allCats) {
    const currentKey = Object.keys(nextCatImages).find(
      (k) => k.toLowerCase() === cat.toLowerCase()
    );
    const existingUrl = currentKey ? nextCatImages[currentKey]?.trim() : '';
    if (existingUrl) {
      if (currentKey && currentKey !== cat && !nextCatImages[cat]) {
        nextCatImages[cat] = existingUrl;
        changed = true;
      }
      continue;
    }

    const publishedMatch = products.find(
      (p) =>
        p.status !== 'draft' &&
        p.cat.toLowerCase() === cat.toLowerCase() &&
        Boolean(getImageUrl(p.images?.[0]))
    );
    const anyMatch =
      publishedMatch ||
      products.find(
        (p) =>
          p.cat.toLowerCase() === cat.toLowerCase() &&
          Boolean(getImageUrl(p.images?.[0]))
      );
    const imgUrl = anyMatch ? getImageUrl(anyMatch.images?.[0]) : '';
    if (imgUrl) {
      nextCatImages[cat] = imgUrl;
      changed = true;
    }
  }

  return { catImages: nextCatImages, changed };
}

export function slugifyProductName(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * Sizes come strictly from each product's own sizes array or explicit sizeType,
 * never inferred from category names.
 */
export function getProductSizes(product: {
  cat?: Category;
  sizes?: string[] | null;
  sizeType?: 'clothing' | 'shoes' | 'none';
}): string[] {
  if (product.sizeType === 'none') {
    return [];
  }
  if (Array.isArray(product.sizes)) {
    return normalizeNigerianSizes(product.sizes, product.sizeType).sizes;
  }
  if (product.sizeType === 'shoes') {
    return SIZE_TYPE_DEFAULTS.shoes;
  }
  if (product.sizeType === 'clothing') {
    return SIZE_TYPE_DEFAULTS.clothing;
  }
  return [];
}

export const ORDER_STATUSES: OrderStatus[] = [
  'New',
  'Paid',
  'Packed',
  'Delivered',
  'Cancelled',
];

export const MANUAL_PAYMENT_METHODS = [
  'Cash',
  'Bank transfer',
  'Card',
  'Mobile money',
  'Korapay',
  'Pending (WhatsApp)',
  'Other',
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Stock purchase',
  'Rent',
  'Delivery',
  'Marketing',
  'Other',
];

export const SUPPORTED_CURRENCIES: CurrencyCode[] = [
  'NGN',
  'USD',
  'GHS',
  'KES',
  'ZAR',
  'GBP',
];

// Generated editorial fashion photography assets (served via Vite & copied into dist/src/assets)
export const EDITORIAL_IMAGES = {
  womenDress: '/src/assets/images/women_wrap_dress_1796103452503.jpg',
  womenLinen: '/src/assets/images/women_linen_look_1796103451680.jpg',
  menOxford: '/src/assets/images/men_oxford_chinos_1796103452053.jpg',
  menDenim: '/src/assets/images/men_denim_jacket_1796103451425.jpg',
  kidsPlayday: '/src/assets/images/kids_playday_wear_1796103454298.jpg',
  accessories: '/src/assets/images/accessories_flatlay_1796103451349.jpg',
} as const;

export const CATEGORY_PATTERNS: Record<string, string> = {
  Women:
    'radial-gradient(circle,rgba(255,255,255,.2) 0 3px,transparent 4px) 0 0/22px 22px,#8E2A5B',
  Men: 'repeating-linear-gradient(90deg,rgba(255,255,255,.16) 0 1px,transparent 1px 10px),#1F3B73',
  Kids: 'linear-gradient(90deg,rgba(255,255,255,.35) 50%,transparent 50%) 0 0/30px 30px,linear-gradient(rgba(255,255,255,.35) 50%,transparent 50%) 0 0/30px 30px,#E5A21F',
  Accessories:
    'repeating-linear-gradient(45deg,rgba(255,255,255,.14) 0 2px,transparent 2px 11px),#8A5A2A',
};

const FALLBACK_PATTERNS = [
  'repeating-linear-gradient(0deg,rgba(255,255,255,.14) 0 2px,transparent 2px 12px),#2F6F5E',
  'radial-gradient(circle,rgba(255,255,255,.18) 0 2px,transparent 3px) 0 0/18px 18px,#6B3FA0',
  'repeating-linear-gradient(135deg,rgba(255,255,255,.12) 0 3px,transparent 3px 14px),#B4472B',
  'linear-gradient(90deg,rgba(255,255,255,.2) 50%,transparent 50%) 0 0/24px 24px,#3A6E8F',
  'repeating-linear-gradient(60deg,rgba(255,255,255,.12) 0 2px,transparent 2px 10px),#7A6A2A',
];

export function getCategoryPattern(category: string): string {
  const key = String(category || '').trim();
  if (CATEGORY_PATTERNS[key]) {
    return CATEGORY_PATTERNS[key];
  }
  let sum = 0;
  for (let i = 0; i < key.length; i++) {
    sum += key.charCodeAt(i);
  }
  return FALLBACK_PATTERNS[sum % FALLBACK_PATTERNS.length];
}

export const DEFAULT_SLIDES: BannerSlide[] = [
  {
    c: 'Women',
    t: 'Dresses made to turn heads.',
    d: 'Evening, work and weekend pieces for her.',
    btn: 'Shop women',
    to: 'Women',
    img: EDITORIAL_IMAGES.womenDress,
  },
  {
    c: 'Men',
    t: 'Sharp from shirt to shoes.',
    d: 'Shirts, chinos and jackets cut for every day.',
    btn: 'Shop men',
    to: 'Men',
    img: EDITORIAL_IMAGES.menOxford,
  },
  {
    c: 'Kids',
    t: 'Color for every playground.',
    d: 'Comfortable, hard-wearing clothes for children.',
    btn: 'Shop kids',
    to: 'Kids',
    img: EDITORIAL_IMAGES.kidsPlayday,
  },
  {
    c: 'Accessories',
    t: 'The finishing touch.',
    d: 'Bags, jewelry, belts and more.',
    btn: 'Shop accessories',
    to: 'Accessories',
    img: EDITORIAL_IMAGES.accessories,
  },
];

export const DEFAULT_AI_TONE =
  'Warm, confident and stylish. Speak to everyday shoppers; no hype or slang.';

export const DEFAULT_WELCOME_MODAL: WelcomeModalSettings = {
  enabled: true,
  title: 'Welcome to Silv Wears',
  message:
    'Everyday clothing and accessories for women, men and kids. Browse the collection, choose your size and pay online with Korapay or order via WhatsApp.',
  buttonText: 'Start shopping',
  image: '',
};

export const DEFAULT_ITEM_REQUEST: ItemRequestSettings = {
  enabled: true,
  title: "Can't find what you're looking for?",
  message:
    "Didn't see the exact item, size, or color you want? Send us a message immediately and we'll help you check stock or source it.",
  buttonText: 'Message us immediately',
  prefillMessage:
    "Hi Silv Wears, I couldn't find what I'm looking for in the store. Can you help me check?",
};

export const DEFAULT_SOCIAL_LINKS: SocialLinks = {
  facebook: '',
  instagram: '',
  tiktok: '',
  x: '',
};

export const DEFAULT_SEASONAL_SCHEDULES: Record<
  ActiveSeasonalThemeId,
  SeasonalSchedule
> = {
  christmas: { startDate: '12-01', endDate: '12-28' },
  new_year: { startDate: '12-29', endDate: '01-05' },
  valentine: { startDate: '02-07', endDate: '02-15' },
  easter: { startDate: '04-01', endDate: '04-12' },
  eid: { startDate: '03-20', endDate: '03-25' },
  halloween: { startDate: '10-20', endDate: '11-01' },
  black_friday: { startDate: '11-20', endDate: '11-30' },
  independence_day: { startDate: '09-25', endDate: '10-03' },
};

export const DEFAULT_SEASONAL_SETTINGS: SeasonalSettings = {
  mode: 'off',
  theme: 'christmas',
  fallingEffect: true,
  decorButtons: true,
  decorImages: true,
  decorHeaderFooter: true,
  intensity: 'medium',
  schedules: DEFAULT_SEASONAL_SCHEDULES,
};

export const DEFAULT_STORE_ADDRESS =
  'Oluwole, along Saki Road,\nIseyin, Oyo State';
export const DEFAULT_DELIVERY_NOTE = 'Delivery nationwide';
export const DEFAULT_MAP_URL =
  'https://www.google.com/maps/search/?api=1&query=Oluwole+Saki+Road+Iseyin+Oyo+State';

export const DEFAULT_SETTINGS: StorePublicSettings = {
  storeName: 'Silv Wears',
  currency: 'NGN',
  categories: DEFAULT_CATEGORIES,
  whatsappEnabled: true,
  whatsappNumber: '2348000000000',
  storeAddress: DEFAULT_STORE_ADDRESS,
  deliveryNote: DEFAULT_DELIVERY_NOTE,
  mapUrl: DEFAULT_MAP_URL,
  showMapLink: true,
  korapayEnabled: true,
  korapayMode: 'test',
  korapayPublicKey: '',
  lowStockThreshold: 3,
  defaultMarkupPercent: 50,
  aiTone: DEFAULT_AI_TONE,
  knownBrands: [],
  aboutBgImage: '',
  welcomeModal: DEFAULT_WELCOME_MODAL,
  itemRequest: DEFAULT_ITEM_REQUEST,
  social: DEFAULT_SOCIAL_LINKS,
  slides: DEFAULT_SLIDES,
  catImages: {
    Women: EDITORIAL_IMAGES.womenLinen,
    Men: EDITORIAL_IMAGES.menDenim,
    Kids: EDITORIAL_IMAGES.kidsPlayday,
    Accessories: EDITORIAL_IMAGES.accessories,
  },
  seasonal: DEFAULT_SEASONAL_SETTINGS,
  updatedAt: Date.now(),
};

const SEED_RAW: Array<{
  id: string;
  name: string;
  cat: Category;
  price: number;
  cost: number;
  stock: number;
  sizeType: 'clothing' | 'shoes' | 'none';
  img: string;
}> = [
  { id: 'sw-1', name: 'Wrap midi dress', cat: 'Women', price: 48000, cost: 28000, stock: 12, sizeType: 'clothing', img: EDITORIAL_IMAGES.womenDress },
  { id: 'sw-2', name: 'Oxford shirt', cat: 'Men', price: 36000, cost: 20000, stock: 15, sizeType: 'clothing', img: EDITORIAL_IMAGES.menOxford },
  { id: 'sw-3', name: 'Play-day set', cat: 'Kids', price: 24000, cost: 13000, stock: 18, sizeType: 'clothing', img: EDITORIAL_IMAGES.kidsPlayday },
  { id: 'sw-4', name: 'Silver chain necklace', cat: 'Accessories', price: 22000, cost: 11000, stock: 20, sizeType: 'none', img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-5', name: 'Linen blouse', cat: 'Women', price: 32000, cost: 18000, stock: 10, sizeType: 'clothing', img: EDITORIAL_IMAGES.womenLinen },
  { id: 'sw-6', name: 'Tailored chinos', cat: 'Men', price: 42000, cost: 24000, stock: 9, sizeType: 'clothing', img: EDITORIAL_IMAGES.menOxford },
  { id: 'sw-7', name: 'Hooded sweatshirt', cat: 'Kids', price: 28000, cost: 15000, stock: 14, sizeType: 'clothing', img: EDITORIAL_IMAGES.kidsPlayday },
  { id: 'sw-8', name: 'Leather belt', cat: 'Accessories', price: 20000, cost: 10000, stock: 16, sizeType: 'none', img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-9', name: 'High-waist trousers', cat: 'Women', price: 40000, cost: 22000, stock: 11, sizeType: 'clothing', img: EDITORIAL_IMAGES.womenLinen },
  { id: 'sw-10', name: 'Denim jacket', cat: 'Men', price: 58000, cost: 34000, stock: 6, sizeType: 'clothing', img: EDITORIAL_IMAGES.menDenim },
  { id: 'sw-11', name: 'School shirt', cat: 'Kids', price: 14000, cost: 7500, stock: 25, sizeType: 'clothing', img: EDITORIAL_IMAGES.kidsPlayday },
  { id: 'sw-12', name: 'Canvas tote', cat: 'Accessories', price: 16000, cost: 8000, stock: 22, sizeType: 'none', img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-13', name: 'Pleated skirt', cat: 'Women', price: 38000, cost: 21000, stock: 8, sizeType: 'clothing', img: EDITORIAL_IMAGES.womenDress },
  { id: 'sw-14', name: 'Polo shirt', cat: 'Men', price: 24000, cost: 13000, stock: 19, sizeType: 'clothing', img: EDITORIAL_IMAGES.menOxford },
  { id: 'sw-15', name: 'Denim dungarees', cat: 'Kids', price: 30000, cost: 16500, stock: 10, sizeType: 'clothing', img: EDITORIAL_IMAGES.kidsPlayday },
  { id: 'sw-16', name: 'Silk scarf', cat: 'Accessories', price: 19000, cost: 9500, stock: 14, sizeType: 'none', img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-17', name: 'Satin camisole', cat: 'Women', price: 26000, cost: 14000, stock: 12, sizeType: 'clothing', img: EDITORIAL_IMAGES.womenLinen },
  { id: 'sw-18', name: 'Heavy cotton tee', cat: 'Men', price: 18000, cost: 9000, stock: 30, sizeType: 'clothing', img: EDITORIAL_IMAGES.menDenim },
  { id: 'sw-19', name: 'Knit beanie', cat: 'Accessories', price: 12000, cost: 6000, stock: 15, sizeType: 'none', img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-20', name: 'Sunglasses', cat: 'Accessories', price: 15000, cost: 7000, stock: 17, sizeType: 'none', img: EDITORIAL_IMAGES.accessories },
];

export function buildSeedProducts(now: number = Date.now()): Product[] {
  return SEED_RAW.map((item, idx) => ({
    id: item.id,
    name: item.name,
    cat: item.cat,
    priceCents: item.price * 100,
    costCents: item.cost * 100,
    stockQty: item.stock,
    outOfStock: false,
    images: [item.img],
    description: '',
    sizeType: item.sizeType,
    ...(item.sizeType !== 'none' ? { sizes: SIZE_TYPE_DEFAULTS[item.sizeType] } : {}),
    sortOrder: idx,
    createdAt: now - (SEED_RAW.length - idx) * 1000,
    updatedAt: now,
  }));
}
