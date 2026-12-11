import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Tag,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createCheckoutOrder,
  type CreateOrderResponse,
  type PublicProduct,
} from '../lib/api';
import { getCategoryPattern } from '../shared/defaults';
import { getLgasForState, NIGERIA_STATES } from '../shared/nigeriaStates';
import { calculateOrderPricing, getProductSalePricing } from '../shared/promotions';
import {
  formatMoney,
  normalizeHexColor,
  parseCartKey,
  type Promotion,
  type StorePublicSettings,
} from '../shared/types';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: Record<string, number>;
  products: PublicProduct[];
  promotions?: Promotion[];
  settings: StorePublicSettings;
  onAdjustQty: (cartKey: string, delta: number) => void;
  onClearCart: () => void;
  onRefreshStorefront: () => void;
}

const CHECKOUT_PROFILE_KEY = 'sw-checkout-profile';

interface SavedProfile {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  state: string;
  lga: string;
  city: string;
  street: string;
  landmark: string;
  note: string;
}

function readSavedProfile(): SavedProfile {
  const empty: SavedProfile = {
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    state: 'Oyo',
    lga: '',
    city: '',
    street: '',
    landmark: '',
    note: '',
  };
  try {
    const raw = window.localStorage.getItem(CHECKOUT_PROFILE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<SavedProfile>;
    return {
      customerName: typeof parsed.customerName === 'string' ? parsed.customerName : '',
      customerPhone: typeof parsed.customerPhone === 'string' ? parsed.customerPhone : '',
      customerEmail: typeof parsed.customerEmail === 'string' ? parsed.customerEmail : '',
      state: typeof parsed.state === 'string' && parsed.state ? parsed.state : 'Oyo',
      lga: typeof parsed.lga === 'string' ? parsed.lga : '',
      city: typeof parsed.city === 'string' ? parsed.city : '',
      street: typeof parsed.street === 'string' ? parsed.street : '',
      landmark: typeof parsed.landmark === 'string' ? parsed.landmark : '',
      note: typeof parsed.note === 'string' ? parsed.note : '',
    };
  } catch {
    return empty;
  }
}

export function CartDrawer({
  open,
  onClose,
  cart,
  products,
  promotions = [],
  settings,
  onAdjustQty,
  onClearCart,
  onRefreshStorefront,
}: CartDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [initial] = useState<SavedProfile>(readSavedProfile);
  const [customerName, setCustomerName] = useState(initial.customerName);
  const [customerPhone, setCustomerPhone] = useState(initial.customerPhone);
  const [customerEmail, setCustomerEmail] = useState(initial.customerEmail);
  const [stateName, setStateName] = useState(initial.state);
  const [lga, setLga] = useState(initial.lga);
  const [customLga, setCustomLga] = useState('');
  const [city, setCity] = useState(initial.city);
  const [street, setStreet] = useState(initial.street);
  const [landmark, setLandmark] = useState(initial.landmark);
  const [note, setNote] = useState(initial.note);
  const [submitting, setSubmitting] = useState<'korapay' | 'whatsapp' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<CreateOrderResponse | null>(null);

  const stateLgas = useMemo(() => getLgasForState(stateName), [stateName]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CHECKOUT_PROFILE_KEY,
        JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          state: stateName,
          lga: lga === '__other__' ? customLga : lga,
          city,
          street,
          landmark,
          note,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [
    customerName,
    customerPhone,
    customerEmail,
    stateName,
    lga,
    customLga,
    city,
    street,
    landmark,
    note,
  ]);

  useEffect(() => {
    if (open) {
      closeBtnRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const entries = Object.entries(cart)
    .map(([key, qty]) => {
      const { productId, size, color } = parseCartKey(key);
      const product = products.find((p) => p.id === productId);
      return product && qty > 0 ? { key, product, size, color, qty } : null;
    })
    .filter(
      (
        x
      ): x is {
        key: string;
        product: PublicProduct;
        size: string | undefined;
        color: string | undefined;
        qty: number;
      } => x !== null
    );

  const totalQtyByProduct = new Map<string, number>();
  for (const entry of entries) {
    totalQtyByProduct.set(
      entry.product.id,
      (totalQtyByProduct.get(entry.product.id) || 0) + entry.qty
    );
  }

  const pricing = useMemo(
    () =>
      calculateOrderPricing(
        entries.map((e) => ({ product: e.product, qty: e.qty })),
        promotions
      ),
    [entries, promotions]
  );

  const handleStateChange = (nextState: string) => {
    setStateName(nextState);
    const nextLgas = getLgasForState(nextState);
    if (!nextLgas.includes(lga)) {
      setLga('');
      setCustomLga('');
    }
  };

  const resolvedLga =
    lga === '__other__' ? customLga.trim() : lga.trim();

  const handleCheckout = async (channel: 'korapay' | 'whatsapp') => {
    setError(null);
    if (entries.length === 0) {
      setError('Your cart is empty.');
      return;
    }
    if (customerName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (customerPhone.replace(/[^0-9]/g, '').length < 7) {
      setError('Please enter your phone number with country code.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!stateName.trim()) {
      setError('Please select your delivery state.');
      return;
    }
    if (resolvedLga.length < 2) {
      setError('Please select or enter your Local Government Area (LGA).');
      return;
    }
    if (city.trim().length < 2) {
      setError('Please enter your town, city, or area.');
      return;
    }
    if (street.trim().length < 4) {
      setError('Please enter your full street address and house number.');
      return;
    }

    setSubmitting(channel);
    try {
      const response = await createCheckoutOrder({
        channel,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        deliveryAddress: {
          state: stateName.trim(),
          lga: resolvedLga,
          city: city.trim(),
          street: street.trim(),
          ...(landmark.trim() ? { landmark: landmark.trim() } : {}),
        },
        note: note.trim(),
        items: entries.map((e) => ({
          productId: e.product.id,
          ...(e.size ? { size: e.size } : {}),
          ...(e.color ? { color: e.color } : {}),
          qty: e.qty,
        })),
      });

      setCompletedOrder(response);
      onClearCart();
      onRefreshStorefront();

      if (channel === 'korapay' && response.checkoutUrl) {
        window.location.assign(response.checkoutUrl);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not complete checkout. Please try again.'
      );
    } finally {
      setSubmitting(null);
    }
  };

  const resetAndClose = () => {
    setCompletedOrder(null);
    setError(null);
    onClose();
  };

  const nudge = pricing.spendOverNudge;
  const nudgeRewardLabel = nudge
    ? nudge.promotion.discountMode === 'fixed'
      ? formatMoney(nudge.promotion.discountCents, settings.currency)
      : `${nudge.promotion.discountPercent}%`
    : '';

  return (
    <>
      <div
        className={`sw-scrim ${open ? 'open' : ''}`}
        onClick={resetAndClose}
        aria-hidden="true"
      />
      <aside
        className={`sw-drawer ${open ? 'open' : ''}`}
        aria-label="Cart"
        aria-hidden={!open}
      >
        <div className="flex items-center justify-between pb-3">
          <h2 className="font-display text-[28px] font-extrabold">Your cart</h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={resetAndClose}
            aria-label="Close cart"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-[var(--line)] bg-transparent text-[var(--ink)]"
          >
            <X size={18} />
          </button>
        </div>

        {completedOrder ? (
          <div className="flex flex-1 flex-col justify-center gap-4 border-t border-[var(--line)] py-6">
            <div className="flex items-center gap-3 text-[#2E9E6B]">
              <CheckCircle2 size={32} />
              <div>
                <p className="text-sm font-medium text-[var(--muted)]">
                  Order created
                </p>
                <h3 className="font-display text-2xl font-extrabold text-[var(--ink)]">
                  {completedOrder.order.orderNo}
                </h3>
              </div>
            </div>

            <div className="space-y-1.5 rounded-3xl border border-[var(--line)] bg-[var(--bg)] p-4 text-sm">
              {(completedOrder.order.discountCents || 0) > 0 && (
                <>
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>Subtotal</span>
                    <span>
                      {formatMoney(
                        completedOrder.order.subtotalCents ||
                          completedOrder.order.totalCents,
                        completedOrder.order.currency
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between font-medium text-[#2E9E6B]">
                    <span>
                      {completedOrder.order.promotionTitle || 'Discount'}
                    </span>
                    <span>
                      −
                      {formatMoney(
                        completedOrder.order.discountCents || 0,
                        completedOrder.order.currency
                      )}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-bold">
                <span>Total</span>
                <span>
                  {formatMoney(
                    completedOrder.order.totalCents,
                    completedOrder.order.currency
                  )}
                </span>
              </div>
              <p className="mt-2 text-[var(--muted)]">
                {completedOrder.checkoutUrl
                  ? 'Redirecting you to Korapay secure payment checkout. If you are not redirected automatically, use the button below.'
                  : 'Your order is saved on record as Pending (WhatsApp) and your items are reserved. Tap below to send your order receipt on WhatsApp.'}
              </p>
            </div>

            {completedOrder.checkoutUrl && (
              <a
                href={completedOrder.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sw-btn-primary flex items-center justify-center gap-2 py-3.5 text-center no-underline"
              >
                <span>Continue to Korapay Checkout</span>
                <ExternalLink size={16} />
              </a>
            )}

            {completedOrder.whatsappUrl && (
              <a
                href={completedOrder.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sw-btn-primary flex items-center justify-center gap-2 py-3.5 text-center no-underline"
              >
                <MessageCircle size={18} />
                <span>Send Order {completedOrder.order.orderNo} on WhatsApp</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setCompletedOrder(null)}
              className="sw-btn-outline py-3"
            >
              Back to shopping
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto border-t border-[var(--line)] pr-0.5">
              {entries.length === 0 ? (
                <p className="py-6 text-[var(--muted)]">
                  Your cart is empty. Add something from the shop.
                </p>
              ) : (
                <>
                  {nudge && (
                    <div className="sw-nudge mt-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <Tag size={13} className="shrink-0 text-[var(--accent)]" />
                        <span>
                          Add {formatMoney(nudge.remainingCents, settings.currency)}{' '}
                          more to get {nudgeRewardLabel} off
                        </span>
                      </div>
                      <div className="sw-nudge-track">
                        <div
                          className="sw-nudge-fill"
                          style={{ width: `${nudge.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {entries.map(({ key, product, size, color, qty }) => {
                    const productTotal =
                      totalQtyByProduct.get(product.id) || qty;
                    const sale = getProductSalePricing(product, promotions);
                    const matchedColor = color
                      ? product.colors?.find(
                          (c) => c.name.toLowerCase() === color.toLowerCase()
                        )
                      : undefined;
                    const thumb = matchedColor?.imageUrl || product.images?.[0];
                    const productUrl = `/product/${encodeURIComponent(product.slug || product.id)}${
                      color ? `?color=${encodeURIComponent(color)}` : ''
                    }`;

                    return (
                      <div
                        key={key}
                        className="flex items-center gap-3 border-b border-[var(--line)] py-3.5"
                      >
                        <Link
                          to={productUrl}
                          onClick={resetAndClose}
                          className="h-16 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--line)]"
                          style={{ background: getCategoryPattern(product.cat) }}
                        >
                          {thumb && (
                            <img
                              src={thumb}
                              alt={product.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          )}
                        </Link>

                        <div className="min-w-0 flex-1">
                          <Link
                            to={productUrl}
                            onClick={resetAndClose}
                            className="block truncate font-bold leading-snug text-[var(--ink)] no-underline hover:underline"
                          >
                            {product.name}
                          </Link>
                          <div className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-[var(--muted)]">
                            {size && <span>Size: {size} ·</span>}
                            {color && (
                              <span className="inline-flex items-center gap-1">
                                {matchedColor && (
                                  <span
                                    className="inline-block h-2.5 w-2.5 rounded-full border border-black/25"
                                    style={{
                                      backgroundColor: normalizeHexColor(
                                        matchedColor.hex
                                      ),
                                    }}
                                  />
                                )}
                                <span>Color: {color} ·</span>
                              </span>
                            )}
                            {sale.discountPercent > 0 ? (
                              <span>
                                <span className="font-semibold text-[var(--ink)]">
                                  {formatMoney(sale.finalPriceCents, settings.currency)}
                                </span>{' '}
                                <span className="line-through opacity-70">
                                  {formatMoney(sale.basePriceCents, settings.currency)}
                                </span>{' '}
                                each
                              </span>
                            ) : (
                              <span>
                                {formatMoney(product.priceCents, settings.currency)}{' '}
                                each
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAdjustQty(key, -1)}
                            aria-label={`Remove one ${product.name}${size || color ? ` (${[size, color].filter(Boolean).join(', ')})` : ''}`}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-[var(--line)] bg-transparent text-[var(--ink)]"
                          >
                            −
                          </button>
                          <span className="min-w-[18px] text-center font-semibold">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAdjustQty(key, 1)}
                            disabled={
                              typeof product.stockQty === 'number' &&
                              productTotal >= product.stockQty
                            }
                            aria-label={`Add one ${product.name}${size || color ? ` (${[size, color].filter(Boolean).join(', ')})` : ''}`}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-[var(--line)] bg-transparent text-[var(--ink)] disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <div className="mt-4 space-y-2.5 pb-4">
                    <p className="text-xs font-bold tracking-wide text-[var(--muted)] uppercase">
                      Contact details
                    </p>
                    <label className="block text-[13px] text-[var(--muted)]">
                      Full name
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Adaeze Okafor"
                        className="sw-admin-input mt-1"
                      />
                    </label>
                    <label className="block text-[13px] text-[var(--muted)]">
                      Phone (with country code)
                      <input
                        type="tel"
                        required
                        inputMode="tel"
                        autoComplete="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="2348012345678"
                        className="sw-admin-input mt-1"
                      />
                    </label>
                    <label className="block text-[13px] text-[var(--muted)]">
                      Email address
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="sw-admin-input mt-1"
                      />
                    </label>

                    <div className="flex items-center gap-1.5 pt-2">
                      <MapPin size={14} className="text-[var(--accent)]" />
                      <p className="text-xs font-bold tracking-wide text-[var(--muted)] uppercase">
                        Delivery address (Nigeria)
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block text-[13px] text-[var(--muted)]">
                        State
                        <select
                          required
                          value={stateName}
                          onChange={(e) => handleStateChange(e.target.value)}
                          className="sw-admin-input mt-1"
                        >
                          <option value="">Select state…</option>
                          {NIGERIA_STATES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-[13px] text-[var(--muted)]">
                        LGA
                        <select
                          required
                          value={stateLgas.includes(lga) ? lga : lga ? '__other__' : ''}
                          onChange={(e) => setLga(e.target.value)}
                          disabled={!stateName}
                          className="sw-admin-input mt-1 disabled:opacity-50"
                        >
                          <option value="">Select LGA…</option>
                          {stateLgas.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                          <option value="__other__">Other (specify)</option>
                        </select>
                      </label>
                    </div>

                    {lga === '__other__' && (
                      <label className="block text-[13px] text-[var(--muted)]">
                        Enter LGA name
                        <input
                          type="text"
                          required
                          value={customLga}
                          onChange={(e) => setCustomLga(e.target.value)}
                          placeholder="Enter Local Government Area"
                          className="sw-admin-input mt-1"
                        />
                      </label>
                    )}

                    <label className="block text-[13px] text-[var(--muted)]">
                      Town / City / Area
                      <input
                        type="text"
                        required
                        autoComplete="address-level2"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g. Iseyin, Lekki Phase 1, Wuse II"
                        className="sw-admin-input mt-1"
                      />
                    </label>

                    <label className="block text-[13px] text-[var(--muted)]">
                      Street address &amp; house number
                      <input
                        type="text"
                        required
                        autoComplete="street-address"
                        value={street}
                        onChange={(e) => setStreet(e.target.value)}
                        placeholder="No. 14 Oluwole Street, Saki Road"
                        className="sw-admin-input mt-1"
                      />
                    </label>

                    <label className="block text-[13px] text-[var(--muted)]">
                      Nearest bus stop / landmark (optional)
                      <input
                        type="text"
                        value={landmark}
                        onChange={(e) => setLandmark(e.target.value)}
                        placeholder="Opposite First Bank / Yellow Gate"
                        className="sw-admin-input mt-1"
                      />
                    </label>

                    <label className="block text-[13px] text-[var(--muted)]">
                      Size, color or delivery note (optional)
                      <input
                        type="text"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Call on arrival, drop with security"
                        className="sw-admin-input mt-1"
                      />
                    </label>
                  </div>
                </>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="mt-2 rounded-2xl border border-[#D6453D]/40 bg-[#D6453D]/10 px-3.5 py-2.5 text-sm font-medium text-[#D6453D]"
              >
                {error}
              </div>
            )}

            <div className="space-y-1 py-3">
              {pricing.discountCents > 0 && (
                <>
                  <div className="flex items-center justify-between text-sm text-[var(--muted)]">
                    <span>Subtotal</span>
                    <span>{formatMoney(pricing.subtotalCents, settings.currency)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm font-semibold text-[#2E9E6B]">
                    <span className="truncate pr-2">
                      Discount (
                      {pricing.appliedPromotions.map((p) => p.title).join(', ')})
                    </span>
                    <span>
                      −{formatMoney(pricing.discountCents, settings.currency)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between text-[18px] font-bold">
                <span>Total</span>
                <span>
                  {formatMoney(pricing.finalTotalCents, settings.currency)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {settings.korapayEnabled && (
                <button
                  type="button"
                  disabled={entries.length === 0 || submitting !== null}
                  onClick={() => handleCheckout('korapay')}
                  className="sw-btn-primary flex items-center justify-center gap-2 py-3.5 text-[15px]"
                >
                  {submitting === 'korapay' ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <CreditCard size={18} />
                  )}
                  <span>
                    {submitting === 'korapay'
                      ? 'Preparing Korapay checkout…'
                      : 'Pay with Korapay'}
                  </span>
                </button>
              )}

              {settings.whatsappEnabled && (
                <button
                  type="button"
                  disabled={entries.length === 0 || submitting !== null}
                  onClick={() => handleCheckout('whatsapp')}
                  className="sw-btn-outline flex items-center justify-center gap-2 py-3 text-[15px]"
                >
                  {submitting === 'whatsapp' ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <MessageCircle size={18} />
                  )}
                  <span>
                    {submitting === 'whatsapp'
                      ? 'Saving order…'
                      : 'Order on WhatsApp'}
                  </span>
                </button>
              )}

              {!settings.korapayEnabled && !settings.whatsappEnabled && (
                <p className="text-center text-sm text-[var(--muted)]">
                  Checkout is temporarily paused. Please check back shortly.
                </p>
              )}
            </div>
          </>
        )}
      </aside>
    </>
  );
}
