export type Category = string;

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

export interface ProductColor {
  name: string;
  hex: string;
  imageUrl?: string;
  source?: 'uploaded' | 'web';
  sourcePageUrl?: string;
  watermarkStatus?: 'clean' | 'minor' | 'cleaned';
}

export function normalizeHexColor(input: string | null | undefined): string {
  const raw = String(input || '').trim();
  const sixMatch = raw.match(/^#?([0-9a-fA-F]{6})$/);
  if (sixMatch) {
    return `#${sixMatch[1].toUpperCase()}`;
  }
  const threeMatch = raw.match(/^#?([0-9a-fA-F]{3})$/);
  if (threeMatch) {
    const [r, g, b] = threeMatch[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return '#6B7280';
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
  colors?: ProductColor[];
  pendingColors?: ProductColor[];
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface OrderItem {
  productId: string;
  name: string;
  size?: string;
  color?: string;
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

export interface DeliveryAddress {
  state: string;
  lga: string;
  city: string;
  street: string;
  landmark?: string;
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
  deliveryAddress?: DeliveryAddress;
  currency: CurrencyCode;
  subtotalCents?: number;
  discountCents?: number;
  promotionId?: string | null;
  promotionTitle?: string | null;
  totalCents: number;
  items: OrderItem[];
  note: string;
  refunds: RefundRecord[];
  stockReserved: boolean;
  stockReleased: boolean;
  expiresAt?: number | null;
  reviewFollowUpSentAt?: number | null;
  rating?: number | null;
  reviewComment?: string | null;
  reviewedAt?: number | null;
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
  btn?: string;
  to?: string;
  img?: string;
  promoId?: string;
}

export interface WelcomeModalSettings {
  enabled: boolean;
  title: string;
  message: string;
  buttonText: string;
  image?: string;
}

export interface ItemRequestSettings {
  enabled: boolean;
  title: string;
  message: string;
  buttonText: string;
  prefillMessage: string;
}

export type ItemRequestStatus = 'new' | 'reviewed' | 'resolved';

export interface ItemRequest {
  id: string;
  message: string;
  searchQuery?: string;
  images: string[];
  status: ItemRequestStatus;
  createdAt: number;
  updatedAt: number;
}

export interface SocialLinks {
  facebook?: string;
  instagram?: string;
  tiktok?: string;
  x?: string;
}

export type PromotionType = 'spend_over' | 'sale';
export type PromotionDiscountMode = 'percent' | 'fixed';
export type PromotionScope = 'all' | 'categories' | 'products';

export type SeasonalThemeId =
  | 'off'
  | 'christmas'
  | 'new_year'
  | 'valentine'
  | 'easter'
  | 'eid'
  | 'halloween'
  | 'black_friday'
  | 'independence_day';

export type ActiveSeasonalThemeId = Exclude<SeasonalThemeId, 'off'>;

export type SeasonalThemeMode = 'off' | 'manual' | 'auto';
export type SeasonalIntensity = 'light' | 'medium' | 'heavy';

export interface SeasonalSchedule {
  startDate: string; // YYYY-MM-DD or MM-DD in Africa/Lagos
  endDate: string;   // YYYY-MM-DD or MM-DD in Africa/Lagos
}

export interface SeasonalSettings {
  mode: SeasonalThemeMode;
  theme: ActiveSeasonalThemeId;
  fallingEffect: boolean;
  decorButtons: boolean;
  decorImages: boolean;
  decorHeaderFooter: boolean;
  intensity: SeasonalIntensity;
  schedules: Record<ActiveSeasonalThemeId, SeasonalSchedule>;
}

export interface Promotion {
  id: string;
  title: string;
  message: string;
  type: PromotionType;
  discountMode: PromotionDiscountMode;
  discountPercent: number;
  discountCents: number;
  minSpendCents: number;
  appliesTo: PromotionScope;
  targetCategories: string[];
  targetProductIds: string[];
  startAt: number;
  endAt: number;
  active: boolean;
  stackable: boolean;
  showInTopBar: boolean;
  showAsBannerSlide: boolean;
  buttonLabel: string;
  buttonDestination: string;
  linkedTheme?: SeasonalThemeId;
  createdAt: number;
  updatedAt: number;
}

export interface StorePublicSettings {
  storeName: string;
  currency: CurrencyCode;
  categories: Category[];
  whatsappEnabled: boolean;
  whatsappNumber: string;
  storeAddress?: string;
  deliveryNote?: string;
  mapUrl?: string;
  showMapLink?: boolean;
  korapayEnabled: boolean;
  korapayMode: 'test' | 'live';
  korapayPublicKey: string;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
  lowStockThreshold: number;
  defaultMarkupPercent?: number;
  aiTone?: string;
  knownBrands?: string[];
  aboutBgImage?: string;
  welcomeModal?: WelcomeModalSettings;
  itemRequest?: ItemRequestSettings;
  social?: SocialLinks;
  slides: BannerSlide[];
  catImages: Record<string, string>;
  seasonal: SeasonalSettings;
  updatedAt: number;
}

export interface AdminPaymentSecretSummary {
  hasSecretKey: boolean;
  secretKeyMasked: string | null;
  updatedAt: number | null;
  usingEphemeralEncryptionKey: boolean;
  webhookUrl: string;
}

export type IntegrationSecretSource = 'vault' | 'env' | 'none';

export interface IntegrationSecretFieldState {
  configured: boolean;
  source: IntegrationSecretSource;
  masked: string | null;
  updatedAt: number | null;
}

export type IntegrationProviderId =
  | 'korapay'
  | 'resend'
  | 'resend_webhook'
  | 'gemini'
  | 'cloudinary'
  | 'vapid'
  | 'security'
  | 'firebase';

export interface AdminIntegrationsSummary {
  usingEphemeralEncryptionKey: boolean;
  updatedAt: number | null;
  webhookUrls: {
    korapay: string;
    resendAllEvents: string;
    cronCleanup: string;
  };
  secrets: {
    korapaySecret: IntegrationSecretFieldState;
    resendApiKey: IntegrationSecretFieldState;
    resendWebhookSecret: IntegrationSecretFieldState;
    geminiApiKey: IntegrationSecretFieldState;
    vapidPrivateKey: IntegrationSecretFieldState;
    unsubscribeSecret: IntegrationSecretFieldState;
    cronSecret: IntegrationSecretFieldState;
  };
  config: {
    korapayEnabled: boolean;
    korapayMode: 'test' | 'live';
    korapayPublicKey: string;
    geminiModel: string;
    cloudinaryCloudName: string;
    cloudinaryUploadPreset: string;
    vapidPublicKey: string;
    vapidSubject: string;
    mailDomain: string;
    supportEmail: string;
    siteOrigin: string;
    adminOrigin: string;
    webmailOrigin: string;
    firebaseProjectId: string;
    firebaseDatabaseId: string;
    firebaseAuthMode: 'service_account' | 'adc' | 'unconfigured';
  };
}

export interface IntegrationTestResult {
  ok: boolean;
  provider: IntegrationProviderId;
  message: string;
  details?: string;
}

export interface CartEntry {
  productId: string;
  size?: string;
  color?: string;
  qty: number;
}

export function makeCartKey(
  productId: string,
  size?: string,
  color?: string
): string {
  const cleanSize = size?.trim() || '';
  const cleanColor = color?.trim() || '';
  if (cleanColor) {
    return `${productId}::${cleanSize}::${cleanColor}`;
  }
  return cleanSize ? `${productId}::${cleanSize}` : productId;
}

export function parseCartKey(key: string): {
  productId: string;
  size?: string;
  color?: string;
} {
  const firstIdx = key.indexOf('::');
  if (firstIdx === -1) {
    return { productId: key };
  }
  const productId = key.slice(0, firstIdx);
  const rest = key.slice(firstIdx + 2);
  const secondIdx = rest.indexOf('::');
  if (secondIdx === -1) {
    const size = rest.trim();
    return size ? { productId, size } : { productId };
  }
  const size = rest.slice(0, secondIdx).trim();
  const color = rest.slice(secondIdx + 2).trim();
  return {
    productId,
    ...(size ? { size } : {}),
    ...(color ? { color } : {}),
  };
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

export function sanitizeCategoryName(input: string): string {
  return String(input || '')
    .replace(/["'<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}
