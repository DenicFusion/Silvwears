import { useEffect, useRef, useState } from 'react';
import { BrandMark } from './BrandMark';
import { ACTIVE_SEASONAL_THEMES } from '../shared/seasonal';
import type { SeasonalThemeId } from '../shared/types';

export const LAST_SEASONAL_STORAGE_KEY = 'sw_last_seasonal';

interface CachedSeasonal {
  theme: SeasonalThemeId;
  decorHeaderFooter: boolean;
}

function readCachedSeasonal(): CachedSeasonal {
  try {
    const raw = window.localStorage.getItem(LAST_SEASONAL_STORAGE_KEY);
    if (!raw) return { theme: 'off', decorHeaderFooter: false };
    const parsed = JSON.parse(raw) as Partial<CachedSeasonal>;
    const validTheme =
      parsed.theme === 'off' ||
      (typeof parsed.theme === 'string' &&
        ACTIVE_SEASONAL_THEMES.includes(
          parsed.theme as (typeof ACTIVE_SEASONAL_THEMES)[number]
        ))
        ? (parsed.theme as SeasonalThemeId)
        : 'off';
    return {
      theme: validTheme,
      decorHeaderFooter: Boolean(parsed.decorHeaderFooter),
    };
  } catch {
    return { theme: 'off', decorHeaderFooter: false };
  }
}

interface BrandLoaderProps {
  loading: boolean;
  seasonalTheme: SeasonalThemeId;
  decorHeaderFooter: boolean;
  seasonalEnabled: boolean;
}

const MIN_VISIBLE_MS = 520;
const EXIT_DURATION_MS = 340;

export function BrandLoader({
  loading,
  seasonalTheme,
  decorHeaderFooter,
  seasonalEnabled,
}: BrandLoaderProps) {
  const [visible, setVisible] = useState(true);
  const [exiting, setExiting] = useState(false);
  const [cached] = useState<CachedSeasonal>(readCachedSeasonal);
  const mountTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    if (loading || !visible) return;

    const elapsed = Date.now() - mountTimeRef.current;
    const waitBeforeExit = Math.max(0, MIN_VISIBLE_MS - elapsed);

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, waitBeforeExit);

    const unmountTimer = window.setTimeout(() => {
      setVisible(false);
    }, waitBeforeExit + EXIT_DURATION_MS);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [loading, visible]);

  if (!visible) return null;

  const resolvedTheme: SeasonalThemeId = !seasonalEnabled
    ? 'off'
    : loading && seasonalTheme === 'off'
      ? cached.theme
      : seasonalTheme;
  const resolvedDecor =
    loading && seasonalTheme === 'off'
      ? cached.decorHeaderFooter
      : decorHeaderFooter;

  return (
    <div
      className={`sw-loader ${exiting ? 'exiting' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Loading Silv Wears"
    >
      <div className="sw-loader-mark">
        <BrandMark
          className="h-[76px] w-[76px] drop-shadow-[0_14px_30px_rgba(24,35,86,0.28)]"
          seasonalTheme={resolvedTheme}
          decorHeaderFooter={resolvedDecor}
        />
      </div>
    </div>
  );
}
