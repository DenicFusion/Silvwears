import type {
  BannerSlide,
  Category,
  CurrencyCode,
  ExpenseCategory,
  OrderStatus,
  Product,
  SocialLinks,
  StorePublicSettings,
  WelcomeModalSettings,
} from './types.js';

export const CATEGORIES: Category[] = ['Women', 'Men', 'Kids', 'Accessories'];

export const DEFAULT_CATEGORY_SIZES: Record<Category, string[]> = {
  Women: ['XS', 'S', 'M', 'L', 'XL'],
  Men: ['S', 'M', 'L', 'XL', 'XXL'],
  Kids: ['2-3y', '4-5y', '6-7y', '8-9y', '10-11y'],
  Accessories: [],
};

export const SIZE_TYPE_DEFAULTS = {
  clothing: ['XS', 'S', 'M', 'L', 'XL'],
  shoes: ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45'],
  none: [] as string[],
};

export function slugifyProductName(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function getProductSizes(product: {
  cat: Category;
  sizes?: string[] | null;
  sizeType?: 'clothing' | 'shoes' | 'none';
}): string[] {
  if (Array.isArray(product.sizes)) {
    return product.sizes.map((s) => s.trim()).filter(Boolean);
  }
  if (product.sizeType === 'none') {
    return [];
  }
  if (product.sizeType === 'shoes') {
    return SIZE_TYPE_DEFAULTS.shoes;
  }
  return DEFAULT_CATEGORY_SIZES[product.cat] ?? [];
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

export const CATEGORY_PATTERNS: Record<Category, string> = {
  Women:
    'radial-gradient(circle,rgba(255,255,255,.2) 0 3px,transparent 4px) 0 0/22px 22px,#8E2A5B',
  Men: 'repeating-linear-gradient(90deg,rgba(255,255,255,.16) 0 1px,transparent 1px 10px),#1F3B73',
  Kids: 'linear-gradient(90deg,rgba(255,255,255,.35) 50%,transparent 50%) 0 0/30px 30px,linear-gradient(rgba(255,255,255,.35) 50%,transparent 50%) 0 0/30px 30px,#E5A21F',
  Accessories:
    'repeating-linear-gradient(45deg,rgba(255,255,255,.14) 0 2px,transparent 2px 11px),#8A5A2A',
};

export const DEFAULT_SLIDES: BannerSlide[] = [
  {
    c: 'Women',
    t: 'Dresses made to turn heads.',
    d: 'Evening, work and weekend pieces for her.',
    img: EDITORIAL_IMAGES.womenDress,
  },
  {
    c: 'Men',
    t: 'Sharp from shirt to shoes.',
    d: 'Shirts, chinos and jackets cut for every day.',
    img: EDITORIAL_IMAGES.menOxford,
  },
  {
    c: 'Kids',
    t: 'Color for every playground.',
    d: 'Comfortable, hard-wearing clothes for children.',
    img: EDITORIAL_IMAGES.kidsPlayday,
  },
  {
    c: 'Accessories',
    t: 'The finishing touch.',
    d: 'Bags, jewelry, belts and more.',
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

export const DEFAULT_SOCIAL_LINKS: SocialLinks = {
  facebook: '',
  instagram: '',
  tiktok: '',
  x: '',
};

export const DEFAULT_SETTINGS: StorePublicSettings = {
  storeName: 'Silv Wears',
  currency: 'NGN',
  whatsappEnabled: true,
  whatsappNumber: '2348000000000',
  korapayEnabled: true,
  korapayMode: 'test',
  korapayPublicKey: '',
  lowStockThreshold: 3,
  defaultMarkupPercent: 50,
  aiTone: DEFAULT_AI_TONE,
  knownBrands: [],
  aboutBgImage: '',
  welcomeModal: DEFAULT_WELCOME_MODAL,
  social: DEFAULT_SOCIAL_LINKS,
  slides: DEFAULT_SLIDES,
  catImages: {
    Women: EDITORIAL_IMAGES.womenLinen,
    Men: EDITORIAL_IMAGES.menDenim,
    Kids: EDITORIAL_IMAGES.kidsPlayday,
    Accessories: EDITORIAL_IMAGES.accessories,
  },
  updatedAt: Date.now(),
};

const SEED_RAW: Array<{
  id: string;
  name: string;
  cat: Category;
  price: number;
  cost: number;
  stock: number;
  img: string;
}> = [
  { id: 'sw-1', name: 'Wrap midi dress', cat: 'Women', price: 48000, cost: 28000, stock: 12, img: EDITORIAL_IMAGES.womenDress },
  { id: 'sw-2', name: 'Oxford shirt', cat: 'Men', price: 36000, cost: 20000, stock: 15, img: EDITORIAL_IMAGES.menOxford },
  { id: 'sw-3', name: 'Play-day set', cat: 'Kids', price: 24000, cost: 13000, stock: 18, img: EDITORIAL_IMAGES.kidsPlayday },
  { id: 'sw-4', name: 'Silver chain necklace', cat: 'Accessories', price: 22000, cost: 11000, stock: 20, img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-5', name: 'Linen blouse', cat: 'Women', price: 32000, cost: 18000, stock: 10, img: EDITORIAL_IMAGES.womenLinen },
  { id: 'sw-6', name: 'Tailored chinos', cat: 'Men', price: 42000, cost: 24000, stock: 9, img: EDITORIAL_IMAGES.menOxford },
  { id: 'sw-7', name: 'Hooded sweatshirt', cat: 'Kids', price: 28000, cost: 15000, stock: 14, img: EDITORIAL_IMAGES.kidsPlayday },
  { id: 'sw-8', name: 'Leather belt', cat: 'Accessories', price: 20000, cost: 10000, stock: 16, img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-9', name: 'High-waist trousers', cat: 'Women', price: 40000, cost: 22000, stock: 11, img: EDITORIAL_IMAGES.womenLinen },
  { id: 'sw-10', name: 'Denim jacket', cat: 'Men', price: 58000, cost: 34000, stock: 6, img: EDITORIAL_IMAGES.menDenim },
  { id: 'sw-11', name: 'School shirt', cat: 'Kids', price: 14000, cost: 7500, stock: 25, img: EDITORIAL_IMAGES.kidsPlayday },
  { id: 'sw-12', name: 'Canvas tote', cat: 'Accessories', price: 16000, cost: 8000, stock: 22, img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-13', name: 'Pleated skirt', cat: 'Women', price: 38000, cost: 21000, stock: 8, img: EDITORIAL_IMAGES.womenDress },
  { id: 'sw-14', name: 'Polo shirt', cat: 'Men', price: 24000, cost: 13000, stock: 19, img: EDITORIAL_IMAGES.menOxford },
  { id: 'sw-15', name: 'Denim dungarees', cat: 'Kids', price: 30000, cost: 16500, stock: 10, img: EDITORIAL_IMAGES.kidsPlayday },
  { id: 'sw-16', name: 'Silk scarf', cat: 'Accessories', price: 19000, cost: 9500, stock: 14, img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-17', name: 'Satin camisole', cat: 'Women', price: 26000, cost: 14000, stock: 12, img: EDITORIAL_IMAGES.womenLinen },
  { id: 'sw-18', name: 'Heavy cotton tee', cat: 'Men', price: 18000, cost: 9000, stock: 30, img: EDITORIAL_IMAGES.menDenim },
  { id: 'sw-19', name: 'Knit beanie', cat: 'Accessories', price: 12000, cost: 6000, stock: 15, img: EDITORIAL_IMAGES.accessories },
  { id: 'sw-20', name: 'Sunglasses', cat: 'Accessories', price: 15000, cost: 7000, stock: 17, img: EDITORIAL_IMAGES.accessories },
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
    sortOrder: idx,
    createdAt: now - (SEED_RAW.length - idx) * 1000,
    updatedAt: now,
  }));
}
