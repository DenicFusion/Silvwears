import type {
  ActivityLog,
  AdminIntegrationsSummary,
  AdminPaymentSecretSummary,
  BannerSlide,
  Category,
  DeliveryAddress,
  Expense,
  IntegrationProviderId,
  IntegrationTestResult,
  ItemRequest,
  ItemRequestStatus,
  Order,
  OrderStatus,
  Product,
  ProductColor,
  Promotion,
  SizeType,
  StorePublicSettings,
} from '../shared/types';
import { auth } from './firebaseClient';

export interface PublicProduct {
  id: string;
  name: string;
  shortName?: string;
  brand?: string;
  slug?: string;
  cat: Product['cat'];
  priceCents: number;
  stockQty: number | null;
  outOfStock: boolean;
  images: string[];
  description?: string;
  sizeType?: SizeType;
  sizes?: string[];
  colors?: ProductColor[];
  sortOrder: number;
}

export interface SynthesizeProductResult {
  name: string;
  short_name?: string;
  brand: string;
  category: Category;
  description: string;
  base_price: number;
  size_type: SizeType;
  sizes: string[];
  colors?: ProductColor[];
}

export interface StorefrontPayload {
  settings: StorePublicSettings;
  products: PublicProduct[];
  promotions: Promotion[];
  dbStatus?: 'connected' | 'iam_pending';
  dbNotice?: string;
}

export interface CreateOrderResponse {
  order: {
    orderNo: string;
    reference: string;
    subtotalCents?: number;
    discountCents?: number;
    promotionTitle?: string | null;
    totalCents: number;
    currency: string;
    status: OrderStatus;
    paymentMethod?: string;
  };
  checkoutUrl?: string;
  whatsappUrl?: string;
}

export interface CheckoutVerifyResponse {
  verified: boolean;
  status: OrderStatus;
  order: {
    orderNo: string;
    reference: string;
    status: OrderStatus;
    paymentVerified: boolean;
    paymentMethod: string;
    currency: string;
    subtotalCents?: number;
    discountCents?: number;
    promotionTitle?: string | null;
    totalCents: number;
    customerName: string;
    deliveryAddress?: DeliveryAddress;
    note?: string;
    items: Array<{ name: string; size?: string; color?: string; qty: number; priceCents: number }>;
    createdAt: number;
  };
  whatsappUrl: string | null;
}

export interface AdminBootstrapPayload {
  adminEmail: string;
  settings: StorePublicSettings;
  secretSummary: AdminPaymentSecretSummary;
  products: Product[];
  orders: Order[];
  expenses: Expense[];
  logs: ActivityLog[];
  promotions: Promotion[];
  itemRequests?: ItemRequest[];
}

export interface CreateItemRequestResponse {
  request: ItemRequest;
  viewPath: string;
  viewUrl: string;
  whatsappUrl: string;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  let data: unknown = null;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  } else {
    const text = await res.text().catch(() => '');
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const errObj = (data && typeof data === 'object' ? data : {}) as {
      error?: unknown;
      code?: unknown;
    };
    const errMsg =
      typeof errObj.error === 'string'
        ? errObj.error
        : `Request failed (HTTP ${res.status})`;
    const err = new Error(errMsg) as Error & { status?: number; code?: string };
    err.status = res.status;
    if (typeof errObj.code === 'string') {
      err.code = errObj.code;
    }
    throw err;
  }

  if (data === null || typeof data !== 'object') {
    throw new Error('Server returned an unexpected non-JSON response. Please refresh.');
  }

  return data as T;
}

async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must sign in as an administrator.');
  }
  const token = await user.getIdToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  return parseResponse<T>(res);
}

// -------- Public API --------

export async function fetchStorefront(): Promise<StorefrontPayload> {
  const res = await fetch('/api/storefront', { cache: 'no-store' });
  return parseResponse<StorefrontPayload>(res);
}

export async function createCheckoutOrder(payload: {
  channel: 'korapay' | 'whatsapp';
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress?: DeliveryAddress;
  note?: string;
  items: Array<{ productId: string; size?: string; color?: string; qty: number }>;
}): Promise<CreateOrderResponse> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<CreateOrderResponse>(res);
}

export async function verifyCheckoutReference(
  reference: string
): Promise<CheckoutVerifyResponse> {
  const res = await fetch(
    `/api/checkout/verify?reference=${encodeURIComponent(reference)}`,
    { cache: 'no-store' }
  );
  return parseResponse<CheckoutVerifyResponse>(res);
}

