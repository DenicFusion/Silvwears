import { CheckCircle2, Mail, Plus, RefreshCw, RotateCcw, Star } from 'lucide-react';
import { useState } from 'react';
import {
  adminCreateManualOrder,
  adminRecordRefund,
  adminSendOrderFollowUp,
  adminUpdateOrderStatus,
  adminVerifyOrderKorapay,
} from '../../lib/api';
import {
  getProductSizes,
  MANUAL_PAYMENT_METHODS,
  ORDER_STATUSES,
} from '../../shared/defaults';
import {
  calculateOrderPricing,
} from '../../shared/promotions';
import {
  formatMoney,
  majorToCents,
  sanitizeDigits,
  type Order,
  type OrderStatus,
  type Product,
  type Promotion,
  type StorePublicSettings,
} from '../../shared/types';

interface AdminOrdersTabProps {
  orders: Order[];
  products: Product[];
  promotions?: Promotion[];
  settings: StorePublicSettings;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function buildReceiptText(storeName: string, o: Order): string {
  const lines = o.items.map((i) => {
    const opts = [
      i.size ? `Size: ${i.size}` : '',
      i.color ? `Color: ${i.color}` : '',
    ].filter(Boolean);
    return `${i.qty} x ${i.name}${opts.length ? ` (${opts.join(', ')})` : ''} ${formatMoney(i.qty * i.priceCents, o.currency)}`;
  });
  const discountLine =
    (o.discountCents || 0) > 0
      ? [
          `Subtotal: ${formatMoney(o.subtotalCents || o.totalCents, o.currency)}`,
          `Discount${o.promotionTitle ? ` (${o.promotionTitle})` : ''}: -${formatMoney(o.discountCents || 0, o.currency)}`,
        ]
      : [];
  return [
    `${storeName} receipt ${o.orderNo}`,
    formatDate(o.createdAt),
    ...lines,
    ...discountLine,
    `Total: ${formatMoney(o.totalCents, o.currency)} (${o.paymentMethod})`,
    o.paymentVerified ? 'Status: Verified Paid' : `Status: ${o.status}`,
    'Thank you!',
  ].join('\n');
}

export function AdminOrdersTab({
  orders,
  products,
  promotions = [],
  settings,
  onRefresh,
  onMessage,
}: AdminOrdersTabProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  const [draftName, setDraftName] = useState('');
  const [draftEmail, setDraftEmail] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftPay, setDraftPay] = useState(MANUAL_PAYMENT_METHODS[0]);
  const [draftNote, setDraftNote] = useState('');
  const [draftItems, setDraftItems] = useState<
    Array<{ productId: string; size?: string; color?: string; qty: number }>
  >([]);
  const [selectedProdId, setSelectedProdId] = useState(products[0]?.id || '');
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedQty, setSelectedQty] = useState(1);
  const [saving, setSaving] = useState(false);

  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [refundAmountMajor, setRefundAmountMajor] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [verifyingOrderId, setVerifyingOrderId] = useState<string | null>(null);
  const [sendingFollowUpId, setSendingFollowUpId] = useState<string | null>(null);

  const selectedProduct = products.find(
    (p) => p.id === (selectedProdId || products[0]?.id)
  );
  const selectedProductSizes = selectedProduct
    ? getProductSizes(selectedProduct)
    : [];
  const selectedProductColors =
    selectedProduct && Array.isArray(selectedProduct.colors)
      ? selectedProduct.colors
      : [];

  const addDraftItem = () => {
    const pid = selectedProdId || products[0]?.id;
    if (!pid) return;
    const qty = Math.max(1, Number(selectedQty) || 1);
    const size =
      selectedProductSizes.length > 0
        ? selectedSize || selectedProductSizes[0]
        : undefined;
    const color =
      selectedProductColors.length > 0
        ? selectedColor || selectedProductColors[0].name
        : undefined;
    setDraftItems((prev) => {
      const existing = prev.find(
        (x) => x.productId === pid && x.size === size && x.color === color
      );
      if (existing) {
        return prev.map((x) =>
          x.productId === pid && x.size === size && x.color === color
            ? { ...x, qty: x.qty + qty }
            : x
        );
      }
      return [
        ...prev,
        {
          productId: pid,
          ...(size ? { size } : {}),
          ...(color ? { color } : {}),
          qty,
        },
      ];
    });
  };

  const draftPricing = calculateOrderPricing(
    draftItems
      .map((item) => {
        const prod = products.find((p) => p.id === item.productId);
        return prod ? { product: prod, qty: item.qty } : null;
      })
      .filter((x): x is { product: Product; qty: number } => x !== null),
    promotions
  );

  const handleSaveManualOrder = async () => {
    if (!draftName.trim() || draftItems.length === 0) {
      onMessage('Add a customer name and at least one item.');
      return;
    }
    setSaving(true);
    try {
      const { order } = await adminCreateManualOrder({
        customerName: draftName.trim(),
        customerEmail: draftEmail.trim(),
        customerPhone: draftPhone.trim(),
        paymentMethod: draftPay,
        note: draftNote.trim(),
        items: draftItems,
      });
      onMessage(`Saved order ${order.orderNo}.`);
      setCreating(false);
      setDraftName('');
      setDraftEmail('');
      setDraftPhone('');
      setDraftNote('');
      setDraftItems([]);
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not save order.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    try {
      const { order } = await adminUpdateOrderStatus(orderId, status);
      if (
        status === 'Delivered' &&
        order.customerEmail &&
        !order.reviewFollowUpSentAt &&
        !order.rating
      ) {
        onMessage(
          `${order.orderNo} marked Delivered — tap "Follow up ★" below to request a star rating.`
        );
      } else {
        onMessage(
          `${order.orderNo} updated to ${status}${status === 'Cancelled' ? ' (stock restocked)' : ''}.`
        );
      }
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  const handleRecordRefund = async (orderId: string) => {
    const cents = majorToCents(Number(refundAmountMajor));
    if (cents <= 0 || refundReason.trim().length < 2) {
      onMessage('Enter a refund amount and reason.');
      return;
    }
    try {
      const { order } = await adminRecordRefund(orderId, cents, refundReason.trim());
      onMessage(`Recorded refund on ${order.orderNo}.`);
      setRefundOrderId(null);
      setRefundAmountMajor('');
      setRefundReason('');
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not record refund.');
    }
  };

  const handleVerifyKorapay = async (order: Order) => {
    setVerifyingOrderId(order.id);
    try {
      const result = await adminVerifyOrderKorapay(order.id);
      onMessage(result.message);
      await onRefresh();
    } catch (err) {
      onMessage(
        err instanceof Error ? err.message : 'Could not verify with Korapay.'
      );
    } finally {
      setVerifyingOrderId(null);
    }
  };

  const handleSendFollowUp = async (order: Order) => {
    setSendingFollowUpId(order.id);
    try {
      const res = await adminSendOrderFollowUp(order.id);
      onMessage(res.message);
      await onRefresh();
    } catch (err) {
      onMessage(
        err instanceof Error ? err.message : 'Could not send follow-up email.'
      );
    } finally {
      setSendingFollowUpId(null);
    }
  };

  if (creating) {
    return (
      <div>
        <h3 className="mt-0!">New order</h3>

        <div className="sw-arow">
          <label className="sw-f">
            Customer name
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="sw-f">
              Phone, digits with country code
              <input
                inputMode="tel"
                value={draftPhone}
                onChange={(e) => setDraftPhone(e.target.value)}
              />
            </label>
            <label className="sw-f">
              Email (optional)
              <input
                type="email"
                value={draftEmail}
                onChange={(e) => setDraftEmail(e.target.value)}
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="sw-f">
              Payment
              <select
                value={draftPay}
                onChange={(e) => setDraftPay(e.target.value)}
              >
                {MANUAL_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="sw-f">
              Note
              <input
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
              />
            </label>
          </div>
        </div>

        <h3>Items</h3>
        {draftItems.map((item, idx) => {
          const prod = products.find((p) => p.id === item.productId);
          return (
            <div
              key={`${item.productId}-${idx}`}
              className="sw-arow flex! items-center justify-between gap-2"
            >
              <span>
                {item.qty} × {prod?.name || item.productId}
                {item.size || item.color
                  ? ` (${[item.size ? `Size: ${item.size}` : '', item.color ? `Color: ${item.color}` : ''].filter(Boolean).join(', ')})`
                  : ''}
              </span>
              <div className="flex items-center gap-2.5">
                <b>
                  {formatMoney((prod?.priceCents || 0) * item.qty, settings.currency)}
                </b>
                <button
                  type="button"
                  onClick={() =>
                    setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="sw-admx"
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}

        <div className="sw-arow">
          <div className="grid grid-cols-[1fr_90px] gap-2.5">
            <label className="sw-f">
              Product
              <select
                value={selectedProdId || products[0]?.id || ''}
                onChange={(e) => {
                  setSelectedProdId(e.target.value);
                  setSelectedSize('');
                  setSelectedColor('');
                }}
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatMoney(p.priceCents, settings.currency)})
                  </option>
                ))}
              </select>
            </label>
            <label className="sw-f">
              Qty
              <input
                type="number"
                min={1}
                value={selectedQty}
                onChange={(e) =>
                  setSelectedQty(Math.max(1, Number(e.target.value) || 1))
                }
              />
            </label>
          </div>
          {selectedProductSizes.length > 0 && (
            <label className="sw-f">
              Size
              <select
                value={selectedSize || selectedProductSizes[0]}
                onChange={(e) => setSelectedSize(e.target.value)}
              >
                {selectedProductSizes.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
            </label>
          )}
          {selectedProductColors.length > 0 && (
            <label className="sw-f">
              Color
              <select
                value={selectedColor || selectedProductColors[0].name}
                onChange={(e) => setSelectedColor(e.target.value)}
              >
                {selectedProductColors.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div>
            <button type="button" onClick={addDraftItem} className="sw-admx">
              Add item
            </button>
          </div>
        </div>

        <div className="my-3 space-y-1 text-sm">
          {draftPricing.discountCents > 0 && (
            <>
              <div className="flex justify-between text-[var(--muted)]">
                <span>Subtotal</span>
                <span>{formatMoney(draftPricing.subtotalCents, settings.currency)}</span>
              </div>
              <div className="flex justify-between font-medium text-[#2E9E6B]">
                <span>
                  Discount ({draftPricing.appliedPromotions.map((p) => p.title).join(', ')})
                </span>
                <span>−{formatMoney(draftPricing.discountCents, settings.currency)}</span>
              </div>
            </>
          )}
          <h3 className="m-0!">
            Total {formatMoney(draftPricing.finalTotalCents, settings.currency)}
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveManualOrder}
            className="sw-admp"
          >
            {saving ? 'Saving…' : 'Save order'}
          </button>
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="sw-admx"
          >
            Discard
          </button>
        </div>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = orders.filter(
    (o) =>
      (statusFilter === 'All' || o.status === statusFilter) &&
      `${o.orderNo} ${o.customerName} ${o.customerPhone} ${o.customerEmail} ${o.korapayReference || ''}`
        .toLowerCase()
        .includes(q)
  );

  const ratedOrders = orders.filter((o) => typeof o.rating === 'number' && o.rating >= 1);
  const avgRating =
    ratedOrders.length > 0
      ? (
          ratedOrders.reduce((sum, o) => sum + (o.rating || 0), 0) /
          ratedOrders.length
        ).toFixed(1)
      : null;

  return (
    <div>
      <div className="grid grid-cols-2 items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            setSelectedProdId(products[0]?.id || '');
            setCreating(true);
          }}
          className="sw-admp"
        >
          <Plus size={14} />
          <span>New order</span>
        </button>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search orders"
          className="sw-si"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="sw-subtabs">
          {(['All', ...ORDER_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              aria-pressed={statusFilter === st}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </button>
          ))}
        </div>
        {avgRating && (
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--muted)] tabular-nums">
            <Star size={13} className="fill-amber-400 text-amber-400" />
            <b className="text-[var(--ink)]">{avgRating}</b>
            <span>· {ratedOrders.length} review{ratedOrders.length === 1 ? '' : 's'}</span>
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <p className="sw-admmsg px-0!">
          No orders here yet. Log every WhatsApp order so your records stay
          complete. Orders are never deleted, only cancelled.
        </p>
      ) : (
        filtered.map((o) => {
          const refundedCents = (o.refunds || []).reduce(
            (s, r) => s + r.amountCents,
            0
          );
          const waPhone = sanitizeDigits(o.customerPhone);
          return (
            <div key={o.id} className="sw-arow">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>{o.orderNo}</b>
                <span className="text-xs text-[var(--muted)]">
                  {formatDate(o.createdAt)}
                </span>
                <div className="flex items-center gap-1.5">
                  {o.paymentVerified && (
                    <span className="st-badge st-Paid">
                      <CheckCircle2 size={11} />
                      Verified
                    </span>
                  )}
                  <span className={`st-badge st-${o.status}`}>{o.status}</span>
                </div>
              </div>

              <div>
                {o.customerName}
                {o.customerPhone ? ` · ${o.customerPhone}` : ''}
                {o.customerEmail ? ` · ${o.customerEmail}` : ''}
              </div>

              <div className="text-xs text-[var(--muted)]">
                {o.items
                  .map((i) => {
                    const opts = [i.size, i.color].filter(Boolean).join(', ');
                    return `${i.qty} × ${i.name}${opts ? ` (${opts})` : ''}`;
                  })
                  .join(', ')}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-2">
                  <b>{formatMoney(o.totalCents, o.currency)}</b>
                  {(o.discountCents || 0) > 0 && (
                    <span className="text-xs font-medium text-[#2E9E6B]">
                      −{formatMoney(o.discountCents || 0, o.currency)}
                      {o.promotionTitle ? ` (${o.promotionTitle})` : ' discount'}
                    </span>
                  )}
                </div>
                <span className="text-xs text-[var(--muted)]">
                  {o.paymentMethod}
                  {o.korapayReference ? ` · Ref: ${o.korapayReference}` : ''}
                </span>
              </div>

              {o.note && (
                <div className="text-xs text-[var(--muted)]">{o.note}</div>
              )}

              {typeof o.rating === 'number' && o.rating >= 1 ? (
                <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-0.5" aria-label={`${o.rating} out of 5 stars`}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          size={12}
                          className={
                            star <= (o.rating || 0)
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-[var(--line)]'
                          }
                        />
                      ))}
                    </div>
                    <b className="tabular-nums text-[var(--ink)]">{o.rating}/5</b>
                    {o.reviewedAt && (
                      <span className="text-[var(--muted)]">
                        · {formatDate(o.reviewedAt)}
                      </span>
                    )}
                  </div>
                  {o.reviewComment && (
                    <p className="mt-1 mb-0 text-[var(--ink)]">
                      &ldquo;{o.reviewComment}&rdquo;
                    </p>
                  )}
                </div>
              ) : o.reviewFollowUpSentAt ? (
                <div className="text-xs text-[var(--muted)]">
                  Review follow-up sent · {formatDate(o.reviewFollowUpSentAt)}
                </div>
              ) : null}

              {refundedCents > 0 && (
                <div className="rounded-lg bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[#D6453D]">
                  <b>Refunded: {formatMoney(refundedCents, o.currency)}</b> (
                  {o.refunds.map((r) => r.reason).join('; ')})
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  aria-label={`Order status for ${o.orderNo}`}
                  value={o.status}
                  onChange={(e) =>
                    handleStatusChange(o.id, e.target.value as OrderStatus)
                  }
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                {waPhone ? (
                  <a
                    href={`https://wa.me/${waPhone}?text=${encodeURIComponent(buildReceiptText(settings.storeName, o))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sw-admx"
                  >
                    Send receipt
                  </a>
                ) : (
                  <span className="flex items-center justify-center text-xs text-[var(--muted)]">
                    No phone
                  </span>
                )}

                {o.status === 'Delivered' && o.customerEmail && (
                  <button
                    type="button"
                    disabled={sendingFollowUpId === o.id}
                    onClick={() => handleSendFollowUp(o)}
                    className="sw-admx"
                  >
                    <Mail size={12} />
                    <span>
                      {sendingFollowUpId === o.id
                        ? 'Sending…'
                        : o.reviewFollowUpSentAt
                          ? 'Resend follow-up ★'
                          : 'Follow up ★'}
                    </span>
                  </button>
                )}

                {refundedCents < o.totalCents && o.status !== 'Cancelled' ? (
                  <button
                    type="button"
                    onClick={() =>
                      setRefundOrderId(refundOrderId === o.id ? null : o.id)
                    }
                    className="sw-admx"
                  >
                    <RotateCcw size={12} />
                    <span>Record refund</span>
                  </button>
                ) : null}

                {!o.paymentVerified &&
                  (Boolean(o.korapayReference) ||
                    o.paymentMethod?.startsWith('Korapay')) && (
                    <button
                      type="button"
                      disabled={verifyingOrderId === o.id}
                      onClick={() => handleVerifyKorapay(o)}
                      className="sw-admx"
                    >
                      <RefreshCw
                        size={12}
                        className={verifyingOrderId === o.id ? 'animate-spin' : ''}
                      />
                      <span>
                        {verifyingOrderId === o.id ? 'Checking…' : 'Verify Korapay'}
                      </span>
                    </button>
                  )}
              </div>

              {refundOrderId === o.id && (
                <div className="mt-1 space-y-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={refundAmountMajor}
                      onChange={(e) => setRefundAmountMajor(e.target.value)}
                      placeholder={`Amount (${o.currency})`}
                      className="sw-si bg-[var(--surface)]!"
                    />
                    <input
                      type="text"
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder="Refund reason"
                      className="sw-si bg-[var(--surface)]!"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleRecordRefund(o.id)}
                      className="sw-admp"
                    >
                      Confirm refund
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefundOrderId(null)}
                      className="sw-admx"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
