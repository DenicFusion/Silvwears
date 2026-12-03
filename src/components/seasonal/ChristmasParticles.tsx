import { useEffect, useRef } from 'react';
import type { SeasonalIntensity } from '../../shared/types';

interface ChristmasParticlesProps {
  intensity: SeasonalIntensity;
  fallingEffect: boolean;
  decorHeaderFooter: boolean;
}

const SCALE_BY_INTENSITY: Record<SeasonalIntensity, number> = {
  light: 0.55,
  medium: 1,
  heavy: 1.4,
};

const LIGHT_COLORS = ['#E84A43', '#30A46C', '#F2C14E', '#5B7CFF'];

export default function ChristmasParticles({
  intensity,
  fallingEffect,
  decorHeaderFooter,
}: ChristmasParticlesProps) {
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

    const baseCount = window.innerWidth < 768 ? 38 : 76;
    const count = Math.max(
      14,
      Math.round(baseCount * SCALE_BY_INTENSITY[intensity])
    );

    const flakes = Array.from({ length: count }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 1.4 + Math.random() * 2.6,
      vy: 0.45 + Math.random() * 0.95,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + Math.random() * 0.5,
    }));

    const isDark = () =>
      document.documentElement.dataset.theme === 'dark' ||
      (document.documentElement.dataset.theme !== 'light' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);

    const tick = () => {
      if (!paused) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        ctx.clearRect(0, 0, w, h);
        const dark = isDark();

        for (const f of flakes) {
          f.y += f.vy;
          f.phase += 0.015;
          f.x += Math.sin(f.phase) * 0.42;

          if (f.y > h + 8) {
            f.y = -8;
            f.x = Math.random() * w;
          }
          if (f.x > w + 8) f.x = -8;
          if (f.x < -8) f.x = w + 8;

          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = dark
            ? `rgba(255, 255, 255, ${f.alpha})`
            : `rgba(218, 230, 255, ${Math.min(0.9, f.alpha + 0.2)})`;
          ctx.fill();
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
  }, [fallingEffect, intensity]);

  return (
    <>
      {decorHeaderFooter && (
        <div
          aria-hidden="true"
          className="sw-xmas-lights pointer-events-none fixed top-0 right-0 left-0 z-[19] flex h-4 justify-between overflow-hidden px-3"
        >
          {Array.from({ length: 18 }).map((_, i) => (
            <span
              key={i}
              className="sw-xmas-bulb"
              style={{
                background: LIGHT_COLORS[i % LIGHT_COLORS.length],
                animationDelay: `${(i % 4) * 0.9}s`,
              }}
            />
          ))}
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
