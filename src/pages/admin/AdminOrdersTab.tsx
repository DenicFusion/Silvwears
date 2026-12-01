import { CheckCircle2, Plus, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import {
  adminCreateManualOrder,
  adminRecordRefund,
  adminUpdateOrderStatus,
} from '../../lib/api';
import {
  getProductSizes,
  MANUAL_PAYMENT_METHODS,
  ORDER_STATUSES,
} from '../../shared/defaults';
import {
  formatMoney,
  majorToCents,
  sanitizeDigits,
  type Order,
  type OrderStatus,
  type Product,
  type StorePublicSettings,
} from '../../shared/types';

interface AdminOrdersTabProps {
  orders: Order[];
  products: Product[];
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
  const lines = o.items.map(
    (i) =>
      `${i.qty} x ${i.name}${i.size ? ` (Size: ${i.size})` : ''} ${formatMoney(i.qty * i.priceCents, o.currency)}`
  );
  return [
    `${storeName} receipt ${o.orderNo}`,
    formatDate(o.createdAt),
    ...lines,
    `Total: ${formatMoney(o.totalCents, o.currency)} (${o.paymentMethod})`,
    o.paymentVerified ? 'Status: Verified Paid' : `Status: ${o.status}`,
    'Thank you!',
  ].join('\n');
}

export function AdminOrdersTab({
  orders,
  products,
  settings,
  onRefresh,
  onMessage,
}: AdminOrdersTabProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  // Manual order draft state
  const [draftName, setDraftName] = useState('');
  const [draftEmail, setDraftEmail] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftPay, setDraftPay] = useState(MANUAL_PAYMENT_METHODS[0]);
  const [draftNote, setDraftNote] = useState('');
  const [draftItems, setDraftItems] = useState<
    Array<{ productId: string; size?: string; qty: number }>
  >([]);
  const [selectedProdId, setSelectedProdId] = useState(products[0]?.id || '');
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedQty, setSelectedQty] = useState(1);
  const [saving, setSaving] = useState(false);

  // Refund modal/inline state
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [refundAmountMajor, setRefundAmountMajor] = useState('');
  const [refundReason, setRefundReason] = useState('');

  const selectedProduct = products.find(
    (p) => p.id === (selectedProdId || products[0]?.id)
  );
  const selectedProductSizes = selectedProduct
    ? getProductSizes(selectedProduct)
    : [];

  const addDraftItem = () => {
    const pid = selectedProdId || products[0]?.id;
    if (!pid) return;
    const qty = Math.max(1, Number(selectedQty) || 1);
    const size =
      selectedProductSizes.length > 0
        ? selectedSize || selectedProductSizes[0]
        : undefined;
    setDraftItems((prev) => {
      const existing = prev.find((x) => x.productId === pid && x.size === size);
      if (existing) {
        return prev.map((x) =>
          x.productId === pid && x.size === size ? { ...x, qty: x.qty + qty } : x
        );
      }
      return [...prev, { productId: pid, ...(size ? { size } : {}), qty }];
    });
  };

  const draftTotalCents = draftItems.reduce((sum, item) => {
    const prod = products.find((p) => p.id === item.productId);
    return sum + (prod ? prod.priceCents * item.qty : 0);
  }, 0);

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
      onMessage(
        `${order.orderNo} updated to ${status}${status === 'Cancelled' ? ' (stock restocked)' : ''}.`
      );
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

  if (creating) {
    return (
      <div className="space-y-4">
        <h3 className="font-display text-2xl font-extrabold">New manual order</h3>

        <div className="sw-card-surface space-y-3 p-4">
          <label className="block text-[13px] text-[var(--muted)]">
            Customer name
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              className="sw-admin-input mt-1"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[13px] text-[var(--muted)]">
              Phone (digits with country code)
              <input
                inputMode="tel"
                value={draftPhone}
                onChange={(e) => setDraftPhone(e.target.value)}
                className="sw-admin-input mt-1"
              />
            </label>
            <label className="block text-[13px] text-[var(--muted)]">
              Email (optional)
              <input
                type="email"
                value={draftEmail}
                onChange={(e) => setDraftEmail(e.target.value)}
                className="sw-admin-input mt-1"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[13px] text-[var(--muted)]">
              Payment method
              <select
                value={draftPay}
                onChange={(e) => setDraftPay(e.target.value)}
                className="sw-admin-input mt-1"
              >
                {MANUAL_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[13px] text-[var(--muted)]">
              Note
              <input
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                className="sw-admin-input mt-1"
              />
            </label>
          </div>
        </div>

        <h3 className="font-display text-xl font-extrabold">Items</h3>
        {draftItems.map((item, idx) => {
          const prod = products.find((p) => p.id === item.productId);
          return (
            <div
              key={`${item.productId}-${idx}`}
              className="sw-card-surface flex items-center justify-between gap-2 px-4 py-3"
            >
              <span>
                {item.qty} × {prod?.name || item.productId}
                {item.size ? ` (Size: ${item.size})` : ''}
              </span>
              <div className="flex items-center gap-3">
                <b>
                  {formatMoney((prod?.priceCents || 0) * item.qty, settings.currency)}
                </b>
                <button
                  type="button"
                  onClick={() =>
                    setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="sw-btn-outline px-3 py-1 text-xs"
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}

        <div className="sw-card-surface space-y-3 p-4">
          <div className="grid grid-cols-[1fr_90px] gap-2.5">
            <label className="block text-[13px] text-[var(--muted)]">
              Product
              <select
                value={selectedProdId || products[0]?.id || ''}
                onChange={(e) => {
                  setSelectedProdId(e.target.value);
                  setSelectedSize('');
                }}
                className="sw-admin-input mt-1"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatMoney(p.priceCents, settings.currency)})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[13px] text-[var(--muted)]">
              Qty
              <input
                type="number"
                min={1}
                value={selectedQty}
                onChange={(e) => setSelectedQty(Math.max(1, Number(e.target.value) || 1))}
                className="sw-admin-input mt-1"
              />
            </label>
          </div>
          {selectedProductSizes.length > 0 && (
            <label className="block text-[13px] text-[var(--muted)]">
              Size
              <select
                value={selectedSize || selectedProductSizes[0]}
                onChange={(e) => setSelectedSize(e.target.value)}
                className="sw-admin-input mt-1"
              >
                {selectedProductSizes.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" onClick={addDraftItem} className="sw-btn-outline">
            Add item
          </button>
        </div>

        <h3 className="font-display text-2xl font-extrabold">
          Total {formatMoney(draftTotalCents, settings.currency)}
        </h3>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveManualOrder}
            className="sw-btn-primary py-3"
          >
            {saving ? 'Saving…' : 'Save order'}
          </button>
          <button
            type="button"
            onClick={() => setCreating(false)}
            className="sw-btn-outline py-3"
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

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[auto_1fr]">
        <button
          type="button"
          onClick={() => {
            setSelectedProdId(products[0]?.id || '');
            setCreating(true);
          }}
          className="sw-btn-primary inline-flex items-center justify-center gap-1.5"
        >
          <Plus size={16} />
          <span>New manual order</span>
        </button>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search orders by #, customer, phone, or Korapay ref"
          className="sw-admin-input"
        />
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(['All', ...ORDER_STATUSES] as const).map((st) => (
          <button
            key={st}
            type="button"
            aria-pressed={statusFilter === st}
            onClick={() => setStatusFilter(st)}
            className="sw-chip"
          >
            {st}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="py-4 text-sm text-[var(--muted)]">
          No orders match this filter. Orders are never deleted — cancelling an
          order automatically restocks tracked items.
        </p>
      ) : (
        <div className="space-y-3">
          {filtered.map((o) => {
            const refundedCents = (o.refunds || []).reduce(
              (s, r) => s + r.amountCents,
              0
            );
            const waPhone = sanitizeDigits(o.customerPhone);
            return (
              <div key={o.id} className="sw-card-surface space-y-2.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="font-display text-lg">{o.orderNo}</b>
                    <span className="text-xs text-[var(--muted)]">
                      {formatDate(o.createdAt)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {o.paymentVerified && (
                      <span className="st-badge st-Paid">
                        <CheckCircle2 size={12} />
                        Verified Paid
                      </span>
                    )}
                    <span className={`st-badge st-${o.status}`}>{o.status}</span>
                  </div>
                </div>

                <div className="text-sm">
                  <b>{o.customerName}</b>
                  {o.customerPhone ? ` · ${o.customerPhone}` : ''}
                  {o.customerEmail ? ` · ${o.customerEmail}` : ''}
                </div>

                <div className="text-xs text-[var(--muted)]">
                  {o.items
                    .map((i) => `${i.qty} × ${i.name}${i.size ? ` (${i.size})` : ''}`)
                    .join(', ')}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <b>{formatMoney(o.totalCents, o.currency)}</b>
                  <span className="text-[var(--muted)]">
                    {o.paymentMethod}
                    {o.korapayReference ? ` · Ref: ${o.korapayReference}` : ''}
                  </span>
                </div>

                {o.note && (
                  <p className="text-xs text-[var(--muted)]">Note: {o.note}</p>
                )}

                {refundedCents > 0 && (
                  <div className="rounded-2xl bg-[var(--bg)] px-3 py-2 text-xs text-[#D6453D]">
                    <b>
                      Refunded: {formatMoney(refundedCents, o.currency)}
                    </b>{' '}
                    ({o.refunds.map((r) => r.reason).join('; ')})
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
                  <select
                    aria-label={`Order status for ${o.orderNo}`}
                    value={o.status}
                    onChange={(e) =>
                      handleStatusChange(o.id, e.target.value as OrderStatus)
                    }
                    className="sw-admin-input py-2 text-sm"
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
                      className="sw-btn-outline flex items-center justify-center py-2 text-center text-xs no-underline"
                    >
                      Send receipt on WhatsApp
                    </a>
                  ) : (
                    <span className="flex items-center justify-center text-xs text-[var(--muted)]">
                      No phone on file
                    </span>
                  )}

                  {refundedCents < o.totalCents && o.status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() =>
                        setRefundOrderId(refundOrderId === o.id ? null : o.id)
                      }
                      className="sw-btn-outline inline-flex items-center justify-center gap-1 py-2 text-xs"
                    >
                      <RotateCcw size={13} />
                      <span>Record refund</span>
                    </button>
                  )}
                </div>

                {refundOrderId === o.id && (
                  <div className="mt-2 space-y-2 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={refundAmountMajor}
                        onChange={(e) => setRefundAmountMajor(e.target.value)}
                        placeholder={`Amount (${o.currency})`}
                        className="sw-admin-input bg-[var(--surface)] text-sm"
                      />
                      <input
                        type="text"
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="Refund reason"
                        className="sw-admin-input bg-[var(--surface)] text-sm"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleRecordRefund(o.id)}
                        className="sw-btn-primary py-1.5 text-xs"
                      >
                        Confirm refund
                      </button>
                      <button
                        type="button"
                        onClick={() => setRefundOrderId(null)}
                        className="sw-btn-outline py-1.5 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