export async function createItemRequest(payload: {
  id?: string;
  message: string;
  searchQuery?: string;
  images: string[];
}): Promise<CreateItemRequestResponse> {
  const res = await fetch('/api/item-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<CreateItemRequestResponse>(res);
}

export async function fetchItemRequest(
  id: string
): Promise<{ request: ItemRequest }> {
  const res = await fetch(`/api/item-requests/${encodeURIComponent(id)}`, {
    cache: 'no-store',
  });
  return parseResponse<{ request: ItemRequest }>(res);
}

export async function subscribeEmailNotifications(payload: {
  email: string;
  name?: string;
}): Promise<{ ok: boolean; subscribed: boolean; email: string; message: string }> {
  const res = await fetch('/api/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse(res);
}

export interface PublicOrderReviewData {
  storeName: string;
  orderNo: string;
  customerFirstName: string;
  items: Array<{ name: string; size?: string; color?: string; qty: number }>;
  createdAt: number;
  rating: number | null;
  reviewComment: string;
  reviewedAt: number | null;
}

export async function fetchPublicOrderReview(
  token: string
): Promise<PublicOrderReviewData> {
  const res = await fetch(
    `/api/orders/review?token=${encodeURIComponent(token)}`,
    { cache: 'no-store' }
  );
  return parseResponse<PublicOrderReviewData>(res);
}

export async function submitPublicOrderReview(payload: {
  token: string;
  rating: number;
  comment: string;
}): Promise<{
  ok: boolean;
  orderNo: string;
  rating: number;
  reviewComment: string;
  reviewedAt: number;
}> {
  const res = await fetch('/api/orders/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse(res);
}

// -------- Admin API --------

export async function fetchAdminSetupStatus(): Promise<{
  canClaim: boolean;
  claimed: boolean;
  defaultEmail?: string;
}> {
  const res = await fetch('/api/admin-setup/status', { cache: 'no-store' });
  return parseResponse(res);
}

export async function claimAdminAccount(
  email: string,
  password: string
): Promise<{ ok: boolean; email: string }> {
  const res = await fetch('/api/admin-setup/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return parseResponse(res);
}

export async function verifyAdminSession(): Promise<{
  authenticated: boolean;
  email: string;
  uid: string;
}> {
  return adminFetch('/api/admin/me');
}

export async function fetchAdminBootstrap(): Promise<AdminBootstrapPayload> {
  return adminFetch('/api/admin/bootstrap', { cache: 'no-store' });
}

export async function adminCreateProduct(
  body: Omit<
    Product,
    'id' | 'sortOrder' | 'createdAt' | 'updatedAt' | 'sizes' | 'colors' | 'pendingColors'
  > & {
    sizes?: string[] | null;
    colors?: ProductColor[] | null;
    pendingColors?: ProductColor[] | null;
  }
): Promise<{ product: Product }> {
  return adminFetch('/api/admin/products', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export type BulkCreateProductPayload = Omit<
  Product,
  'id' | 'sortOrder' | 'createdAt' | 'updatedAt' | 'sizes' | 'colors' | 'pendingColors'
> & {
  sizes?: string[] | null;
  colors?: ProductColor[] | null;
  pendingColors?: ProductColor[] | null;
};

export async function adminBulkCreateProducts(
  products: BulkCreateProductPayload[]
): Promise<{ products: Product[]; addedCategories: string[] }> {
  return adminFetch('/api/admin/products/bulk', {
    method: 'POST',
    body: JSON.stringify({ products }),
  });
}

export async function adminUpdateProduct(
  id: string,
  body: Omit<Partial<Product>, 'sizes' | 'colors' | 'pendingColors'> & {
    sizes?: string[] | null;
    colors?: ProductColor[] | null;
    pendingColors?: ProductColor[] | null;
  }
): Promise<{ product: Product }> {
  return adminFetch(`/api/admin/products/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function adminDeleteProduct(id: string): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/products/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// -------- Category Admin API --------

export async function adminAddCategory(
  name: string
): Promise<{ categories: string[]; category: string }> {
  return adminFetch('/api/admin/categories', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export async function adminRenameCategory(
  oldName: string,
  newName: string
): Promise<{
  categories: string[];
  slides: BannerSlide[];
  catImages: Record<string, string>;
  updatedProducts: number;
}> {
  return adminFetch('/api/admin/categories/rename', {
    method: 'PUT',
    body: JSON.stringify({ oldName, newName }),
  });
}

export async function adminDeleteCategory(
  name: string
): Promise<{
  categories: string[];
  catImages: Record<string, string>;
  slides: BannerSlide[];
}> {
  return adminFetch(`/api/admin/categories/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  });
}

// -------- Promotions Admin API --------

export type PromotionInput = Omit<Promotion, 'id' | 'createdAt' | 'updatedAt'>;

export async function adminCreatePromotion(
  body: PromotionInput
): Promise<{ promotion: Promotion }> {
  return adminFetch('/api/admin/promotions', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function adminUpdatePromotion(
  id: string,
  body: Partial<PromotionInput>
): Promise<{ promotion: Promotion }> {
  return adminFetch(`/api/admin/promotions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function adminDeletePromotion(id: string): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/promotions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// -------- Orders / Expenses / Settings --------

export async function adminCreateManualOrder(body: {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  paymentMethod: string;
  note: string;
  items: Array<{ productId: string; size?: string; color?: string; qty: number }>;
}): Promise<{ order: Order }> {
  return adminFetch('/api/admin/orders', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function adminUpdateOrderStatus(
  id: string,
  status: OrderStatus
): Promise<{ order: Order }> {
  return adminFetch(`/api/admin/orders/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function adminRecordRefund(
  id: string,
  amountCents: number,
  reason: string
): Promise<{ order: Order }> {
  return adminFetch(`/api/admin/orders/${encodeURIComponent(id)}/refund`, {
    method: 'POST',
    body: JSON.stringify({ amountCents, reason }),
  });
}

export async function adminReleaseExpiredOrders(): Promise<{
  ok: boolean;
  released: number;
}> {
  return adminFetch('/api/admin/orders/release-expired', { method: 'POST' });
}

export async function adminVerifyOrderKorapay(id: string): Promise<{
  ok: boolean;
  verified: boolean;
  status: string;
  order: Order;
  message: string;
}> {
  return adminFetch(`/api/admin/orders/${encodeURIComponent(id)}/verify-korapay`, {
    method: 'POST',
  });
}

export async function adminSendOrderFollowUp(id: string): Promise<{
  ok: boolean;
  order: Order;
  message: string;
}> {
  return adminFetch(`/api/admin/orders/${encodeURIComponent(id)}/follow-up`, {
    method: 'POST',
  });
}

export async function adminCreateExpense(body: {
  cat: Expense['cat'];
  amountCents: number;
  note: string;
}): Promise<{ expense: Expense }> {
  return adminFetch('/api/admin/expenses', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function adminDeleteExpense(id: string): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/expenses/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function adminUpdateItemRequestStatus(
  id: string,
  status: ItemRequestStatus
): Promise<{ ok: boolean; status: ItemRequestStatus; updatedAt: number }> {
  return adminFetch(`/api/admin/item-requests/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function adminDeleteItemRequest(
  id: string
): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/item-requests/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function adminSaveSettings(
  body: Partial<StorePublicSettings>
): Promise<{ settings: StorePublicSettings }> {
  return adminFetch('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function adminSaveKorapaySecret(secretKey: string): Promise<{
  ok: boolean;
  secretKeyMasked: string;
  secretSummary: AdminPaymentSecretSummary;
}> {
  return adminFetch('/api/admin/settings/korapay-secret', {
    method: 'PUT',
    body: JSON.stringify({ secretKey }),
  });
}

export async function adminTestKorapayConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  return adminFetch('/api/admin/settings/test-korapay', {
    method: 'POST',
  });
}

export type IntegrationSecretKeyName = keyof AdminIntegrationsSummary['secrets'];

export interface SaveIntegrationsPayload {
  secrets?: Partial<Record<IntegrationSecretKeyName, string>>;
  clearSecrets?: IntegrationSecretKeyName[];
  config?: {
    korapayEnabled?: boolean;
    korapayMode?: 'test' | 'live';
    korapayPublicKey?: string;
    cloudinaryCloudName?: string;
    cloudinaryUploadPreset?: string;
    geminiModel?: string;
    vapidPublicKey?: string;
    vapidSubject?: string;
  };
}

export async function fetchAdminIntegrations(): Promise<{
  integrations: AdminIntegrationsSummary;
}> {
  return adminFetch('/api/admin/integrations');
}

export async function adminSaveIntegrations(
  payload: SaveIntegrationsPayload
): Promise<{
  ok: boolean;
  integrations: AdminIntegrationsSummary;
  settings: StorePublicSettings;
}> {
  return adminFetch('/api/admin/integrations', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function adminGenerateVapidKeys(): Promise<{
  ok: boolean;
  vapidPublicKey: string;
  integrations: AdminIntegrationsSummary;
}> {
  return adminFetch('/api/admin/integrations/generate-vapid', {
    method: 'POST',
  });
}

export async function adminGenerateSecuritySecret(
  target: 'unsubscribeSecret' | 'cronSecret'
): Promise<{
  ok: boolean;
  integrations: AdminIntegrationsSummary;
}> {
  return adminFetch('/api/admin/integrations/generate-secret', {
    method: 'POST',
    body: JSON.stringify({ target }),
  });
}

export async function adminTestIntegration(
  provider: IntegrationProviderId,
  overrides?: Record<string, string | undefined>
): Promise<IntegrationTestResult> {
  return adminFetch(`/api/admin/integrations/test/${encodeURIComponent(provider)}`, {
    method: 'POST',
    body: JSON.stringify(overrides || {}),
  });
}

export interface GeminiImageInput {
  image?: string;
  imageUrl?: string;
  mime?: 'image/jpeg' | 'image/png' | 'image/webp';
}

export async function adminSynthesizeProduct(payload: {
  image?: string;
  imageUrl?: string;
  images?: GeminiImageInput[];
  mime?: 'image/jpeg' | 'image/png' | 'image/webp';
  brands?: string[];
  categories?: string[];
  tone?: string;
  currency?: string;
}): Promise<SynthesizeProductResult> {
  return adminFetch<SynthesizeProductResult>('/api/admin/synthesize', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminBulkGroupImages(
  images: GeminiImageInput[]
): Promise<{ groups: Array<{ imageIndices: number[]; hintTitle: string }> }> {
  return adminFetch('/api/admin/bulk-group', {
    method: 'POST',
    body: JSON.stringify({ images }),
  });
}

export async function adminBulkSynthesizeGroups(payload: {
  groups: Array<{ images: GeminiImageInput[]; hintTitle?: string }>;
  brands?: string[];
  categories?: string[];
  tone?: string;
  currency?: string;
}): Promise<{
  items: Array<{
    index: number;
    result?: SynthesizeProductResult;
    error?: string;
  }>;
}> {
  return adminFetch('/api/admin/bulk-synthesize', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminAnalyzeProductColors(payload: {
  images: GeminiImageInput[];
  name?: string;
  brand?: string;
  cat?: string;
  includeWebSearch?: boolean;
  webOnly?: boolean;
  existingColors?: Array<{ name: string; hex: string }>;
}): Promise<{ colors: ProductColor[] }> {
  return adminFetch<{ colors: ProductColor[] }>('/api/admin/analyze-colors', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminScanStoreColors(
  productIds: string[],
  options?: { includeWebSearch?: boolean }
): Promise<{
  results: Array<{
    productId: string;
    pendingColors: ProductColor[];
    error?: string;
  }>;
}> {
  return adminFetch('/api/admin/colors/scan', {
    method: 'POST',
    body: JSON.stringify({
      productIds,
      includeWebSearch: options?.includeWebSearch ?? true,
    }),
  });
}

export async function adminFetchImageData(
  url: string
): Promise<{ dataUrl: string; mimeType: string }> {
  return adminFetch('/api/admin/fetch-image-data', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export async function adminRemoveWatermark(payload: {
  image?: string;
  imageUrl?: string;
  mime?: 'image/jpeg' | 'image/png' | 'image/webp';
}): Promise<{ dataUrl: string; mimeType: string }> {
  return adminFetch('/api/admin/remove-watermark', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminApproveProductColors(
  items: Array<{
    productId: string;
    colors: ProductColor[];
    images?: Product['images'];
  }>
): Promise<{ ok: boolean; updatedCount: number }> {
  return adminFetch('/api/admin/colors/approve', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export async function adminDismissProductColors(
  productIds: string[]
): Promise<{ ok: boolean }> {
  return adminFetch('/api/admin/colors/dismiss', {
    method: 'POST',
    body: JSON.stringify({ productIds }),
  });
}

export async function adminDownloadExport(
  type: 'orders' | 'customers' | 'expenses' | 'products' | 'backup'
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const token = await user.getIdToken();
  const res = await fetch(`/api/admin/export/${type}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Export failed.');
  }
  const blob = await res.blob();
  const dateTag = new Date().toISOString().slice(0, 10);
  const ext = type === 'backup' ? 'json' : 'csv';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `silv-wears-${type}-${dateTag}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
