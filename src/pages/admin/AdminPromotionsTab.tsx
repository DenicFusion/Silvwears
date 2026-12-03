import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  adminCreatePromotion,
  adminDeletePromotion,
  adminUpdatePromotion,
  type PromotionInput,
} from '../../lib/api';
import { isPromotionActiveNow } from '../../shared/promotions';
import {
  ACTIVE_SEASONAL_THEMES,
  formatLagosDateTime,
  fromLagosDateTimeInput,
  SEASONAL_THEME_LABELS,
  toLagosDateTimeInput,
} from '../../shared/seasonal';
import {
  centsToMajor,
  formatMoney,
  majorToCents,
  type Product,
  type Promotion,
  type PromotionDiscountMode,
  type PromotionScope,
  type PromotionType,
  type SeasonalThemeId,
  type StorePublicSettings,
} from '../../shared/types';
import type { AdminToastTone } from './AdminProductsTab';

interface AdminPromotionsTabProps {
  promotions: Promotion[];
  products: Product[];
  settings: StorePublicSettings;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
  onToast?: (msg: string, tone?: AdminToastTone) => void;
}

interface PromoDraft {
  id: string | null;
  title: string;
  message: string;
  type: PromotionType;
  discountMode: PromotionDiscountMode;
  discountPercent: string;
  discountMajor: string;
  minSpendMajor: string;
  appliesTo: PromotionScope;
  targetCategories: string[];
  targetProductIds: string[];
  startInput: string;
  endInput: string;
  active: boolean;
  stackable: boolean;
  showInTopBar: boolean;
  showAsBannerSlide: boolean;
  buttonLabel: string;
  buttonDestination: string;
  linkedTheme: SeasonalThemeId;
}

function buildNewPromoDraft(): PromoDraft {
  return {
    id: null,
    title: '',
    message: '',
    type: 'sale',
    discountMode: 'percent',
    discountPercent: '15',
    discountMajor: '',
    minSpendMajor: '',
    appliesTo: 'all',
    targetCategories: [],
    targetProductIds: [],
    startInput: toLagosDateTimeInput(Date.now()),
    endInput: '',
    active: true,
    stackable: false,
    showInTopBar: false,
    showAsBannerSlide: false,
    buttonLabel: 'Shop sale',
    buttonDestination: 'All',
    linkedTheme: 'off',
  };
}

function buildEditPromoDraft(p: Promotion): PromoDraft {
  return {
    id: p.id,
    title: p.title,
    message: p.message || '',
    type: p.type,
    discountMode: p.discountMode,
    discountPercent: p.discountPercent > 0 ? String(p.discountPercent) : '',
    discountMajor: p.discountCents > 0 ? String(centsToMajor(p.discountCents)) : '',
    minSpendMajor: p.minSpendCents > 0 ? String(centsToMajor(p.minSpendCents)) : '',
    appliesTo: p.appliesTo,
    targetCategories: [...(p.targetCategories || [])],
    targetProductIds: [...(p.targetProductIds || [])],
    startInput: p.startAt > 0 ? toLagosDateTimeInput(p.startAt) : '',
    endInput: p.endAt > 0 ? toLagosDateTimeInput(p.endAt) : '',
    active: p.active,
    stackable: Boolean(p.stackable),
    showInTopBar: Boolean(p.showInTopBar),
    showAsBannerSlide: Boolean(p.showAsBannerSlide),
    buttonLabel: p.buttonLabel || 'Shop now',
    buttonDestination: p.buttonDestination || 'All',
    linkedTheme: p.linkedTheme || 'off',
  };
}

function getPromoStatusBadge(p: Promotion): { label: string; cls: string } {
  const now = Date.now();
  if (!p.active) return { label: 'Paused', cls: 'st-Cancelled' };
  if (p.startAt > 0 && now < p.startAt) return { label: 'Scheduled', cls: 'st-New' };
  if (p.endAt > 0 && now > p.endAt) return { label: 'Ended', cls: 'st-Cancelled' };
  return { label: 'Active now', cls: 'st-Paid' };
}

