import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { BookOpen, Gamepad2, Phone, RotateCcw, Trophy } from 'lucide-react';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

// Normalized points forming "21" for fireworks burst
const SHAPE_21: Array<[number, number]> = [
  // "2"
  [-0.55, -0.35], [-0.42, -0.45], [-0.26, -0.42], [-0.2, -0.28],
  [-0.28, -0.1], [-0.42, 0.08], [-0.55, 0.28], [-0.55, 0.42],
  [-0.4, 0.42], [-0.24, 0.42], [-0.14, 0.42],
  // "1"
  [0.24, -0.32], [0.36, -0.45], [0.36, -0.25], [0.36, -0.05],
  [0.36, 0.15], [0.36, 0.35], [0.22, 0.42], [0.5, 0.42],
];

export function FinaleScene({ onJumpTo, onOpenMiniGame }: SceneProps) {
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showToast, setShowToast] = useState(false);

  useEffect(() => {
    track(EC.FINALE_REACH, undefined, 'finale');

    if (siteConfig.features?.finaleAchievementToast) {
      const t = window.setTimeout(() => setShowToast(true), 1200);
      return () => window.clearTimeout(t);
    }
  }, []);

  // Gentle confetti loop
  useEffect(() => {
    if (reduced) return;
    const fire = () => {
      try {
        void confetti({
          particleCount: 38,
          spread: 70,
          origin: { x: 0.2 + Math.random() * 0.6, y: 0.55 },
          colors: ['#F7C8D0', '#FBD6BD', '#E7B971', '#E5DAF8', '#FFFFFF'],
        });
      } catch {
        // silent
      }
    };
    fire();
    const id = window.setInterval(fire, 4200);
    return () => window.clearInterval(id);
  }, [reduced]);

  // Canvas fireworks over skyline (with "21" bursts!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduced) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let viewW = window.innerWidth;
    let viewH = window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      viewW = rect.width || window.innerWidth;
      viewH = rect.height || window.innerHeight;
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      alpha: number;
      color: string;
      r: number;
    }

    const particles: Particle[] = [];
    const colors = ['#F7C8D0', '#FBD6BD', '#F4DFB0', '#E5DAF8', '#FFFFFF'];

    const burstNormal = (cx: number, cy: number) => {
      const color = colors[Math.floor(Math.random() * colors.length)];
      for (let i = 0; i < 42; i++) {
        const angle = (Math.PI * 2 * i) / 42 + Math.random() * 0.1;
        const speed = 1.6 + Math.random() * 3.4;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          color,
          r: 2.2,
        });
      }
    };

    const burst21 = (cx: number, cy: number) => {
      const spreadScale = Math.min(4.5, Math.max(2.4, viewW / 95));
      for (const [px, py] of SHAPE_21) {
        particles.push({
          x: cx,
          y: cy,
          vx: px * spreadScale,
          vy: py * spreadScale,
          alpha: 1,
          color: '#F4DFB0',
          r: 3,
        });
      }
    };

    let lastBurst = 0;
    let burstCount = 0;
    let raf = 0;

    const loop = (now: number) => {
      ctx.fillStyle = 'rgba(13, 12, 29, 0.22)';
      ctx.fillRect(0, 0, viewW, viewH);

      if (now - lastBurst > 1300) {
        lastBurst = now;
        burstCount++;
        const cx = viewW * (0.2 + Math.random() * 0.6);
        const cy = viewH * (0.18 + Math.random() * 0.3);
        if (siteConfig.features?.finale21Fireworks && burstCount % 2 === 1) {
          burst21(viewW * 0.5, viewH * 0.26);
        } else {
          burstNormal(cx, cy);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.03;
        p.vx *= 0.985;
        p.alpha -= 0.014;
        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [reduced]);

  const headline = siteConfig.features?.finale21Fireworks
    ? `Happy 21st, ${siteConfig.recipientName} 💛`
    : siteConfig.finale.heading;

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-[#0D0C1D] px-5 pb-[max(3rem,env(safe-area-inset-bottom))] pt-24 text-center text-[#FFF6F0] sm:px-6 sm:py-20">
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 h-full w-full" />

      {/* Subtle night skyline silhouette */}
      <svg
        className="pointer-events-none fixed bottom-0 left-0 right-0 z-0 h-28 w-full opacity-55"
        viewBox="0 0 1200 120"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0 120 L0 80 L60 80 L60 55 L110 55 L110 85 L180 85 L180 40 L240 40 L240 75 L330 75 L330 30 L390 30 L390 70 L480 70 L480 48 L560 48 L560 82 L650 82 L650 35 L730 35 L730 78 L830 78 L830 44 L910 44 L910 72 L1020 72 L1020 50 L1110 50 L1110 82 L1200 82 L1200 120 Z"
          fill="#1B1833"
        />
      </svg>

      {/* Achievement unlocked toast */}
      {showToast && (
        <motion.div
          initial={{ opacity: 0, y: -24 }}
          animate={{ opacity: 1, y: 0 }}
          className="fixed left-1/2 top-[calc(max(1rem,env(safe-area-inset-top))+3.5rem)] z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-xs font-medium text-[#F4DFB0] backdrop-blur-md ring-1 ring-white/20 sm:top-6 sm:px-5"
        >
          <Trophy className="h-4 w-4 shrink-0 text-[#E7B971]" />
          <span className="truncate">Achievement unlocked: Level 21 🏆</span>
        </motion.div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        className="relative z-10 max-w-2xl space-y-5 sm:space-y-6"
      >
        <h1 className="font-display text-4xl font-semibold tracking-tight text-[#FFF6F0] sm:text-7xl">
          {headline}
        </h1>
        <p className="font-hand text-2xl leading-relaxed text-[#F7DFC4] sm:text-4xl">
          {siteConfig.finale.closingLine}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-6">
          <button
            type="button"
            onClick={() => {
              track(EC.FINALE_REPLAY, undefined, 'finale');
              onJumpTo('intro', 'jump');
            }}
            className="flex cursor-pointer items-center gap-2 rounded-full bg-white/15 px-6 py-3 text-sm font-medium text-white ring-1 ring-white/25 transition hover:bg-white/25"
          >
            <RotateCcw className="h-4 w-4" />
            Replay from the start
          </button>

          <button
            type="button"
            onClick={() => {
              track(EC.FINALE_GAME, undefined, 'finale');
              onOpenMiniGame();
            }}
            className="flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-7 py-3 text-sm font-medium text-white shadow-lg transition hover:scale-105"
          >
            <Gamepad2 className="h-4 w-4" />
            Play balloon game 🎈
          </button>

          <button
            type="button"
            onClick={() => {
              track(EC.FINALE_LETTER, undefined, 'finale');
              onJumpTo('letter', 'jump');
            }}
            className="flex cursor-pointer items-center gap-2 rounded-full bg-white/15 px-6 py-3 text-sm font-medium text-white ring-1 ring-white/25 transition hover:bg-white/25"
          >
            <BookOpen className="h-4 w-4" />
            Read the letter again
          </button>
        </div>

        <div className="pt-2">
          <a
            href="tel:+918217291353"
            onClick={() => track(EC.FINALE_CALL, undefined, 'finale')}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#F4DFB0]/15 px-7 py-3 text-sm font-medium text-[#F7DFC4] ring-1 ring-[#E7B971]/45 backdrop-blur-sm transition hover:scale-105 hover:bg-[#F4DFB0]/25 active:scale-95"
          >
            <Phone className="h-4 w-4 text-[#E7B971]" />
            Call me (if you want to) 📞
          </a>
        </div>
      </motion.div>
    </div>
  );
}

export default FinaleScene;
