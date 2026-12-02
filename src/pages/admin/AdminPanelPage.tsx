import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  adminCreateExpense,
  adminDeleteExpense,
  adminReleaseExpiredOrders,
  fetchAdminBootstrap,
  verifyAdminSession,
  type AdminBootstrapPayload,
} from '../../lib/api';
import {
  auth,
  onAuthStateChanged,
  signOut,
  type User,
} from '../../lib/firebaseClient';
import { useTheme } from '../../lib/useTheme';
import { EXPENSE_CATEGORIES } from '../../shared/defaults';
import {
  formatMoney,
  majorToCents,
  sanitizeDigits,
  type ExpenseCategory,
} from '../../shared/types';
import { AdminDashboardTab } from './AdminDashboardTab';
import { AdminLoginView } from './AdminLoginView';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminProductsTab, type AdminToastTone } from './AdminProductsTab';
import { AdminSettingsTab } from './AdminSettingsTab';

interface AdminToast {
  id: number;
  text: string;
  tone: AdminToastTone;
}

const ADMIN_TABS = [
  'Dashboard',
  'Orders',
  'Products',
  'Customers',
  'Expenses',
  'Activity',
  'Settings',
] as const;

type AdminTab = (typeof ADMIN_TABS)[number];

function tabFromSlug(slug: string | undefined): AdminTab {
  if (!slug) return 'Dashboard';
  const match = ADMIN_TABS.find(
    (t) => t.toLowerCase() === slug.trim().toLowerCase()
  );
  return match || 'Dashboard';
}

