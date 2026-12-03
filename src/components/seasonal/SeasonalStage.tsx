import { lazy, Suspense, useEffect, useState } from 'react';
import { SEASONAL_THEME_LABELS } from '../../shared/seasonal';
import type {
  ActiveSeasonalThemeId,
  SeasonalSettings,
  SeasonalThemeId,
} from '../../shared/types';

const ChristmasParticles = lazy(() => import('./ChristmasParticles'));
const FestiveParticles = lazy(() => import('./FestiveParticles'));

interface SeasonalStageProps {
  activeTheme: SeasonalThemeId;
  seasonal: SeasonalSettings;
  seasonalEnabled: boolean;
  previewTheme: ActiveSeasonalThemeId | null;
  onExitPreview: () => void;
}

export function SeasonalStage({
  activeTheme,
  seasonal,
  seasonalEnabled,
  previewTheme,
  onExitPreview,
}: SeasonalStageProps) {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const showParticles =
    seasonalEnabled &&
    activeTheme !== 'off' &&
    (seasonal.fallingEffect || seasonal.decorHeaderFooter);

  return (
    <>
      {showParticles && (
        <Suspense fallback={null}>
          {activeTheme === 'christmas' ? (
            <ChristmasParticles
              intensity={seasonal.intensity}
              fallingEffect={seasonal.fallingEffect && !reducedMotion}
              decorHeaderFooter={seasonal.decorHeaderFooter}
            />
          ) : (
            <FestiveParticles
              theme={activeTheme}
              intensity={seasonal.intensity}
              fallingEffect={seasonal.fallingEffect && !reducedMotion}
              decorHeaderFooter={seasonal.decorHeaderFooter}
            />
          )}
        </Suspense>
      )}

      {previewTheme && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-[70] flex items-center gap-2.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--ink)] shadow-lg"
        >
          <span>Previewing {SEASONAL_THEME_LABELS[previewTheme]} theme</span>
          <button
            type="button"
            onClick={onExitPreview}
            className="cursor-pointer rounded-full border-0 bg-[var(--accent)] px-2.5 py-1 text-xs font-bold text-[var(--aink)]"
          >
            Exit preview
          </button>
        </div>
      )}
    </>
  );
}
