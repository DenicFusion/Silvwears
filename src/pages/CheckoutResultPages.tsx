import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PromoTopBar } from '../components/PromoTopBar';
import { StoreFooter } from '../components/StoreFooter';
import { StoreHeader } from '../components/StoreHeader';
import {
  verifyCheckoutReference,
  type CheckoutVerifyResponse,
} from '../lib/api';
import { useStore } from '../lib/StoreContext';
import { useTheme } from '../lib/useTheme';
import { formatMoney } from '../shared/types';

export function CheckoutSuccessPage() {
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const {
    settings,
    promotions,
    refreshStorefront,
    cartCount,
    setDrawerOpen,
    wishlistCount,
    setWishlistOpen,
    activeSeasonalTheme,
    seasonalEnabled,
    setSeasonalEnabled,
  } = useStore();

  const [params] = useSearchParams();
  const reference = params.get('reference') || params.get('trxref') || '';
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [data, setData] = useState<CheckoutVerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runVerify = useCallback(
    async (silent = false) => {
      if (!reference) {
        setError('No payment reference was provided in the URL.');
        setLoading(false);
        return;
      }
      if (!silent) {
        setLoading(true);
        setError(null);
      } else {
        setChecking(true);
      }
      try {
        const result = await verifyCheckoutReference(reference);
        setData(result);
        setError(null);
        if (result.verified) {
          refreshStorefront().catch(() => {});
        }
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not verify your payment right now.'
          );
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
        setChecking(false);
      }
    },
    [reference, refreshStorefront]
  );

  useEffect(() => {
    runVerify(false);
  }, [runVerify]);

  useEffect(() => {
    if (!reference || loading || !data || data.verified || data.status === 'Cancelled') {
      return;
    }
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (attempts > 8) {
        window.clearInterval(timer);
        return;
      }
      runVerify(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [reference, loading, data, runVerify]);

  const formattedAddress = data?.order.deliveryAddress
    ? `${data.order.deliveryAddress.street}, ${data.order.deliveryAddress.city}, ${data.order.deliveryAddress.lga} LGA, ${data.order.deliveryAddress.state}${data.order.deliveryAddress.landmark ? ` (${data.order.deliveryAddress.landmark})` : ''}`
    : '';

  return (
    <div id="top" className="min-h-screen">
      <PromoTopBar
        promotions={promotions}
        onSelectDestination={(dest) =>
          navigate(`/?cat=${encodeURIComponent(dest)}#shop`)
        }
        seasonalTheme={seasonalEnabled ? activeSeasonalTheme : 'off'}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
      />

      <StoreHeader
        storeName={settings.storeName}
        cartCount={cartCount}
        onOpenCart={() => setDrawerOpen(true)}
        wishlistCount={wishlistCount}
        onOpenWishlist={() => setWishlistOpen(true)}
        theme={theme}
        onSelectTheme={setTheme}
        whatsappNumber={settings.whatsappNumber}
        social={settings.social}
        showNavLinks={false}
        seasonalTheme={activeSeasonalTheme}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
        seasonalEnabled={seasonalEnabled}
        onToggleSeasonal={setSeasonalEnabled}
      />

      <main className="sw-wrap py-12">
        <div className="mx-auto max-w-xl rounded-[32px] border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8">
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <Loader2 size={36} className="animate-spin text-[var(--accent)]" />
              <h1 className="font-display text-2xl font-extrabold">
                Verifying your payment…
              </h1>
              <p className="text-sm text-[var(--muted)]">
                Confirming transaction status directly with Korapay. Please wait.
              </p>
            </div>
          ) : error ? (
            <div className="space-y-4 text-center">
              <AlertCircle size={40} className="mx-auto text-[#D6453D]" />
              <h1 className="font-display text-3xl font-extrabold">
                Verification issue
              </h1>
              <p className="text-[var(--muted)]">{error}</p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                {reference && (
                  <button
                    type="button"
                    onClick={() => runVerify(false)}
                    className="sw-btn-primary inline-flex items-center gap-2"
                  >
                    <RefreshCw size={16} />
                    <span>Check again</span>
                  </button>
                )}
                <Link to="/" className="sw-btn-outline no-underline">
                  Return to shop
                </Link>
              </div>
            </div>
          ) : data?.verified ? (
            <div className="space-y-5">
              <div className="flex items-center gap-3 text-[#2E9E6B]">
                <CheckCircle2 size={36} />
                <div>
                  <span className="st-badge st-Paid">Verified Paid</span>
                  <h1 className="font-display mt-1 text-3xl font-extrabold text-[var(--ink)]">
                    Thank you, {data.order.customerName}!
                  </h1>
                </div>
              </div>

              <div className="rounded-3xl border border-[var(--line)] bg-[var(--bg)] p-4 text-sm">
                <div className="flex justify-between py-1">
                  <span className="text-[var(--muted)]">Order number</span>
                  <b>{data.order.orderNo}</b>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[var(--muted)]">Payment reference</span>
                  <span className="font-mono text-xs">{data.order.reference}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[var(--muted)]">Method</span>
                  <span>{data.order.paymentMethod}</span>
                </div>
                {formattedAddress && (
                  <div className="mt-1 flex justify-between gap-4 py-1">
                    <span className="shrink-0 text-[var(--muted)]">Delivery</span>
                    <span className="text-right font-medium">{formattedAddress}</span>
                  </div>
                )}
                <div className="mt-3 border-t border-[var(--line)] pt-3">
                  {data.order.items.map((item, idx) => {
                    const opts = [
                      item.size ? `Size: ${item.size}` : '',
                      item.color ? `Color: ${item.color}` : '',
                    ].filter(Boolean);
                    return (
                      <div key={idx} className="flex justify-between py-1">
                        <span>
                          {item.qty} × {item.name}
                          {opts.length > 0 ? ` (${opts.join(', ')})` : ''}
                        </span>
                        <span>
                          {formatMoney(item.priceCents * item.qty, data.order.currency)}
                        </span>
                      </div>
                    );
                  })}
                  {(data.order.discountCents || 0) > 0 && (
                    <>
                      <div className="mt-2 flex justify-between border-t border-[var(--line)] pt-2 text-[var(--muted)]">
                        <span>Subtotal</span>
                        <span>
                          {formatMoney(
                            data.order.subtotalCents || data.order.totalCents,
                            data.order.currency
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between py-1 font-medium text-[#2E9E6B]">
                        <span>{data.order.promotionTitle || 'Discount'}</span>
                        <span>
                          −
                          {formatMoney(
                            data.order.discountCents || 0,
                            data.order.currency
                          )}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="mt-2 flex justify-between border-t border-[var(--line)] pt-2 text-base font-bold">
                    <span>Total paid</span>
                    <span>
                      {formatMoney(data.order.totalCents, data.order.currency)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                {data.whatsappUrl && (
                  <a
                    href={data.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sw-btn-primary inline-flex flex-1 items-center justify-center gap-2 py-3 text-center no-underline"
                  >
                    <MessageCircle size={18} />
                    <span>Message us on WhatsApp</span>
                  </a>
                )}
                <Link
                  to="/"
                  className="sw-btn-outline flex-1 py-3 text-center no-underline"
                >
                  Continue shopping
                </Link>
              </div>
            </div>
          ) : data?.status === 'Cancelled' ? (
            <div className="space-y-4 text-center">
              <AlertCircle size={40} className="mx-auto text-[#D6453D]" />
              <h1 className="font-display text-3xl font-extrabold">
                Payment was not completed
              </h1>
              <p className="text-[var(--muted)]">
                Order <b>{data.order.orderNo}</b> was cancelled and reserved items
                have been returned to stock.
              </p>
              <Link to="/" className="sw-btn-primary inline-block no-underline">
                Return to {settings.storeName}
              </Link>
            </div>
          ) : (
            <div className="space-y-4 text-center">
              <Clock size={40} className="mx-auto text-[#E0B84A]" />
              <h1 className="font-display text-3xl font-extrabold">
                Payment pending confirmation
              </h1>
              <p className="text-[var(--muted)]">
                Order <b>{data?.order.orderNo}</b> has not been confirmed paid by
                Korapay yet. If you just completed a bank transfer, tap refresh in
                a few seconds.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  disabled={checking}
                  onClick={() => runVerify(false)}
                  className="sw-btn-primary inline-flex items-center gap-2"
                >
                  <RefreshCw size={16} className={checking ? 'animate-spin' : ''} />
                  <span>{checking ? 'Checking Korapay…' : 'Re-check payment status'}</span>
                </button>
                <Link to="/" className="sw-btn-outline no-underline">
                  Back to shop
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>

      <StoreFooter
        storeName={settings.storeName}
        whatsappNumber={settings.whatsappNumber}
        storeAddress={settings.storeAddress}
        deliveryNote={settings.deliveryNote}
        mapUrl={settings.mapUrl}
        showMapLink={settings.showMapLink}
        social={settings.social}
        seasonalTheme={activeSeasonalTheme}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
        seasonalEnabled={seasonalEnabled}
      />
    </div>
  );
}

export function CheckoutFailedPage() {
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const {
    settings,
    promotions,
    cartCount,
    setDrawerOpen,
    wishlistCount,
    setWishlistOpen,
    activeSeasonalTheme,
    seasonalEnabled,
    setSeasonalEnabled,
  } = useStore();
  const [params] = useSearchParams();
  const ref = params.get('reference');

  return (
    <div id="top" className="min-h-screen">
      <PromoTopBar
        promotions={promotions}
        onSelectDestination={(dest) =>
          navigate(`/?cat=${encodeURIComponent(dest)}#shop`)
        }
        seasonalTheme={seasonalEnabled ? activeSeasonalTheme : 'off'}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
      />

      <StoreHeader
        storeName={settings.storeName}
        cartCount={cartCount}
        onOpenCart={() => setDrawerOpen(true)}
        wishlistCount={wishlistCount}
        onOpenWishlist={() => setWishlistOpen(true)}
        theme={theme}
        onSelectTheme={setTheme}
        whatsappNumber={settings.whatsappNumber}
        social={settings.social}
        showNavLinks={false}
        seasonalTheme={activeSeasonalTheme}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
        seasonalEnabled={seasonalEnabled}
        onToggleSeasonal={setSeasonalEnabled}
      />

      <main className="sw-wrap py-12">
        <div className="mx-auto max-w-xl space-y-4 rounded-[32px] border border-[var(--line)] bg-[var(--surface)] p-6 text-center sm:p-8">
          <AlertCircle size={44} className="mx-auto text-[#D6453D]" />
          <h1 className="font-display text-3xl font-extrabold">
            Checkout could not be completed
          </h1>
          <p className="text-[var(--muted)]">
            Your payment was declined, cancelled, or timed out. No charge was
            confirmed and any reserved stock is released automatically.
          </p>
          {ref && (
            <p className="font-mono text-xs text-[var(--muted)]">
              Reference: {ref}
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link to="/" className="sw-btn-primary no-underline">
              Return to shop &amp; try again
            </Link>
          </div>
        </div>
      </main>

      <StoreFooter
        storeName={settings.storeName}
        whatsappNumber={settings.whatsappNumber}
        storeAddress={settings.storeAddress}
        deliveryNote={settings.deliveryNote}
        mapUrl={settings.mapUrl}
        showMapLink={settings.showMapLink}
        social={settings.social}
        seasonalTheme={activeSeasonalTheme}
        decorHeaderFooter={settings.seasonal.decorHeaderFooter}
        seasonalEnabled={seasonalEnabled}
      />
    </div>
  );
}
