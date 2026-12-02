import { Clock } from 'lucide-react';
import {
  formatMoney,
  type Expense,
  type Order,
  type Product,
  type StorePublicSettings,
} from '../../shared/types';

interface AdminDashboardTabProps {
  orders: Order[];
  expenses: Expense[];
  products: Product[];
  settings: StorePublicSettings;
  onReleaseExpired: () => Promise<void>;
  releasing: boolean;
}

const DAY_MS = 86_400_000;

export function AdminDashboardTab({
  orders,
  expenses,
  products,
  settings,
  onReleaseExpired,
  releasing,
}: AdminDashboardTabProps) {
  const now = Date.now();
  const cutoff30 = now - 30 * DAY_MS;

  const liveOrders30 = orders.filter(
    (o) => o.status !== 'Cancelled' && o.createdAt >= cutoff30
  );
  const expenses30 = expenses.filter((e) => e.ts >= cutoff30);

  const revenueCents = liveOrders30.reduce((sum, o) => {
    const refunded = (o.refunds || []).reduce((r, x) => r + x.amountCents, 0);
    return sum + Math.max(0, o.totalCents - refunded);
  }, 0);

  const grossProfitCents = liveOrders30.reduce((sum, o) => {
    const itemMargin = o.items.reduce(
      (s, i) => s + (i.priceCents - (i.costCents || 0)) * i.qty,
      0
    );
    const refunded = (o.refunds || []).reduce((r, x) => r + x.amountCents, 0);
    return sum + (itemMargin - refunded);
  }, 0);

  const expenseCents = expenses30.reduce((sum, e) => sum + e.amountCents, 0);
  const netProfitCents = grossProfitCents - expenseCents;
  const openOrdersCount = orders.filter(
    (o) => o.status === 'New' || o.status === 'Paid' || o.status === 'Packed'
  ).length;

  // 7-day daily revenue chart
  const days: Array<{ label: string; cents: number }> = [];
  let maxDayCents = 1;
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const start = d.getTime() - i * DAY_MS;
    const end = start + DAY_MS;
    const dayCents = orders
      .filter(
        (o) => o.status !== 'Cancelled' && o.createdAt >= start && o.createdAt < end
      )
      .reduce((s, o) => s + o.totalCents, 0);
    maxDayCents = Math.max(maxDayCents, dayCents);
    days.push({
      label: new Date(start).toLocaleDateString(undefined, { weekday: 'short' }),
      cents: dayCents,
    });
  }

  // Best sellers (30d)
  const sellerMap = new Map<string, number>();
  liveOrders30.forEach((o) => {
    o.items.forEach((i) => {
      sellerMap.set(i.name, (sellerMap.get(i.name) || 0) + i.qty);
    });
  });
  const bestSellers = Array.from(sellerMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const lowThreshold = settings.lowStockThreshold ?? 3;
  const lowStock = products.filter(
    (p) =>
      p.status !== 'draft' &&
      typeof p.stockQty === 'number' &&
      p.stockQty <= lowThreshold
  );

  const kpis = [
    { label: 'Revenue, 30 days', value: formatMoney(revenueCents, settings.currency) },
    { label: 'Orders, 30 days', value: String(liveOrders30.length) },
    { label: 'Gross profit', value: formatMoney(grossProfitCents, settings.currency) },
    { label: 'Expenses, 30 days', value: formatMoney(expenseCents, settings.currency) },
    { label: 'Net profit', value: formatMoney(netProfitCents, settings.currency) },
    { label: 'Open orders', value: String(openOrdersCount) },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {kpis.map((k) => (
          <div key={k.label} className="sw-card-surface p-3.5">
            <small className="text-[13px] text-[var(--muted)]">{k.label}</small>
            <b className="font-display mt-1 block text-[26px] font-extrabold">
              {k.value}
            </b>
          </div>
        ))}
      </div>

      <div>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="font-display text-2xl font-extrabold">Last 7 days</h3>
          <button
            type="button"
            disabled={releasing}
            onClick={onReleaseExpired}
            className="sw-btn-outline inline-flex items-center gap-1.5 text-xs"
          >
            <Clock size={14} />
            <span>
              {releasing ? 'Cleaning up…' : 'Release expired reservations'}
            </span>
          </button>
        </div>

        <div className="sw-card-surface flex h-[150px] items-end gap-2 p-4">
          {days.map((d) => {
            const pct = Math.max(4, Math.round((d.cents / maxDayCents) * 82));
            return (
              <div
                key={d.label}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1.5 text-[11px] text-[var(--muted)]"
                title={`${d.label}: ${formatMoney(d.cents, settings.currency)}`}
              >
                <div
                  className="w-full rounded-t-[10px] rounded-b-[4px] bg-[var(--accent)] transition-all"
                  style={{ height: `${pct}%` }}
                />
                <span>{d.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="font-display mb-2.5 text-2xl font-extrabold">Best sellers</h3>
        {bestSellers.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            Sales will show here once customers place orders.
          </p>
        ) : (
          <div className="space-y-2">
            {bestSellers.map(([name, qty]) => (
              <div
                key={name}
                className="sw-card-surface flex items-center justify-between px-4 py-3"
              >
                <span>{name}</span>
                <b>{qty} sold</b>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="font-display mb-2.5 text-2xl font-extrabold">
          Low stock (≤ {lowThreshold})
        </h3>
        {lowStock.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Nothing is running low.</p>
        ) : (
          <div className="space-y-2">
            {lowStock.map((p) => (
              <div
                key={p.id}
                className="sw-card-surface flex items-center justify-between px-4 py-3"
              >
                <span>{p.name}</span>
                <b className="text-[#D6453D]">{p.stockQty} left</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
