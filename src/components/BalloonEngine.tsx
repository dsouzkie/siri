import { useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { audioManager } from '@/lib/audio';

export type BalloonKind = 'normal' | 'golden' | 'heart';

export interface BalloonItem {
  id: number;
  x: number; // 0..100 vw%
  y: number; // 0..120 vh%
  speed: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  size: number;
  color: string;
  kind: BalloonKind;
  label?: string;
  msgIndex?: number;
}

const PASTEL_COLORS = [
  '#F7B2C4',
  '#FBD6BD',
  '#E5DAF8',
  '#F4DFB0',
  '#F7C8D0',
  '#CBE8E0',
  '#F9C6B2',
];

interface BalloonEngineProps {
  mode: 'opening' | 'game';
  totalCount?: number;
  active: boolean;
  includeGolden21?: boolean;
  onPop: (balloon: BalloonItem) => void;
}

export function BalloonEngine({
  mode,
  totalCount = 21,
  active,
  includeGolden21 = true,
  onPop,
}: BalloonEngineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const balloonsRef = useRef<BalloonItem[]>([]);
  const nextIdRef = useRef(1);
  const onPopRef = useRef(onPop);
  onPopRef.current = onPop;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const cw = rect.width || window.innerWidth;
      const ch = rect.height || window.innerHeight;
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const isNarrow = window.innerWidth < 480;
    const sizeScale = isNarrow ? 0.88 : 1;

    const spawnBalloon = (msgIdx?: number, startY?: number): BalloonItem => {
      const id = nextIdRef.current++;
      let kind: BalloonKind = 'normal';
      let color = PASTEL_COLORS[id % PASTEL_COLORS.length];
      let label: string | undefined;

      if (mode === 'game') {
        const r = Math.random();
        if (r < 0.06) {
          kind = 'heart';
          color = '#E86C88';
          label = '💛';
        } else if (r < 0.18 && includeGolden21) {
          kind = 'golden';
          color = '#E7B971';
          label = '21';
        }
      }

      return {
        id,
        x: 10 + Math.random() * 80,
        y: startY ?? 108 + Math.random() * 14,
        speed: mode === 'game' ? 14 + Math.random() * 18 : 6.5 + Math.random() * 2.5,
        swayAmp: 1.5 + Math.random() * 2.2,
        swayFreq: 0.7 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        size: (kind === 'golden' ? 38 : 34 + Math.random() * 12) * sizeScale,
        color,
        kind,
        label,
        msgIndex: msgIdx,
      };
    };

    // Steady count in opening mode keeps 6–8 balloons comfortably in frame at all times
    const OPENING_STEADY_COUNT = 9;
    let nextOpeningMsgIdx = 0;

    // Initialize balloons evenly distributed across the viewport
    balloonsRef.current = [];
    if (mode === 'opening') {
      for (let i = 0; i < OPENING_STEADY_COUNT; i++) {
        const ySlot = 15 + (i / OPENING_STEADY_COUNT) * 95;
        const xBand = ((i % 3) * 28) + 14 + Math.random() * 16;
        const b = spawnBalloon(nextOpeningMsgIdx++, ySlot);
        b.x = Math.min(88, Math.max(12, xBand));
        balloonsRef.current.push(b);
      }
    } else {
      for (let i = 0; i < 10; i++) {
        balloonsRef.current.push(spawnBalloon(undefined, 70 + Math.random() * 55));
      }
    }

    let rafId = 0;
    let lastTs = performance.now();
    let spawnAcc = 0;

    const drawBalloon = (b: BalloonItem, w: number, h: number, timeSec: number) => {
      const sway = Math.sin(timeSec * b.swayFreq + b.phase) * b.swayAmp;
      const cx = ((b.x + sway) / 100) * w;
      const cy = (b.y / 100) * h;
      const rx = b.size * 0.85;
      const ry = b.size * 1.05;

      // String
      ctx.beginPath();
      ctx.moveTo(cx, cy + ry + 3);
      ctx.quadraticCurveTo(cx + sway * 2, cy + ry + 24, cx - sway, cy + ry + 48);
      ctx.strokeStyle = 'rgba(179, 138, 128, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Balloon body
      ctx.save();
      ctx.beginPath();
      if (b.kind === 'heart') {
        const s = b.size * 0.9;
        ctx.moveTo(cx, cy + s * 0.75);
        ctx.bezierCurveTo(cx - s * 1.2, cy + s * 0.1, cx - s * 1.1, cy - s * 0.95, cx, cy - s * 0.3);
        ctx.bezierCurveTo(cx + s * 1.1, cy - s * 0.95, cx + s * 1.2, cy + s * 0.1, cx, cy + s * 0.75);
      } else {
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      }
      ctx.fillStyle = b.color;
      ctx.shadowColor = b.kind === 'golden' ? 'rgba(231,185,113,0.55)' : 'rgba(186,126,114,0.2)';
      ctx.shadowBlur = b.kind === 'golden' ? 18 : 10;
      ctx.fill();
      ctx.restore();

      // Gloss highlight
      ctx.beginPath();
      ctx.ellipse(cx - rx * 0.32, cy - ry * 0.28, rx * 0.22, ry * 0.34, -0.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.fill();

      // Knot
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy + ry - 1);
      ctx.lineTo(cx + 4, cy + ry - 1);
      ctx.lineTo(cx, cy + ry + 5);
      ctx.closePath();
      ctx.fillStyle = b.color;
      ctx.fill();

      if (b.label) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 16px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label, cx, cy + 1);
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      const timeSec = now / 1000;

      ctx.clearRect(0, 0, w, h);

      if (active) {
        if (mode === 'game') {
          spawnAcc += dt;
          if (spawnAcc > 0.55 && balloonsRef.current.length < 18) {
            spawnAcc = 0;
            balloonsRef.current.push(spawnBalloon());
          }
        } else {
          // Keep a constant, even flow in opening mode so 6-8 balloons stay in frame
          spawnAcc += dt;
          if (balloonsRef.current.length < OPENING_STEADY_COUNT && spawnAcc > 0.65) {
            spawnAcc = 0;
            balloonsRef.current.push(spawnBalloon(nextOpeningMsgIdx++, 108 + Math.random() * 8));
          }
        }
      }

      const list = balloonsRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const b = list[i];
        if (active) {
          b.y -= b.speed * dt;
        }
        if (b.y < -12) {
          if (mode === 'opening') {
            b.y = 110 + Math.random() * 8;
            b.x = 10 + Math.random() * 80;
          } else {
            list.splice(i, 1);
            continue;
          }
        }
        drawBalloon(b, w, h, timeSec);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    const handlePointer = (e: PointerEvent) => {
      if (!active) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const w = rect.width || window.innerWidth;
      const h = rect.height || window.innerHeight;
      const timeSec = performance.now() / 1000;
      const touchBoost = e.pointerType === 'touch' ? 1.3 : 1;

      const list = balloonsRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        const b = list[i];
        const sway = Math.sin(timeSec * b.swayFreq + b.phase) * b.swayAmp;
        const cx = ((b.x + sway) / 100) * w;
        const cy = (b.y / 100) * h;
        const dx = (px - cx) / (b.size * 0.95 * touchBoost);
        const dy = (py - cy) / (b.size * 1.15 * touchBoost);
        if (dx * dx + dy * dy <= 1) {
          const [popped] = list.splice(i, 1);
          audioManager.playSfx('pop');
          try {
            void confetti({
              particleCount: popped.kind === 'normal' ? 18 : 32,
              spread: 55,
              startVelocity: 24,
              origin: { x: px / w, y: py / h },
              colors: [popped.color, '#FFF9F5', '#E7B971'],
            });
          } catch {
            // silent
          }
          onPopRef.current(popped);
          break;
        }
      }
    };

    canvas.addEventListener('pointerdown', handlePointer);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', handlePointer);
    };
  }, [active, includeGolden21, mode, totalCount]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 h-full w-full cursor-pointer touch-none"
      aria-label="Floating balloons"
    />
  );
}
