import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminSaveSettings } from '../../lib/api';
import { SEASONAL_PREVIEW_KEY } from '../../lib/StoreContext';
import {
  ACTIVE_SEASONAL_THEMES,
  normalizeSeasonalSettings,
  SEASONAL_THEME_LABELS,
} from '../../shared/seasonal';
import type {
  ActiveSeasonalThemeId,
  SeasonalIntensity,
  SeasonalSettings,
  SeasonalThemeMode,
  StorePublicSettings,
} from '../../shared/types';
import type { AdminToastTone } from './AdminProductsTab';

interface AdminAppearanceTabProps {
  settings: StorePublicSettings;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
  onToast?: (msg: string, tone?: AdminToastTone) => void;
}

function readCurrentPreview(): ActiveSeasonalThemeId | null {
  try {
    const raw = window.localStorage.getItem(SEASONAL_PREVIEW_KEY);
    if (raw && ACTIVE_SEASONAL_THEMES.includes(raw as ActiveSeasonalThemeId)) {
      return raw as ActiveSeasonalThemeId;
    }
    return null;
  } catch {
    return null;
  }
}

export function AdminAppearanceTab({
  settings,
  onRefresh,
  onMessage,
  onToast,
}: AdminAppearanceTabProps) {
  const navigate = useNavigate();
  const [seasonal, setSeasonal] = useState<SeasonalSettings>(() =>
    normalizeSeasonalSettings(settings.seasonal)
  );
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState<ActiveSeasonalThemeId | null>(
    readCurrentPreview
  );

  const notify = (msg: string, tone: AdminToastTone = 'info') => {
    onMessage(msg);
    onToast?.(msg, tone);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await adminSaveSettings({ seasonal });
      notify('Seasonal appearance saved.', 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not save appearance.',
        'err'
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewOnStorefront = () => {
    try {
      window.localStorage.setItem(SEASONAL_PREVIEW_KEY, seasonal.theme);
      setPreviewing(seasonal.theme);
      navigate('/');
    } catch {
      notify('Could not open preview.', 'err');
    }
  };

  const handleClearPreview = () => {
    try {
      window.localStorage.removeItem(SEASONAL_PREVIEW_KEY);
    } catch {
      // ignore
    }
    setPreviewing(null);
    notify('Preview cleared.', 'info');
  };

  const updateSchedule = (
    id: ActiveSeasonalThemeId,
    field: 'startDate' | 'endDate',
    val: string
  ) => {
    setSeasonal((prev) => ({
      ...prev,
      schedules: {
        ...prev.schedules,
        [id]: {
          ...prev.schedules[id],
          [field]: val,
        },
      },
    }));
  };

  return (
    <div>
      <h3>Seasonal theme</h3>
      <div className="sw-arow">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            Activation mode
            <select
              value={seasonal.mode}
              onChange={(e) =>
                setSeasonal({
                  ...seasonal,
                  mode: e.target.value as SeasonalThemeMode,
                })
              }
            >
              <option value="off">Off</option>
              <option value="manual">Manual (force selected theme)</option>
              <option value="auto">
                Auto (follow holiday date schedule)
              </option>
            </select>
          </label>

          <label className="sw-f">
            Theme (for Manual or Preview)
            <select
              value={seasonal.theme}
              onChange={(e) =>
                setSeasonal({
                  ...seasonal,
                  theme: e.target.value as ActiveSeasonalThemeId,
                })
              }
            >
              {ACTIVE_SEASONAL_THEMES.map((id) => (
                <option key={id} value={id}>
                  {SEASONAL_THEME_LABELS[id]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handlePreviewOnStorefront}
            className="sw-admx"
          >
            <Eye size={14} />
            <span>Preview {SEASONAL_THEME_LABELS[seasonal.theme]} on storefront</span>
          </button>

          {previewing && (
            <button
              type="button"
              onClick={handleClearPreview}
              className="sw-admx text-[#D6453D]!"
            >
              <EyeOff size={14} />
              <span>Stop previewing ({SEASONAL_THEME_LABELS[previewing]})</span>
            </button>
          )}
        </div>
        <div className="text-xs text-[var(--muted)]">
          Preview applies only on your browser so shoppers don&apos;t see
          unpublished themes. Active promotions with a linked theme also enable
          their look automatically.
        </div>
      </div>

      <h3>Effects &amp; decorations</h3>
      <div className="sw-arow">
        <label className="flex cursor-pointer items-center justify-between text-sm">
          <span>Falling particles (snow, confetti, petals)</span>
          <input
            type="checkbox"
            checked={seasonal.fallingEffect}
            onChange={(e) =>
              setSeasonal({ ...seasonal, fallingEffect: e.target.checked })
            }
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between text-sm">
          <span>Decorate buttons</span>
          <input
            type="checkbox"
            checked={seasonal.decorButtons}
            onChange={(e) =>
              setSeasonal({ ...seasonal, decorButtons: e.target.checked })
            }
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between text-sm">
          <span>Decorate product cards &amp; frames</span>
          <input
            type="checkbox"
            checked={seasonal.decorImages}
            onChange={(e) =>
              setSeasonal({ ...seasonal, decorImages: e.target.checked })
            }
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between text-sm">
          <span>Header &amp; footer seasonal trim (hat, ribbon, lights, drift)</span>
          <input
            type="checkbox"
            checked={seasonal.decorHeaderFooter}
            onChange={(e) =>
              setSeasonal({
                ...seasonal,
                decorHeaderFooter: e.target.checked,
              })
            }
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>

        <label className="sw-f">
          Effect intensity
          <select
            value={seasonal.intensity}
            onChange={(e) =>
              setSeasonal({
                ...seasonal,
                intensity: e.target.value as SeasonalIntensity,
              })
            }
          >
            <option value="light">Light</option>
            <option value="medium">Medium</option>
            <option value="heavy">Heavy</option>
          </select>
        </label>
      </div>

      <h3>Auto schedule dates (Africa/Lagos · MM-DD or YYYY-MM-DD)</h3>
      <div className="sw-arow">
        {ACTIVE_SEASONAL_THEMES.map((id) => {
          const sched = seasonal.schedules[id];
          return (
            <div
              key={id}
              className="grid grid-cols-1 items-center gap-2 border-b border-[var(--line)] pb-2 last:border-b-0 last:pb-0 sm:grid-cols-[1.2fr_1fr_1fr]"
            >
              <b className="text-xs">{SEASONAL_THEME_LABELS[id]}</b>
              <label className="sw-f">
                Start
                <input
                  value={sched.startDate}
                  onChange={(e) =>
                    updateSchedule(id, 'startDate', e.target.value)
                  }
                  placeholder="MM-DD"
                />
              </label>
              <label className="sw-f">
                End
                <input
                  value={sched.endDate}
                  onChange={(e) => updateSchedule(id, 'endDate', e.target.value)}
                  placeholder="MM-DD"
                />
              </label>
            </div>
          );
        })}
      </div>

      <div className="sticky bottom-3 z-10 mt-4">
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="sw-admp w-full py-2.5! shadow-md"
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          <span>{saving ? 'Saving appearance…' : 'Save appearance'}</span>
        </button>
      </div>
    </div>
  );
}
