import { useEffect, useRef } from 'react';
import type { ActiveSeasonalThemeId, SeasonalIntensity } from '../../shared/types';

interface FestiveParticlesProps {
  theme: Exclude<ActiveSeasonalThemeId, 'christmas'>;
  intensity: SeasonalIntensity;
  fallingEffect: boolean;
  decorHeaderFooter: boolean;
}

const SCALE: Record<SeasonalIntensity, number> = {
  light: 0.6,
  medium: 1,
  heavy: 1.6,
};

const SEASON_GLYPHS: Record<
  Exclude<ActiveSeasonalThemeId, 'christmas'>,
  { g: string[]; c: string }
> = {
  new_year: { g: ['✦', '●'], c: '#E0B84A' },
  valentine: { g: ['❤', '♥'], c: '#E0457B' },
  easter: { g: ['🥚', '🐣'], c: '#A78BFA' },
  eid: { g: ['☪', '✦'], c: '#2DD4BF' },
  halloween: { g: ['🦇', '🎃'], c: '#F59E0B' },
  black_friday: { g: ['★'], c: '#E0B84A' },
  independence_day: { g: ['●'], c: '#22A55B' },
};

export default function FestiveParticles({
  theme,
  intensity,
  fallingEffect,
  decorHeaderFooter,
}: FestiveParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!fallingEffect) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let paused = document.hidden;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const spec = SEASON_GLYPHS[theme];
    const baseCount = window.innerWidth < 700 ? 28 : 56;
    const count = Math.max(14, Math.round(baseCount * SCALE[intensity]));

    const particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 9 + Math.random() * 12,
      v: 0.4 + Math.random() * 0.9,
      w: Math.random() * 6,
      g: spec.g[i % spec.g.length],
      o: 0.55 + Math.random() * 0.45,
    }));

    const tick = () => {
      if (!paused) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = spec.c;

        for (const p of particles) {
          p.y += p.v;
          p.w += 0.02;
          p.x += Math.sin(p.w) * 0.5;
          if (p.y > h + 20) {
            p.y = -20;
            p.x = Math.random() * w;
          }
          ctx.globalAlpha = p.o;
          ctx.font = `${p.r}px serif`;
          ctx.fillText(p.g, p.x, p.y);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onVis = () => {
      paused = document.hidden;
    };

    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [theme, intensity, fallingEffect]);

  return (
    <>
      {decorHeaderFooter && theme === 'independence_day' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 right-0 left-0 z-[19] grid h-1 grid-cols-3"
        >
          <span className="bg-[#008751]" />
          <span className="bg-white" />
          <span className="bg-[#008751]" />
        </div>
      )}

      {fallingEffect && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[15] h-full w-full"
        />
      )}
    </>
  );
}
