import { CheckCircle2, Star } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { StoreFooter } from '../components/StoreFooter';
import {
  fetchPublicOrderReview,
  submitPublicOrderReview,
  type PublicOrderReviewData,
} from '../lib/api';
import { useStore } from '../lib/StoreContext';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Fair',
  3: 'Good',
  4: 'Very good',
  5: 'Loved it',
};

export function OrderReviewPage() {
  const { settings } = useStore();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const initialStarsParam = Number(searchParams.get('stars') || 0);
  const prefillStars =
    initialStarsParam >= 1 && initialStarsParam <= 5
      ? Math.round(initialStarsParam)
      : 5;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [orderInfo, setOrderInfo] = useState<PublicOrderReviewData | null>(
    null
  );
  const [rating, setRating] = useState<number>(prefillStars);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('This review link is missing its verification token.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    fetchPublicOrderReview(token)
      .then((data) => {
        if (cancelled) return;
        setOrderInfo(data);
        if (typeof data.rating === 'number' && data.rating >= 1) {
          setRating(data.rating);
          setComment(data.reviewComment || '');
          setSubmitted(true);
        } else {
          setRating(prefillStars);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'This review link is invalid or expired.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, prefillStars]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || rating < 1 || rating > 5) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await submitPublicOrderReview({
        token,
        rating,
        comment: comment.trim(),
      });
      setOrderInfo((prev) =>
        prev
          ? {
              ...prev,
              rating: res.rating,
              reviewComment: res.reviewComment,
              reviewedAt: res.reviewedAt,
            }
          : prev
      );
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save your rating right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sw-header">
        <div className="sw-pill-bar">
          <Link to="/" className="sw-logo">
            <BrandMark />
            <span>
              {settings.storeName.split(/\s+/)[0] || 'Silv'}{' '}
              <span className="sw-logo-accent">
                {settings.storeName.split(/\s+/).slice(1).join(' ') || 'Wears'}
              </span>
            </span>
          </Link>
          <Link
            to="/#shop"
            className="text-sm font-semibold text-[var(--ink)] no-underline hover:underline"
          >
            Back to store
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-10">
        {loading ? (
          <div className="sw-card-surface p-7 text-center">
            <h1 className="font-display text-2xl font-extrabold">
              Loading your order…
            </h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Just a moment while we fetch your order details.
            </p>
          </div>
        ) : error && !orderInfo ? (
          <div className="sw-card-surface p-7 text-center">
            <h1 className="font-display text-2xl font-extrabold">
              Review link unavailable
            </h1>
            <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
            <Link
              to="/"
              className="sw-btn-primary mt-5 inline-flex min-h-[44px] items-center justify-center no-underline"
            >
              Visit store
            </Link>
          </div>
        ) : orderInfo ? (
          <div className="sw-card-surface p-6 sm:p-8">
            <div className="text-xs font-semibold text-[var(--accent)]">
              Order {orderInfo.orderNo} · Delivered
            </div>
            <h1 className="font-display mt-2 text-2xl font-extrabold sm:text-3xl">
              {submitted
                ? `Thank you, ${orderInfo.customerFirstName}`
                : `How was your order, ${orderInfo.customerFirstName}?`}
            </h1>

            <div className="mt-4 border-t border-[var(--line)] pt-3 text-xs text-[var(--muted)]">
              {orderInfo.items
                .map((it) => {
                  const opts = [it.size, it.color].filter(Boolean).join(', ');
                  return `${it.qty} × ${it.name}${opts ? ` (${opts})` : ''}`;
                })
                .join(' · ')}
            </div>

            {submitted ? (
              <div className="mt-6 space-y-4">
                <div className="flex items-center gap-2 text-[#2E9E6B]">
                  <CheckCircle2 size={20} className="shrink-0" />
                  <span className="text-sm font-semibold">
                    Your {rating}/5 star rating has been saved
                  </span>
                </div>

                <div
                  className="flex items-center gap-1.5"
                  aria-label={`${rating} out of 5 stars`}
                >
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      size={26}
                      className={
                        star <= rating
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[var(--line)]'
                      }
                    />
                  ))}
                  <span className="ml-2 text-sm font-medium text-[var(--muted)]">
                    {RATING_LABELS[rating]}
                  </span>
                </div>

                {comment && (
                  <p className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3.5 text-sm text-[var(--ink)]">
                    &ldquo;{comment}&rdquo;
                  </p>
                )}

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="sw-btn-outline min-h-[44px]"
                  >
                    Edit rating
                  </button>
                  <Link
                    to="/"
                    className="sw-btn-primary inline-flex min-h-[44px] items-center justify-center no-underline"
                  >
                    Continue shopping
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                <div>
                  <span className="mb-2 block text-xs font-semibold text-[var(--muted)]">
                    Tap to rate
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= rating;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                          aria-pressed={rating === star}
                          className={`grid h-12 w-12 cursor-pointer place-items-center rounded-xl border transition-transform active:scale-95 ${
                            active
                              ? 'border-amber-400/60 bg-amber-400/10'
                              : 'border-[var(--line)] bg-[var(--bg)]'
                          }`}
                        >
                          <Star
                            size={24}
                            className={
                              active
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-[var(--muted)]'
                            }
                          />
                        </button>
                      );
                    })}
                    <span className="ml-1 text-sm font-semibold text-[var(--ink)]">
                      {rating}/5 · {RATING_LABELS[rating]}
                    </span>
                  </div>
                </div>

                <label className="sw-f text-sm">
                  Share your thoughts (optional)
                  <textarea
                    rows={3}
                    maxLength={1000}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="How was the fit, fabric, and delivery?"
                    className="mt-1"
                  />
                </label>

                {error && (
                  <p className="text-xs font-medium text-[#D6453D]">{error}</p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="sw-btn-primary min-h-[44px] w-full sm:w-auto"
                >
                  {submitting ? 'Submitting…' : 'Submit rating'}
                </button>
              </form>
            )}
          </div>
        ) : null}
      </main>

      <StoreFooter
        storeName={settings.storeName}
        whatsappNumber={settings.whatsappNumber}
        storeAddress={settings.storeAddress}
        deliveryNote={settings.deliveryNote}
        mapUrl={settings.mapUrl}
        showMapLink={settings.showMapLink}
        social={settings.social}
      />
    </div>
  );
}
