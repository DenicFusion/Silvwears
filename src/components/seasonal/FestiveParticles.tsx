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
  heavy: 1.4,
};

const PALETTES: Record<Exclude<ActiveSeasonalThemeId, 'christmas'>, string[]> = {
  new_year: ['#F2C14E', '#8D9BFF', '#FFFFFF', '#2F40E0'],
  valentine: ['#E84A6F', '#FF8FA8', '#D92B57'],
  easter: ['#F6B8D0', '#B6E6BD', '#FFE699', '#B9D6FF'],
  eid: ['#E0B84A', '#F7DC88', '#2E9E6B'],
  halloween: ['#F97316', '#A855F7', '#FACC15'],
  black_friday: ['#E0B84A', '#F7DC88', '#D4A017'],
  independence_day: ['#008751', '#FFFFFF', '#22A86B'],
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
    const startTs = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const colors = PALETTES[theme];
    const isOneTimeBurst = theme === 'new_year';
    const baseCount = window.innerWidth < 768 ? 22 : 42;
    const count = Math.max(
      10,
      Math.round((isOneTimeBurst ? baseCount * 1.5 : baseCount) * SCALE[intensity])
    );

    const w0 = window.innerWidth;
    const h0 = window.innerHeight;
    const particles = Array.from({ length: count }, (_, i) => {
      if (isOneTimeBurst) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
        const speed = 3 + Math.random() * 6;
        return {
          x: i % 2 === 0 ? w0 * 0.28 : w0 * 0.72,
          y: h0 * 0.38,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 3 + Math.random() * 4,
          color: colors[i % colors.length],
          phase: Math.random() * Math.PI * 2,
          alpha: 0.9,
        };
      }
      return {
        x: Math.random() * w0,
        y: Math.random() * h0,
        vx: (Math.random() - 0.5) * 0.4,
        vy:
          theme === 'valentine'
            ? -(0.45 + Math.random() * 0.65)
            : 0.4 + Math.random() * 0.7,
        size: 3 + Math.random() * 4,
        color: colors[i % colors.length],
        phase: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.4,
      };
    });

    const tick = (now: number) => {
      const elapsed = now - startTs;
      if (isOneTimeBurst && elapsed > 4600) {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        return;
      }

      if (!paused) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        ctx.clearRect(0, 0, w, h);

        for (const p of particles) {
          p.phase += 0.025;
          if (isOneTimeBurst) {
            p.vy += 0.12;
            p.x += p.vx;
            p.y += p.vy;
            p.alpha = Math.max(0, 1 - elapsed / 4600);
          } else {
            p.x += p.vx + Math.sin(p.phase) * 0.35;
            p.y += p.vy;
            if (p.vy > 0 && p.y > h + 12) {
              p.y = -12;
              p.x = Math.random() * w;
            } else if (p.vy < 0 && p.y < -12) {
              p.y = h + 12;
              p.x = Math.random() * w;
            }
          }

          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.phase * 0.5);

          if (theme === 'valentine') {
            const s = p.size * 0.6;
            ctx.beginPath();
            ctx.moveTo(0, s);
            ctx.bezierCurveTo(-s * 1.4, -s * 0.4, -s * 0.6, -s * 1.4, 0, -s * 0.4);
            ctx.bezierCurveTo(s * 0.6, -s * 1.4, s * 1.4, -s * 0.4, 0, s);
            ctx.fill();
          } else if (theme === 'eid' || theme === 'black_friday') {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
          }
          ctx.restore();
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
      {decorHeaderFooter && theme === 'halloween' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 right-0 left-0 z-[18] flex justify-between opacity-35"
        >
          <svg viewBox="0 0 80 80" className="h-14 w-14 text-[var(--ink)]">
            <path
              d="M0 0 L80 0 M0 0 L0 80 M0 0 L56 56 M0 28 Q28 28 28 0 M0 52 Q52 52 52 0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </svg>
          <svg viewBox="0 0 80 80" className="h-14 w-14 -scale-x-100 text-[var(--ink)]">
            <path
              d="M0 0 L80 0 M0 0 L0 80 M0 0 L56 56 M0 28 Q28 28 28 0 M0 52 Q52 52 52 0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </svg>
        </div>
      )}

      {decorHeaderFooter && theme === 'eid' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-2 right-3 z-[18] opacity-75"
        >
          <svg viewBox="0 0 40 40" className="h-7 w-7 text-[#E0B84A]">
            <path
              d="M26 8 A12 12 0 1 0 32 28 A9 9 0 1 1 26 8 Z"
              fill="currentColor"
            />
          </svg>
        </div>
      )}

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