export function AdminPromotionsTab({
  promotions,
  products,
  settings,
  onRefresh,
  onMessage,
  onToast,
}: AdminPromotionsTabProps) {
  const [draft, setDraft] = useState<PromoDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelId, setConfirmDelId] = useState<string | null>(null);
  const [productFilter, setProductFilter] = useState('');

  const notify = (msg: string, tone: AdminToastTone = 'info') => {
    onMessage(msg);
    onToast?.(msg, tone);
  };

  const filteredPickerProducts = useMemo(() => {
    const q = productFilter.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name} ${p.cat}`.toLowerCase().includes(q)
    );
  }, [products, productFilter]);

  const toggleCategoryTarget = (cat: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const has = prev.targetCategories.includes(cat);
      return {
        ...prev,
        targetCategories: has
          ? prev.targetCategories.filter((c) => c !== cat)
          : [...prev.targetCategories, cat],
      };
    });
  };

  const toggleProductTarget = (pid: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const has = prev.targetProductIds.includes(pid);
      return {
        ...prev,
        targetProductIds: has
          ? prev.targetProductIds.filter((id) => id !== pid)
          : [...prev.targetProductIds, pid],
      };
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    if (!draft.title.trim()) {
      notify('Enter a promotion title.', 'err');
      return;
    }

    const startAt = draft.startInput ? fromLagosDateTimeInput(draft.startInput) ?? 0 : 0;
    const endAt = draft.endInput ? fromLagosDateTimeInput(draft.endInput) ?? 0 : 0;
    if (startAt > 0 && endAt > 0 && endAt <= startAt) {
      notify('End date and time must be after start date and time.', 'err');
      return;
    }

    const isFixed = draft.type === 'spend_over' && draft.discountMode === 'fixed';
    const pct = isFixed
      ? 0
      : Math.min(95, Math.max(0, Math.round(Number(draft.discountPercent) || 0)));
    const fixedCents = isFixed ? majorToCents(Number(draft.discountMajor)) : 0;
    const minSpendCents =
      draft.type === 'spend_over' ? majorToCents(Number(draft.minSpendMajor)) : 0;

    if (!isFixed && pct <= 0) {
      notify('Enter a discount percentage between 1 and 95.', 'err');
      return;
    }
    if (isFixed && fixedCents <= 0) {
      notify(`Enter a fixed discount amount (${settings.currency}).`, 'err');
      return;
    }
    if (draft.type === 'spend_over' && minSpendCents <= 0) {
      notify(`Enter a minimum spend threshold (${settings.currency}).`, 'err');
      return;
    }
    if (
      draft.type === 'sale' &&
      draft.appliesTo === 'categories' &&
      draft.targetCategories.length === 0
    ) {
      notify('Select at least one category for this sale.', 'err');
      return;
    }
    if (
      draft.type === 'sale' &&
      draft.appliesTo === 'products' &&
      draft.targetProductIds.length === 0
    ) {
      notify('Select at least one product for this sale.', 'err');
      return;
    }

    const body: PromotionInput = {
      title: draft.title.trim(),
      message: draft.message.trim(),
      type: draft.type,
      discountMode: isFixed ? 'fixed' : 'percent',
      discountPercent: pct,
      discountCents: fixedCents,
      minSpendCents,
      appliesTo: draft.type === 'sale' ? draft.appliesTo : 'all',
      targetCategories: draft.targetCategories,
      targetProductIds: draft.targetProductIds,
      startAt,
      endAt,
      active: draft.active,
      stackable: draft.stackable,
      showInTopBar: draft.showInTopBar,
      showAsBannerSlide: draft.showAsBannerSlide,
      buttonLabel: draft.buttonLabel.trim() || 'Shop now',
      buttonDestination: draft.buttonDestination || 'All',
      linkedTheme: draft.linkedTheme,
    };

    setSaving(true);
    try {
      if (draft.id) {
        await adminUpdatePromotion(draft.id, body);
        notify(`Updated promotion "${body.title}".`, 'ok');
      } else {
        await adminCreatePromotion(body);
        notify(`Created promotion "${body.title}".`, 'ok');
      }
      setDraft(null);
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not save promotion.',
        'err'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: Promotion) => {
    try {
      await adminUpdatePromotion(p.id, { active: !p.active });
      notify(
        `${p.title} ${!p.active ? 'activated' : 'paused'}.`,
        'ok'
      );
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not update promotion.',
        'err'
      );
    }
  };

  const handleDelete = async (id: string) => {
    if (confirmDelId !== id) {
      setConfirmDelId(id);
      return;
    }
    try {
      await adminDeletePromotion(id);
      setConfirmDelId(null);
      if (draft?.id === id) setDraft(null);
      notify('Promotion deleted.', 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not delete promotion.',
        'err'
      );
    }
  };

  if (draft) {
    return (
      <div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDraft(null)}
            className="sw-admx"
          >
            ← All promotions
          </button>
        </div>

        <h3>{draft.id ? 'Edit promotion' : 'New promotion'}</h3>

        <div className="sw-arow">
          <label className="sw-f">
            Title
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="Holiday 20% Off"
            />
          </label>
          <label className="sw-f">
            Short message (top bar &amp; banner text)
            <input
              value={draft.message}
              onChange={(e) => setDraft({ ...draft, message: e.target.value })}
              placeholder="Save 20% across all dresses until Sunday"
            />
          </label>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="sw-f">
              Promotion type
              <select
                value={draft.type}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    type: e.target.value as PromotionType,
                    discountMode:
                      e.target.value === 'sale' ? 'percent' : draft.discountMode,
                  })
                }
              >
                <option value="sale">Sale discount (% off products)</option>
                <option value="spend_over">Spend-over cart discount</option>
              </select>
            </label>

            {draft.type === 'spend_over' ? (
              <label className="sw-f">
                Discount style
                <select
                  value={draft.discountMode}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      discountMode: e.target.value as PromotionDiscountMode,
                    })
                  }
                >
                  <option value="percent">Percentage off (%)</option>
                  <option value="fixed">
                    Fixed amount off ({settings.currency})
                  </option>
                </select>
              </label>
            ) : (
              <label className="sw-f">
                Applies to
                <select
                  value={draft.appliesTo}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      appliesTo: e.target.value as PromotionScope,
                    })
                  }
                >
                  <option value="all">All products</option>
                  <option value="categories">Selected categories</option>
                  <option value="products">Selected products</option>
                </select>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {draft.type === 'spend_over' && (
              <label className="sw-f">
                Minimum spend ({settings.currency})
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={draft.minSpendMajor}
                  onChange={(e) =>
                    setDraft({ ...draft, minSpendMajor: e.target.value })
                  }
                  placeholder="50000"
                />
              </label>
            )}

            {draft.type === 'spend_over' && draft.discountMode === 'fixed' ? (
              <label className="sw-f">
                Discount amount ({settings.currency})
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={draft.discountMajor}
                  onChange={(e) =>
                    setDraft({ ...draft, discountMajor: e.target.value })
                  }
                  placeholder="5000"
                />
              </label>
            ) : (
              <label className="sw-f">
                Discount percent (%)
                <input
                  type="number"
                  min="1"
                  max="95"
                  step="1"
                  value={draft.discountPercent}
                  onChange={(e) =>
                    setDraft({ ...draft, discountPercent: e.target.value })
                  }
                  placeholder="20"
                />
              </label>
            )}
          </div>

          {draft.type === 'sale' && draft.appliesTo === 'categories' && (
            <div className="space-y-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5">
              <span className="text-xs font-semibold text-[var(--muted)]">
                Choose categories
              </span>
              <div className="flex flex-wrap gap-2">
                {settings.categories.map((c) => {
                  const checked = draft.targetCategories.includes(c);
                  return (
                    <label
                      key={c}
                      className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCategoryTarget(c)}
                        className="accent-[var(--accent)]"
                      />
                      <span>{c}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {draft.type === 'sale' && draft.appliesTo === 'products' && (
            <div className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--muted)]">
                  Selected ({draft.targetProductIds.length})
                </span>
                <input
                  type="search"
                  value={productFilter}
                  onChange={(e) => setProductFilter(e.target.value)}
                  placeholder="Filter products..."
                  className="sw-si max-w-[190px] bg-[var(--surface)]! py-1! text-xs!"
                />
              </div>
              <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                {filteredPickerProducts.map((p) => {
                  const checked = draft.targetProductIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-[var(--surface)]"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProductTarget(p.id)}
                          className="accent-[var(--accent)]"
                        />
                        <span className="truncate">{p.name}</span>
                      </span>
                      <span className="shrink-0 text-[var(--muted)]">
                        {p.cat}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <h3>Schedule (Africa/Lagos) &amp; visibility</h3>
        <div className="sw-arow">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="sw-f">
              Starts (Africa/Lagos WAT)
              <input
                type="datetime-local"
                value={draft.startInput}
                onChange={(e) =>
                  setDraft({ ...draft, startInput: e.target.value })
                }
              />
            </label>
            <label className="sw-f">
              Ends (Africa/Lagos WAT, blank = no end)
              <input
                type="datetime-local"
                value={draft.endInput}
                onChange={(e) => setDraft({ ...draft, endInput: e.target.value })}
              />
            </label>
          </div>

          <label className="flex cursor-pointer items-center justify-between text-sm">
            <span>Active</span>
            <input
              type="checkbox"
              checked={draft.active}
              onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-sm">
            <span>Allow stacking with other promotions</span>
            <input
              type="checkbox"
              checked={draft.stackable}
              onChange={(e) =>
                setDraft({ ...draft, stackable: e.target.checked })
              }
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-sm">
            <span>Show in top bar</span>
            <input
              type="checkbox"
              checked={draft.showInTopBar}
              onChange={(e) =>
                setDraft({ ...draft, showInTopBar: e.target.checked })
              }
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between text-sm">
            <span>Show as banner slide</span>
            <input
              type="checkbox"
              checked={draft.showAsBannerSlide}
              onChange={(e) =>
                setDraft({ ...draft, showAsBannerSlide: e.target.checked })
              }
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="sw-f">
              Button label
              <input
                value={draft.buttonLabel}
                onChange={(e) =>
                  setDraft({ ...draft, buttonLabel: e.target.value })
                }
                placeholder="Shop sale"
              />
            </label>
            <label className="sw-f">
              Button opens
              <select
                value={draft.buttonDestination}
                onChange={(e) =>
                  setDraft({ ...draft, buttonDestination: e.target.value })
                }
              >
                <option value="All">All products</option>
                {settings.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="sw-f">
            Linked seasonal theme (activates automatically while running)
            <select
              value={draft.linkedTheme}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  linkedTheme: e.target.value as SeasonalThemeId,
                })
              }
            >
              <option value="off">None</option>
              {ACTIVE_SEASONAL_THEMES.map((t) => (
                <option key={t} value={t}>
                  {SEASONAL_THEME_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={() => setDraft(null)}
            className="sw-admx"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="sw-admp"
          >
            {saving ? 'Saving…' : 'Save promotion'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setDraft(buildNewPromoDraft())}
          className="sw-admp"
        >
          <Plus size={14} />
          <span>New promotion</span>
        </button>
      </div>

      {promotions.length === 0 ? (
        <p className="sw-admmsg px-0!">
          No promotions yet. Create a sale discount or a spend-over cart offer.
        </p>
      ) : (
        promotions.map((p) => {
          const badge = getPromoStatusBadge(p);
          const running = isPromotionActiveNow(p);
          const discountDesc =
            p.type === 'spend_over'
              ? `Spend ${formatMoney(p.minSpendCents, settings.currency)}+ → ${
                  p.discountMode === 'fixed'
                    ? `${formatMoney(p.discountCents, settings.currency)} off`
                    : `${p.discountPercent}% off`
                }`
              : `${p.discountPercent}% off ${
                  p.appliesTo === 'all'
                    ? 'all items'
                    : p.appliesTo === 'categories'
                      ? p.targetCategories.join(', ')
                      : `${p.targetProductIds.length} product(s)`
                }`;

          return (
            <div key={p.id} className="sw-arow">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <b>{p.title}</b>
                  <span className={`st-badge ${badge.cls}`}>{badge.label}</span>
                  {p.stackable && (
                    <span className="st-badge st-Packed">Stackable</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(p)}
                    className="sw-admx py-1! text-xs!"
                  >
                    {p.active ? 'Pause' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft(buildEditPromoDraft(p))}
                    className="sw-admx py-1! text-xs!"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(p.id)}
                    onBlur={() => setConfirmDelId(null)}
                    className="sw-admx py-1! text-xs! text-[#D6453D]!"
                  >
                    {confirmDelId === p.id ? 'Tap again' : 'Delete'}
                  </button>
                </div>
              </div>

              <div className="text-xs font-medium">{discountDesc}</div>

              {p.message && (
                <div className="text-xs text-[var(--muted)]">{p.message}</div>
              )}

              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                <span>
                  {p.startAt > 0
                    ? `From ${formatLagosDateTime(p.startAt)}`
                    : 'Immediate'}
                  {p.endAt > 0 ? ` · Ends ${formatLagosDateTime(p.endAt)}` : ''}
                </span>
                {p.showInTopBar && <span>Top bar</span>}
                {p.showAsBannerSlide && <span>Banner slide</span>}
                {p.linkedTheme && p.linkedTheme !== 'off' && (
                  <span>
                    Theme: {SEASONAL_THEME_LABELS[p.linkedTheme]}
                    {running ? ' (active)' : ''}
                  </span>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
