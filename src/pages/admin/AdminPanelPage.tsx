import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Smartphone,
  Sun,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PWAInstallButton } from '../../components/PWAInstallButton';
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
import { setRuntimeCloudinaryConfig } from '../../lib/cloudinary';
import { useTheme } from '../../lib/useTheme';
import { EXPENSE_CATEGORIES } from '../../shared/defaults';
import { PUBLIC_ORIGIN } from '../../shared/domains';
import {
  formatMoney,
  majorToCents,
  sanitizeDigits,
  type ExpenseCategory,
} from '../../shared/types';
import { AdminApiConfigTab } from './AdminApiConfigTab';
import { AdminAppearanceTab } from './AdminAppearanceTab';
import { AdminDashboardTab } from './AdminDashboardTab';
import { AdminLoginView } from './AdminLoginView';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminProductsTab, type AdminToastTone } from './AdminProductsTab';
import { AdminPromotionsTab } from './AdminPromotionsTab';
import { AdminRequestsTab } from './AdminRequestsTab';
import { AdminSettingsTab } from './AdminSettingsTab';
import { WebmailView } from './WebmailView';

interface AdminToast {
  id: number;
  text: string;
  tone: AdminToastTone;
}

const ADMIN_TABS = [
  'Dashboard',
  'Orders',
  'Requests',
  'Webmail',
  'Broadcast',
  'Products',
  'Promotions',
  'Customers',
  'Expenses',
  'Appearance',
  'Activity',
  'API Keys',
  'Settings',
] as const;

type AdminTab = (typeof ADMIN_TABS)[number];

function tabToSlug(tab: AdminTab): string {
  return tab === 'API Keys' ? 'api-keys' : tab.toLowerCase();
}

function tabFromSlug(slug: string | undefined): AdminTab {
  if (!slug) return 'Dashboard';
  const clean = slug.trim().toLowerCase();
  if (clean === 'api-keys' || clean === 'apikeys' || clean === 'api') {
    return 'API Keys';
  }
  const match = ADMIN_TABS.find((t) => tabToSlug(t) === clean);
  return match || 'Dashboard';
}

