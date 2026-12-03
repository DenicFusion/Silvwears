export type Category = 'Women' | 'Men' | 'Kids' | 'Accessories';

export type OrderStatus = 'New' | 'Paid' | 'Packed' | 'Delivered' | 'Cancelled';

export type ExpenseCategory =
  | 'Stock purchase'
  | 'Rent'
  | 'Delivery'
  | 'Marketing'
  | 'Other';

export type CurrencyCode = 'NGN' | 'USD' | 'GHS' | 'KES' | 'ZAR' | 'GBP';

export type ProductStatus = 'draft' | 'published';

export type SizeType = 'clothing' | 'shoes' | 'none';

export interface ProductImage {
  url: string;
  publicId?: string;
}

export type ProductImageEntry = string | ProductImage;

export function getImageUrl(entry: ProductImageEntry | null | undefined): string {
  if (!entry) return '';
  return typeof entry === 'string' ? entry : entry.url || '';
}

export function getImagePublicId(
  entry: ProductImageEntry | null | undefined
): string | undefined {
  if (!entry || typeof entry === 'string') return undefined;
  return entry.publicId || undefined;
}

export interface Product {
  id: string;
  name: string;
  shortName?: string;
  brand?: string;
  slug?: string;
  status?: ProductStatus;
  cat: Category;
  priceCents: number;
  costCents: number | null;
  markupPercent?: number | null;
  stockQty: number | null;
  outOfStock: boolean;
  images: ProductImageEntry[];
  description?: string;
  sizeType?: SizeType;
  sizes?: string[];
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface OrderItem {
  productId: string;
  name: string;
  size?: string;
  qty: number;
  priceCents: number;
  costCents: number;
}

export interface RefundRecord {
  id: string;
  amountCents: number;
  reason: string;
  ts: number;
  who: string;
}

export interface Order {
  id: string;
  orderNo: string;
  reference: string;
  status: OrderStatus;
  paymentMethod: string;
  paymentVerified: boolean;
  korapayReference?: string;
  korapayChannel?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  currency: CurrencyCode;
  totalCents: number;
  items: OrderItem[];
  note: string;
  refunds: RefundRecord[];
  stockReserved: boolean;
  stockReleased: boolean;
  expiresAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface Expense {
  id: string;
  cat: ExpenseCategory;
  amountCents: number;
  note: string;
  ts: number;
  createdBy: string;
}

export interface ActivityLog {
  id: string;
  ts: number;
  who: string;
  action: string;
  text: string;
}

export interface BannerSlide {
  c: Category;
  t: string;
  d: string;
  img?: string;
}

export interface WelcomeModalSettings {
  enabled: boolean;
  title: string;
  message: string;
  buttonText: string;
  image?: string;
}

export interface SocialLinks {
  facebook?: string;
  instagram?: string;
  tiktok?: string;
  x?: string;
}

export interface StorePublicSettings {
  storeName: string;
  currency: CurrencyCode;
  whatsappEnabled: boolean;
  whatsappNumber: string;
  korapayEnabled: boolean;
  korapayMode: 'test' | 'live';
  korapayPublicKey: string;
  lowStockThreshold: number;
  defaultMarkupPercent?: number;
  aiTone?: string;
  knownBrands?: string[];
  aboutBgImage?: string;
  welcomeModal?: WelcomeModalSettings;
  social?: SocialLinks;
  slides: BannerSlide[];
  catImages: Partial<Record<Category, string>>;
  updatedAt: number;
}

export interface AdminPaymentSecretSummary {
  hasSecretKey: boolean;
  secretKeyMasked: string | null;
  updatedAt: number | null;
  usingEphemeralEncryptionKey: boolean;
  webhookUrl: string;
}

export interface CartEntry {
  productId: string;
  size?: string;
  qty: number;
}

export function makeCartKey(productId: string, size?: string): string {
  const cleanSize = size?.trim();
  return cleanSize ? `${productId}::${cleanSize}` : productId;
}

export function parseCartKey(key: string): { productId: string; size?: string } {
  const idx = key.indexOf('::');
  if (idx === -1) {
    return { productId: key };
  }
  const productId = key.slice(0, idx);
  const size = key.slice(idx + 2).trim();
  return size ? { productId, size } : { productId };
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: '₦',
  USD: '$',
  GHS: 'GH₵',
  KES: 'KSh ',
  ZAR: 'R',
  GBP: '£',
};

export function formatMoney(cents: number, currency: string = 'USD'): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  const negative = safeCents < 0;
  const absMajor = Math.abs(safeCents) / 100;
  const sym = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const hasFraction = Math.abs(safeCents) % 100 !== 0;
  const formatted = absMajor.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${negative ? '-' : ''}${sym}${formatted}`;
}

export function majorToCents(val: number): number {
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.round(val * 100);
}

export function centsToMajor(cents: number): number {
  return Math.round(cents) / 100;
}

export function sanitizeDigits(input: string): string {
  return String(input || '').replace(/[^0-9]/g, '');
}

export function safeHttpUrl(input: string | null | undefined): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
