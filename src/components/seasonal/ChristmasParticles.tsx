import { useEffect, useRef } from 'react';
import type { SeasonalIntensity } from '../../shared/types';

interface ChristmasParticlesProps {
  intensity: SeasonalIntensity;
  fallingEffect: boolean;
  decorHeaderFooter: boolean;
}

const SCALE_BY_INTENSITY: Record<SeasonalIntensity, number> = {
  light: 0.6,
  medium: 1,
  heavy: 1.6,
};

const SNOW_GLYPHS = ['❄', '❅', '❆'];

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

    const baseCount = window.innerWidth < 700 ? 28 : 56;
    const count = Math.max(
      14,
      Math.round(baseCount * SCALE_BY_INTENSITY[intensity])
    );

    const flakes = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 9 + Math.random() * 12,
      v: 0.4 + Math.random() * 0.9,
      w: Math.random() * 6,
      g: SNOW_GLYPHS[i % SNOW_GLYPHS.length],
      o: 0.55 + Math.random() * 0.45,
    }));

    const tick = () => {
      if (!paused) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#8FB8FF';

        for (const p of flakes) {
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
  }, [fallingEffect, intensity]);

  return (
    <>
      {decorHeaderFooter && (
        <div aria-hidden="true" className="sw-xmas-lights-strip" />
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
