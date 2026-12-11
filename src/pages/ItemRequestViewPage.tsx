import { ArrowLeft, Calendar, ExternalLink, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PromoTopBar } from '../components/PromoTopBar';
import { StoreFooter } from '../components/StoreFooter';
import { StoreHeader } from '../components/StoreHeader';
import { fetchItemRequest } from '../lib/api';
import { useStore } from '../lib/StoreContext';
import { useTheme } from '../lib/useTheme';
import { sanitizeDigits, type ItemRequest } from '../shared/types';

export function ItemRequestViewPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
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

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<ItemRequest | null>(null);
  const [activePhoto, setActivePhoto] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setError('Invalid request link.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchItemRequest(id)
      .then((res) => {
        if (!cancelled) {
          setRequest(res.request);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Could not load this request.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const waDigits = sanitizeDigits(settings.whatsappNumber);
  const waReplyHref =
    waDigits && request
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
          `Following up on item request ${request.id}: "${request.message}"`
        )}`
      : null;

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

      <main className="sw-wrap py-8">
        <div className="mb-5">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-bold text-[var(--ink)] no-underline transition hover:border-[var(--ink)]"
          >
            <ArrowLeft size={16} />
            <span>Back to shop</span>
          </Link>
        </div>

        {loading ? (
          <div className="mx-auto flex max-w-xl items-center justify-center gap-2.5 rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-10 text-[var(--muted)]">
            <Loader2 size={20} className="animate-spin" />
            <span>Loading item request…</span>
          </div>
        ) : error || !request ? (
          <div className="mx-auto max-w-xl space-y-4 rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-8 text-center">
            <h1 className="font-display text-2xl font-extrabold">
              Request not found
            </h1>
            <p className="text-sm text-[var(--muted)]">
              {error || 'This item request link may have been removed.'}
            </p>
            <Link to="/" className="sw-btn-primary inline-block no-underline">
              Browse store
            </Link>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-5 rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-4">
              <div>
                <p className="m-0 font-mono text-xs text-[var(--muted)]">
                  Request ID: {request.id}
                </p>
                <h1 className="font-display mt-1 text-2xl font-extrabold">
                  Shopper Item Request
                </h1>
              </div>

              <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                <Calendar size={14} />
                <span>{new Date(request.createdAt).toLocaleString()}</span>
              </div>
            </div>

            <div className="space-y-2 rounded-[14px] border border-[var(--line)] bg-[var(--bg)] p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                Looking for
              </div>
              <p className="m-0 whitespace-pre-line text-[15px] leading-relaxed text-[var(--ink)]">
                {request.message}
              </p>
              {request.searchQuery && (
                <p className="m-0 pt-1 text-xs text-[var(--muted)]">
                  Store search: &ldquo;{request.searchQuery}&rdquo;
                </p>
              )}
            </div>

            {request.images.length > 0 ? (
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                  Attached photos ({request.images.length})
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {request.images.map((src, i) => (
                    <button
                      key={`${i}-${src.slice(0, 24)}`}
                      type="button"
                      onClick={() => setActivePhoto(src)}
                      className="group relative aspect-square w-full cursor-pointer overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--bg)] p-0"
                    >
                      <img
                        src={src}
                        alt={`Item request photo ${i + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="m-0 text-sm text-[var(--muted)]">
                No photos were attached to this request.
              </p>
            )}

            {waReplyHref && (
              <div className="pt-2">
                <a
                  href={waReplyHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-[12px] bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-[var(--aink)] no-underline transition hover:brightness-110"
                >
                  <ExternalLink size={15} />
                  <span>Open in WhatsApp</span>
                </a>
              </div>
            )}
          </div>
        )}
      </main>

      {activePhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setActivePhoto(null)}
        >
          <img
            src={activePhoto}
            alt="Full size preview"
            referrerPolicy="no-referrer"
            className="max-h-[90vh] max-w-[92vw] rounded-[14px] object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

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