export function AdminPanelPage({
  isDedicatedHost = false,
}: {
  isDedicatedHost?: boolean;
}) {
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [layoutMode, setLayoutMode] = useState<'mobile' | 'desktop'>(() => {
    try {
      const saved = localStorage.getItem('sw_admin_layout');
      if (saved === 'mobile' || saved === 'desktop') return saved;
    } catch {
      // ignore
    }
    return typeof window !== 'undefined' && window.innerWidth >= 900
      ? 'desktop'
      : 'mobile';
  });

  const toggleLayoutMode = () => {
    const next = layoutMode === 'desktop' ? 'mobile' : 'desktop';
    setLayoutMode(next);
    try {
      localStorage.setItem('sw_admin_layout', next);
    } catch {
      // ignore
    }
  };

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authorizedEmail, setAuthorizedEmail] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [data, setData] = useState<AdminBootstrapPayload | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Orders, stock and expenses save live to Firestore and are logged automatically.'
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
      }, 4500);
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

  useEffect(() => {
    const prevRobots = document.querySelector('meta[name="robots"]');
    const meta = prevRobots || document.createElement('meta');
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex, nofollow, noarchive');
    if (!prevRobots) {
      document.head.appendChild(meta);
    }
    const prevTitle = document.title;
    document.title = 'Silv Wears Admin';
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
      setRuntimeCloudinaryConfig(
        payload.settings?.cloudinaryCloudName,
        payload.settings?.cloudinaryUploadPreset
      );
      setData({
        ...payload,
        products: Array.isArray(payload.products) ? payload.products : [],
        orders: Array.isArray(payload.orders) ? payload.orders : [],
        expenses: Array.isArray(payload.expenses) ? payload.expenses : [],
        logs: Array.isArray(payload.logs) ? payload.logs : [],
        promotions: Array.isArray(payload.promotions) ? payload.promotions : [],
        itemRequests: Array.isArray(payload.itemRequests)
          ? payload.itemRequests
          : [],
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
        const key =
          o.customerEmail || sanitizeDigits(o.customerPhone) || o.customerName;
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
      showToast('Enter an amount.', 'err');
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

  const isDarkEffective =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="sw-adm">
      {/* Compact Sticky Surface Top Bar */}
      <header className="sw-admbar">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1>Silv Wears Admin</h1>
          <span className="hidden truncate text-xs text-[var(--muted)] sm:inline">
            {authorizedEmail}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={toggleLayoutMode}
            title={`Switch to ${layoutMode === 'desktop' ? 'mobile' : 'desktop'} layout`}
            aria-label="Toggle layout view"
            className="sw-admx px-2!"
          >
            {layoutMode === 'desktop' ? <Monitor size={14} /> : <Smartphone size={14} />}
          </button>

          <PWAInstallButton appName="Silv Wears Admin" variant="topbar" />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color mode"
            className="sw-admx px-2!"
          >
            {isDarkEffective ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <button
            type="button"
            onClick={loadBootstrap}
            disabled={loadingData}
            className="sw-admx"
          >
            <RefreshCw size={13} className={loadingData ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {isDedicatedHost ? (
            <a
              href={PUBLIC_ORIGIN}
              target="_blank"
              rel="noopener noreferrer"
              className="sw-admx"
            >
              <span>Storefront</span>
              <ExternalLink size={12} />
            </a>
          ) : (
            <Link to="/" className="sw-admx">
              <span>Storefront</span>
              <ExternalLink size={12} />
            </Link>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="sw-admp"
          >
            <LogOut size={13} />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {/* Flush Underline Tab Strip */}
      <nav aria-label="Admin sections" className="sw-atabs">
        {ADMIN_TABS.map((t) => {
          const newReqCount =
            t === 'Requests' && data?.itemRequests
              ? data.itemRequests.filter((r) => (r.status || 'new') === 'new')
                  .length
              : 0;
          const slug = tabToSlug(t);
          const targetPath = isDedicatedHost ? `/${slug}` : `/admin/${slug}`;
          return (
            <button
              key={t}
              type="button"
              aria-pressed={activeTab === t}
              onClick={() => navigate(targetPath)}
              className="sw-achip"
            >
              {newReqCount > 0 ? `${t} (${newReqCount})` : t}
            </button>
          );
        })}
      </nav>

      <p role="status" className="sw-admmsg">
        {statusMessage}
      </p>

      <main
        className={`sw-admbody ${
          layoutMode === 'desktop' ? 'sw-admbody-desktop' : 'sw-admbody-mobile'
        }`}
      >
        {loadError && (
          <div
            role="alert"
            className="sw-arow border-[#D6453D]/40! text-sm"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-[#D6453D]" />
              <div className="space-y-1">
                <b className="text-[#D6453D]">Could not load Firestore data</b>
                <p className="m-0 text-xs text-[var(--muted)]">{loadError}</p>
              </div>
            </div>
          </div>
        )}

        {!data && loadingData ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[var(--muted)]">
            <Loader2 size={18} className="animate-spin" />
            <span>Loading store data…</span>
          </div>
        ) : data ? (
          <>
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
                promotions={data.promotions}
                settings={data.settings}
                onRefresh={loadBootstrap}
                onMessage={(msg) => showToast(msg, 'info')}
              />
            )}

            {activeTab === 'Requests' && (
              <AdminRequestsTab
                requests={data.itemRequests ?? []}
                onRefresh={loadBootstrap}
                onToast={showToast}
              />
            )}

            {activeTab === 'Webmail' && (
              <WebmailView
                initialSection="inbox"
                layoutMode={layoutMode}
                onToast={showToast}
              />
            )}

            {activeTab === 'Broadcast' && (
              <WebmailView
                initialSection="broadcast"
                layoutMode={layoutMode}
                onToast={showToast}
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

            {activeTab === 'Promotions' && (
              <AdminPromotionsTab
                promotions={data.promotions}
                products={data.products}
                settings={data.settings}
                onRefresh={loadBootstrap}
                onMessage={setStatusMessage}
                onToast={showToast}
              />
            )}

            {activeTab === 'Customers' && (
              <div>
                <input
                  type="search"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search customers"
                  className="sw-si mb-2.5"
                />

                {customers.length === 0 ? (
                  <p className="sw-admmsg px-0!">
                    Customers are added automatically when you log an order.
                  </p>
                ) : (
                  customers.map((c) => {
                    const waDigits = sanitizeDigits(c.phone);
                    return (
                      <div
                        key={`${c.email}-${c.phone}-${c.name}`}
                        className="sw-arow"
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
                          <div>
                            <a
                              href={`https://wa.me/${waDigits}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="sw-admx"
                            >
                              Message on WhatsApp
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'Expenses' && (
              <div>
                <div className="sw-arow">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="sw-f">
                      Category
                      <select
                        value={expCat}
                        onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
                      >
                        {EXPENSE_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="sw-f">
                      Amount ({data.settings.currency})
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={expAmt}
                        onChange={(e) => setExpAmt(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="sw-f">
                    Note
                    <input
                      value={expNote}
                      onChange={(e) => setExpNote(e.target.value)}
                      placeholder="Supplier invoice, packaging, rider fee..."
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleAddExpense}
                    className="sw-admp w-full"
                  >
                    Record expense
                  </button>
                </div>

                <h3>
                  Total{' '}
                  {formatMoney(
                    data.expenses.reduce((s, x) => s + x.amountCents, 0),
                    data.settings.currency
                  )}
                </h3>

                {data.expenses.length === 0 ? (
                  <p className="sw-admmsg px-0!">No expenses recorded yet.</p>
                ) : (
                  data.expenses.map((x) => (
                    <div
                      key={x.id}
                      className="sw-arow flex! flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        {new Date(x.ts).toLocaleDateString()} · {x.cat}
                        {x.note ? ` · ${x.note}` : ''}
                      </span>
                      <div className="flex items-center gap-2.5">
                        <b>
                          {formatMoney(x.amountCents, data.settings.currency)}
                        </b>
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(x.id)}
                          onBlur={() => setConfirmDelExp(null)}
                          className="sw-admx"
                        >
                          {confirmDelExp === x.id ? 'Tap again' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'Appearance' && (
              <AdminAppearanceTab
                key={data.settings.updatedAt}
                settings={data.settings}
                onRefresh={loadBootstrap}
                onMessage={setStatusMessage}
                onToast={showToast}
              />
            )}

            {activeTab === 'Activity' && (
              <div>
                {data.logs.length === 0 ? (
                  <p className="sw-admmsg px-0!">
                    Every order, status change, stock edit and expense is recorded
                    here.
                  </p>
                ) : (
                  data.logs.map((l) => (
                    <div key={l.id} className="sw-arow">
                      <div>{l.text}</div>
                      <div className="text-xs text-[var(--muted)]">
                        {new Date(l.ts).toLocaleString()} · {l.who} · {l.action}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'API Keys' && (
              <AdminApiConfigTab
                onToast={showToast}
                onRefreshBootstrap={loadBootstrap}
              />
            )}

            {activeTab === 'Settings' && (
              <AdminSettingsTab
                key={data.settings.updatedAt + (data.secretSummary.updatedAt || 0)}
                settings={data.settings}
                secretSummary={data.secretSummary}
                onRefresh={loadBootstrap}
                onMessage={setStatusMessage}
                onToast={showToast}
                onOpenApiKeys={() =>
                  navigate(isDedicatedHost ? '/api-keys' : '/admin/api-keys')
                }
              />
            )}
          </>
        ) : null}
      </main>

      {/* Bottom Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-0 bottom-[calc(env(safe-area-inset-bottom,0px)+16px)] left-0 z-[100] grid justify-items-center gap-2 px-4"
        >
          {toasts.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setToasts((prev) => prev.filter((item) => item.id !== t.id))
              }
              className={`pointer-events-auto sw-toast ${t.tone === 'ok' ? 'ok' : t.tone === 'err' ? 'err' : ''}`}
            >
              {t.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