export function AdminPanelPage() {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authorizedEmail, setAuthorizedEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [data, setData] = useState<AdminBootstrapPayload | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(
    'All changes save live to Firestore and are logged automatically.'
  );
  const [toasts, setToasts] = useState<AdminToast[]>([]);
  const [releasing, setReleasing] = useState(false);

  const showToast = useCallback(
    (text: string, tone: AdminToastTone = 'info') => {
      setStatusMessage(text);
      const id = Date.now() + Math.floor(Math.random() * 10000);
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Customers search & Expenses form state
  const [customerSearch, setCustomerSearch] = useState('');
  const [expCat, setExpCat] = useState<ExpenseCategory>(EXPENSE_CATEGORIES[0]);
  const [expAmt, setExpAmt] = useState('');
  const [expNote, setExpNote] = useState('');
  const [confirmDelExp, setConfirmDelExp] = useState<string | null>(null);

  const activeTab = tabFromSlug(section);

  // Set noindex meta tag whenever inside /admin*
  useEffect(() => {
    const prevRobots = document.querySelector('meta[name="robots"]');
    const meta = prevRobots || document.createElement('meta');
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex, nofollow, noarchive');
    if (!prevRobots) {
      document.head.appendChild(meta);
    }
    const prevTitle = document.title;
    document.title = `Admin — Silv Wears`;
    return () => {
      document.title = prevTitle;
      if (!prevRobots) {
        meta.remove();
      } else {
        prevRobots.setAttribute('content', 'index, follow');
      }
    };
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoadingData(true);
    setLoadError(null);
    try {
      const payload = await fetchAdminBootstrap();
      setData({
        ...payload,
        products: Array.isArray(payload.products) ? payload.products : [],
        orders: Array.isArray(payload.orders) ? payload.orders : [],
        expenses: Array.isArray(payload.expenses) ? payload.expenses : [],
        logs: Array.isArray(payload.logs) ? payload.logs : [],
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not load store records.'
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);

      if (!user) {
        setAuthorizedEmail(null);
        setData(null);
        setAuthReady(true);
        return;
      }

      setAuthError(null);
      try {
        const verified = await verifyAdminSession();
        setAuthorizedEmail(verified.email);
        setAuthReady(true);
        await loadBootstrap();
      } catch (err) {
        setAuthorizedEmail(null);
        setData(null);
        setAuthError(
          err instanceof Error
            ? err.message
            : 'This account is not authorized to access the admin panel.'
        );
        await signOut(auth).catch(() => {});
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [loadBootstrap]);

  const customers = useMemo(() => {
    if (!data) return [];
    const map = new Map<
      string,
      {
        name: string;
        phone: string;
        email: string;
        count: number;
        totalCents: number;
        lastTs: number;
      }
    >();
    data.orders
      .filter((o) => o.status !== 'Cancelled')
      .slice()
      .reverse()
      .forEach((o) => {
        const key = o.customerEmail || sanitizeDigits(o.customerPhone) || o.customerName;
        const curr = map.get(key) || {
          name: o.customerName,
          phone: o.customerPhone,
          email: o.customerEmail,
          count: 0,
          totalCents: 0,
          lastTs: 0,
        };
        curr.count += 1;
        curr.totalCents += o.totalCents;
        curr.lastTs = Math.max(curr.lastTs, o.createdAt);
        curr.name = o.customerName;
        map.set(key, curr);
      });
    const q = customerSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((c) => `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q))
      .sort((a, b) => b.totalCents - a.totalCents);
  }, [data, customerSearch]);

  const handleReleaseExpired = async () => {
    setReleasing(true);
    try {
      const res = await adminReleaseExpiredOrders();
      showToast(
        res.released > 0
          ? `Released ${res.released} expired unpaid reservation(s) and restored stock.`
          : 'No expired unpaid reservations found.',
        'ok'
      );
      await loadBootstrap();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not run cleanup.',
        'err'
      );
    } finally {
      setReleasing(false);
    }
  };

  const handleAddExpense = async () => {
    const cents = majorToCents(Number(expAmt));
    if (cents <= 0) {
      showToast('Enter an expense amount greater than zero.', 'err');
      return;
    }
    try {
      await adminCreateExpense({
        cat: expCat,
        amountCents: cents,
        note: expNote.trim(),
      });
      setExpAmt('');
      setExpNote('');
      showToast('Expense recorded.', 'ok');
      await loadBootstrap();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not record expense.',
        'err'
      );
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (confirmDelExp !== id) {
      setConfirmDelExp(id);
      return;
    }
    try {
      await adminDeleteExpense(id);
      setConfirmDelExp(null);
      showToast('Expense deleted.', 'ok');
      await loadBootstrap();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not delete expense.',
        'err'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setAuthorizedEmail(null);
    setData(null);
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 text-[var(--muted)]">
        <Loader2 size={20} className="animate-spin" />
        <span>Verifying session…</span>
      </div>
    );
  }

  if (!firebaseUser || !authorizedEmail) {
    return <AdminLoginView externalError={authError} />;
  }

  return (
    <div className="min-h-screen px-4 pt-3.5 pb-12">
      <div className="mx-auto max-w-[780px]">
        {/* Sticky Admin Top Bar */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2.5 bg-[var(--bg)] py-2.5">
          <div>
            <h1 className="font-display text-[30px] font-extrabold">Admin</h1>
            <p className="text-xs text-[var(--muted)]">{authorizedEmail}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color mode"
              className="sw-btn-outline flex h-9 w-9 items-center justify-center p-0"
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              type="button"
              onClick={loadBootstrap}
              disabled={loadingData}
              className="sw-btn-outline inline-flex items-center gap-1.5 text-xs"
            >
              <RefreshCw size={14} className={loadingData ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>

            <Link
              to="/"
              className="sw-btn-outline inline-flex items-center gap-1.5 text-xs no-underline"
            >
              <span>Storefront</span>
              <ExternalLink size={13} />
            </Link>

            <button
              type="button"
              onClick={handleSignOut}
              className="sw-btn-primary inline-flex items-center gap-1.5 text-xs"
            >
              <LogOut size={14} />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        {/* Pill Tabs */}
        <nav
          aria-label="Admin sections"
          className="mb-3 flex gap-1.5 overflow-x-auto pb-1"
        >
          {ADMIN_TABS.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={activeTab === t}
              onClick={() => navigate(`/admin/${t.toLowerCase()}`)}
              className="sw-chip"
            >
              {t}
            </button>
          ))}
        </nav>

        <p role="status" className="mb-4 text-sm text-[var(--muted)]">
          {statusMessage}
        </p>

        {loadError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-3 rounded-3xl border border-[#D6453D]/40 bg-[var(--surface)] p-4 text-sm"
          >
            <AlertTriangle size={20} className="mt-0.5 shrink-0 text-[#D6453D]" />
            <div className="space-y-1">
              <p className="font-bold text-[#D6453D]">Could not load Firestore data</p>
              <p className="text-[var(--muted)]">{loadError}</p>
            </div>
          </div>
        )}

        {!data && loadingData ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[var(--muted)]">
            <Loader2 size={20} className="animate-spin" />
            <span>Loading store data…</span>
          </div>
        ) : data ? (
          <main>
            {activeTab === 'Dashboard' && (
              <AdminDashboardTab
                orders={data.orders}
                expenses={data.expenses}
                products={data.products}
                settings={data.settings}
                onReleaseExpired={handleReleaseExpired}
                releasing={releasing}
              />
            )}

            {activeTab === 'Orders' && (
              <AdminOrdersTab
                orders={data.orders}
                products={data.products}
                settings={data.settings}
                onRefresh={loadBootstrap}
                onMessage={(msg) => showToast(msg, 'info')}
              />
            )}

            {activeTab === 'Products' && (
              <AdminProductsTab
                products={data.products}
                settings={data.settings}
                onRefresh={loadBootstrap}
                onMessage={setStatusMessage}
                onToast={showToast}
              />
            )}

            {activeTab === 'Customers' && (
              <div className="space-y-3">
                <input
                  type="search"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search customers by name, email, or phone"
                  className="sw-admin-input"
                />

                {customers.length === 0 ? (
                  <p className="py-4 text-sm text-[var(--muted)]">
                    Customers appear automatically from non-cancelled orders.
                  </p>
                ) : (
                  customers.map((c) => {
                    const waDigits = sanitizeDigits(c.phone);
                    return (
                      <div
                        key={`${c.email}-${c.phone}-${c.name}`}
                        className="sw-card-surface space-y-1.5 p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <b>{c.name}</b>
                          <b>{formatMoney(c.totalCents, data.settings.currency)}</b>
                        </div>
                        <div className="text-xs text-[var(--muted)]">
                          {c.email ? `${c.email} · ` : ''}
                          {c.phone ? `${c.phone} · ` : ''}
                          {c.count} {c.count === 1 ? 'order' : 'orders'} · last{' '}
                          {new Date(c.lastTs).toLocaleDateString()}
                        </div>
                        {waDigits && (
                          <a
                            href={`https://wa.me/${waDigits}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="sw-btn-outline mt-1 inline-block text-xs no-underline"
                          >
                            Message on WhatsApp
                          </a>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'Expenses' && (
              <div className="space-y-4">
                <div className="sw-card-surface space-y-3 p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-[13px] text-[var(--muted)]">
                      Category
                      <select
                        value={expCat}
                        onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
                        className="sw-admin-input mt-1"
                      >
                        {EXPENSE_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[13px] text-[var(--muted)]">
                      Amount ({data.settings.currency})
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={expAmt}
                        onChange={(e) => setExpAmt(e.target.value)}
                        className="sw-admin-input mt-1"
                      />
                    </label>
                  </div>

                  <label className="block text-[13px] text-[var(--muted)]">
                    Note
                    <input
                      value={expNote}
                      onChange={(e) => setExpNote(e.target.value)}
                      placeholder="Supplier invoice, packaging, rider fee..."
                      className="sw-admin-input mt-1"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleAddExpense}
                    className="sw-btn-primary w-full py-2.5"
                  >
                    Record expense
                  </button>
                </div>

                <h3 className="font-display text-2xl font-extrabold">
                  Total{' '}
                  {formatMoney(
                    data.expenses.reduce((s, x) => s + x.amountCents, 0),
                    data.settings.currency
                  )}
                </h3>

                {data.expenses.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">
                    No expenses recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.expenses.map((x) => (
                      <div
                        key={x.id}
                        className="sw-card-surface flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                      >
                        <span className="text-sm">
                          {new Date(x.ts).toLocaleDateString()} · <b>{x.cat}</b>
                          {x.note ? ` · ${x.note}` : ''}
                        </span>
                        <div className="flex items-center gap-3">
                          <b>
                            {formatMoney(x.amountCents, data.settings.currency)}
                          </b>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(x.id)}
                            onBlur={() => setConfirmDelExp(null)}
                            className="sw-btn-outline px-3 py-1 text-xs"
                          >
                            {confirmDelExp === x.id ? 'Tap again' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'Activity' && (
              <div className="space-y-2">
                {data.logs.length === 0 ? (
                  <p className="text-sm text-[var(--muted)]">
                    Every order, payment verification, status change, refund,
                    product edit, and settings update appears here.
                  </p>
                ) : (
                  data.logs.map((l) => (
                    <div key={l.id} className="sw-card-surface space-y-1 p-4">
                      <div className="text-sm font-medium">{l.text}</div>
                      <div className="text-xs text-[var(--muted)]">
                        {new Date(l.ts).toLocaleString()} · {l.who} · {l.action}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'Settings' && (
              <AdminSettingsTab
                key={data.settings.updatedAt + (data.secretSummary.updatedAt || 0)}
                settings={data.settings}
                secretSummary={data.secretSummary}
                onRefresh={loadBootstrap}
                onMessage={setStatusMessage}
                onToast={showToast}
              />
            )}
          </main>
        ) : null}
      </div>

      {/* Floating Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-4 bottom-5 left-4 z-50 flex flex-col items-center gap-2"
        >
          {toasts.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setToasts((prev) => prev.filter((item) => item.id !== t.id))
              }
              className={`pointer-events-auto max-w-[440px] cursor-pointer rounded-full border-0 px-4 py-2.5 text-sm font-semibold shadow-lg transition ${
                t.tone === 'ok'
                  ? 'bg-[#2E9E6B] text-white'
                  : t.tone === 'err'
                    ? 'bg-[#D6453D] text-white'
                    : 'bg-[var(--ink)] text-[var(--bg)]'
              }`}
            >
              {t.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
