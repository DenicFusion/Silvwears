import { DEFAULT_SEASONAL_SETTINGS } from './defaults.js';
import { isPromotionActiveNow } from './promotions.js';
import type {
  ActiveSeasonalThemeId,
  Promotion,
  SeasonalSettings,
  SeasonalThemeId,
} from './types.js';

export const SEASONAL_THEME_LABELS: Record<SeasonalThemeId, string> = {
  off: 'Off',
  christmas: 'Christmas',
  new_year: 'New Year',
  valentine: "Valentine's Day",
  easter: 'Easter',
  eid: 'Eid',
  halloween: 'Halloween',
  black_friday: 'Black Friday',
  independence_day: 'Independence Day (Nigeria)',
};

export const ACTIVE_SEASONAL_THEMES: ActiveSeasonalThemeId[] = [
  'christmas',
  'new_year',
  'valentine',
  'easter',
  'eid',
  'halloween',
  'black_friday',
  'independence_day',
];

const LAGOS_OFFSET_MS = 60 * 60 * 1000; // Africa/Lagos is UTC+1 year-round (no DST)

/**
 * Formats a UTC epoch ms timestamp into YYYY-MM-DDTHH:mm in Africa/Lagos (UTC+1)
 * suitable for `<input type="datetime-local">`.
 */
export function toLagosDateTimeInput(utcMs: number): string {
  if (!Number.isFinite(utcMs) || utcMs <= 0) return '';
  const shifted = new Date(utcMs + LAGOS_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

/**
 * Parses a `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm`) as Africa/Lagos (UTC+1)
 * and returns UTC epoch ms.
 */
export function fromLagosDateTimeInput(localStr: string): number | null {
  const m = String(localStr || '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const utcMs = Date.UTC(year, month, day, hour, minute, 0, 0) - LAGOS_OFFSET_MS;
  return Number.isFinite(utcMs) ? utcMs : null;
}

export function formatLagosDateTime(utcMs: number): string {
  if (!Number.isFinite(utcMs) || utcMs <= 0) return '—';
  try {
    return new Intl.DateTimeFormat('en-NG', {
      timeZone: 'Africa/Lagos',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(utcMs));
  } catch {
    return new Date(utcMs).toLocaleString();
  }
}

export function getLagosYmd(nowMs: number = Date.now()): {
  ymd: string;
  mmdd: string;
} {
  const shifted = new Date(nowMs + LAGOS_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return { ymd: `${y}-${m}-${d}`, mmdd: `${m}-${d}` };
}

function isDateWithinSchedule(
  now: { ymd: string; mmdd: string },
  startRaw: string,
  endRaw: string
): boolean {
  const start = String(startRaw || '').trim();
  const end = String(endRaw || '').trim();
  if (!start || !end) return false;

  const isFullYmd = /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end);
  if (isFullYmd) {
    return now.ymd >= start && now.ymd <= end;
  }

  // Support MM-DD or YYYY-MM-DD by extracting trailing MM-DD
  const startMmDd = start.slice(-5);
  const endMmDd = end.slice(-5);
  if (!/^\d{2}-\d{2}$/.test(startMmDd) || !/^\d{2}-\d{2}$/.test(endMmDd)) {
    return false;
  }
  if (startMmDd <= endMmDd) {
    return now.mmdd >= startMmDd && now.mmdd <= endMmDd;
  }
  // Wraps across New Year (e.g. 12-29 to 01-05)
  return now.mmdd >= startMmDd || now.mmdd <= endMmDd;
}

export function normalizeSeasonalSettings(
  raw?: Partial<SeasonalSettings> | null
): SeasonalSettings {
  const base = DEFAULT_SEASONAL_SETTINGS;
  const schedules: SeasonalSettings['schedules'] = { ...base.schedules };
  if (raw?.schedules && typeof raw.schedules === 'object') {
    for (const id of ACTIVE_SEASONAL_THEMES) {
      const entry = raw.schedules[id];
      if (entry && typeof entry.startDate === 'string' && typeof entry.endDate === 'string') {
        schedules[id] = {
          startDate: entry.startDate.trim() || base.schedules[id].startDate,
          endDate: entry.endDate.trim() || base.schedules[id].endDate,
        };
      }
    }
  }

  return {
    mode:
      raw?.mode === 'manual' || raw?.mode === 'auto' || raw?.mode === 'off'
        ? raw.mode
        : base.mode,
    theme:
      raw?.theme && ACTIVE_SEASONAL_THEMES.includes(raw.theme)
        ? raw.theme
        : base.theme,
    fallingEffect:
      typeof raw?.fallingEffect === 'boolean'
        ? raw.fallingEffect
        : base.fallingEffect,
    decorButtons:
      typeof raw?.decorButtons === 'boolean' ? raw.decorButtons : base.decorButtons,
    decorImages:
      typeof raw?.decorImages === 'boolean' ? raw.decorImages : base.decorImages,
    decorHeaderFooter:
      typeof raw?.decorHeaderFooter === 'boolean'
        ? raw.decorHeaderFooter
        : base.decorHeaderFooter,
    intensity:
      raw?.intensity === 'light' ||
      raw?.intensity === 'medium' ||
      raw?.intensity === 'heavy'
        ? raw.intensity
        : base.intensity,
    schedules,
  };
}

/**
 * Resolves which seasonal theme should be shown right now:
 * 1. Explicit admin Preview override (stored in localStorage only for admin preview).
 * 2. Active promotion with `linkedTheme` set (automatically activates its seasonal look while running).
 * 3. Manual mode in Appearance settings.
 * 4. Auto mode matching editable Africa/Lagos date ranges.
 */
export function resolveActiveSeasonalTheme(options: {
  seasonal?: SeasonalSettings | null;
  promotions?: Promotion[];
  previewTheme?: ActiveSeasonalThemeId | null;
  nowMs?: number;
}): SeasonalThemeId {
  const nowMs = options.nowMs ?? Date.now();

  if (options.previewTheme && ACTIVE_SEASONAL_THEMES.includes(options.previewTheme)) {
    return options.previewTheme;
  }

  // Active promotion linked to a seasonal theme
  if (Array.isArray(options.promotions)) {
    const promoWithTheme = options.promotions.find(
      (p) =>
        isPromotionActiveNow(p, nowMs) &&
        p.linkedTheme &&
        p.linkedTheme !== 'off' &&
        ACTIVE_SEASONAL_THEMES.includes(p.linkedTheme as ActiveSeasonalThemeId)
    );
    if (promoWithTheme?.linkedTheme) {
      return promoWithTheme.linkedTheme;
    }
  }

  const seasonal = normalizeSeasonalSettings(options.seasonal);
  if (seasonal.mode === 'off') {
    return 'off';
  }
  if (seasonal.mode === 'manual') {
    return seasonal.theme;
  }

  // auto mode: evaluate schedules in Africa/Lagos
  const nowYmd = getLagosYmd(nowMs);
  for (const id of ACTIVE_SEASONAL_THEMES) {
    const sched = seasonal.schedules[id];
    if (sched && isDateWithinSchedule(nowYmd, sched.startDate, sched.endDate)) {
      return id;
    }
  }

  return 'off';
}
