import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Mic, Scissors, Wind } from 'lucide-react';
import { audioManager } from '@/lib/audio';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

type CakeStage = 'lit' | 'blown' | 'cut';

export function CakeScene({ onContinue }: SceneProps) {
  const [stage, setStage] = useState<CakeStage>('lit');
  const [micPromptOpen, setMicPromptOpen] = useState(true);
  const [micActive, setMicActive] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [blowStrength, setBlowStrength] = useState(0); // 0..1
  const [holdingBlow, setHoldingBlow] = useState(false);
  const [cutProgress, setCutProgress] = useState(0);

  const enteredAtRef = useRef(Date.now());
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  const sustainMsRef = useRef(0);
  const draggingKnifeRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const stageRef = useRef<CakeStage>('lit');
  stageRef.current = stage;

  const stopMic = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicActive(false);
    audioManager.unduck('mic');
  }, []);

  useEffect(() => {
    return () => {
      stopMic();
    };
  }, [stopMic]);

  const extinguishCandles = useCallback(
    (mode: 'mic' | 'click') => {
      if (stageRef.current !== 'lit') return;
      stageRef.current = 'blown';
      stopMic();
      setStage('blown');
      setBlowStrength(0);
      audioManager.playSfx('blow');

      const sec = Math.max(1, Math.round((Date.now() - enteredAtRef.current) / 1000));
      track(EC.BLOW_OUT, { sec, mode }, 'cake');

      try {
        void confetti({
          particleCount: 80,
          spread: 75,
          origin: { y: 0.55 },
          colors: ['#F7C8D0', '#FBD6BD', '#E7B971', '#E5DAF8'],
        });
      } catch {
        // silent
      }
    },
    [stopMic]
  );

  // Hold-to-blow fallback timer
  useEffect(() => {
    if (!holdingBlow || stage !== 'lit') return;
    track(EC.BLOW_MODE, { mode: 'click' }, 'cake');
    track(EC.BLOW_TRY, { mode: 'click' }, 'cake');
    const started = performance.now();
    const id = window.setInterval(() => {
      const pct = Math.min(1, (performance.now() - started) / 650);
      setBlowStrength(pct);
      if (pct >= 1) {
        window.clearInterval(id);
        setHoldingBlow(false);
        extinguishCandles('click');
      }
    }, 30);
    return () => {
      window.clearInterval(id);
      if (stageRef.current === 'lit') setBlowStrength(0);
    };
  }, [holdingBlow, stage, extinguishCandles]);

  const enableMic = async () => {
    setMicPromptOpen(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      track(EC.MIC_PERM, { status: 'denied' }, 'cake');
      setMicDenied(true);
      setMicActive(false);
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = AC ? new AC() : null;
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      track(EC.MIC_PERM, { status: 'granted' }, 'cake');
      track(EC.BLOW_MODE, { mode: 'mic' }, 'cake');
      audioManager.duck('mic');
      setMicActive(true);

      if (!ctx) {
        setMicDenied(true);
        return;
      }
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      let lastTs = performance.now();
      let attempted = false;

      const loop = (now: number) => {
        if (stageRef.current !== 'lit') return;
        const dt = now - lastTs;
        lastTs = now;

        analyser.getByteFrequencyData(freqData);
        // Low-frequency breath energy (bins 1..24)
        let sum = 0;
        for (let i = 1; i <= 24; i++) sum += freqData[i];
        const avg = sum / 24;
        const norm = Math.min(1, Math.max(0, (avg - 25) / 85));
        setBlowStrength(norm);

        if (norm > 0.35) {
          if (!attempted) {
            attempted = true;
            track(EC.BLOW_TRY, { mode: 'mic' }, 'cake');
          }
          sustainMsRef.current += dt;
          if (sustainMsRef.current >= 600) {
            extinguishCandles('mic');
            return;
          }
        } else {
          sustainMsRef.current = Math.max(0, sustainMsRef.current - dt * 1.4);
        }

        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch {
      track(EC.MIC_PERM, { status: 'denied' }, 'cake');
      setMicDenied(true);
      setMicActive(false);
    }
  };

  const completeCut = () => {
    if (stage !== 'blown') return;
    setStage('cut');
    setCutProgress(100);
    audioManager.playSfx('slice');
    setTimeout(() => audioManager.playSfx('popper'), 220);

    const sec = Math.max(1, Math.round((Date.now() - enteredAtRef.current) / 1000));
    track(EC.CAKE_CUT, { sec }, 'cake');

    try {
      void confetti({
        particleCount: 110,
        spread: 95,
        origin: { y: 0.6 },
        colors: ['#F7C8D0', '#FBD6BD', '#E7B971', '#E5DAF8', '#FFFFFF'],
      });
    } catch {
      // silent
    }
  };

  const leanDeg = blowStrength * 28;
  const flameScale = Math.max(0.35, 1 - blowStrength * 0.55);
  const useNumberCandles = siteConfig.features?.cakeNumberCandles !== false;

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#2C1F33] via-[#452E43] to-[#2B1D2C] px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-20 text-center text-[#FFF6F0] sm:px-6 sm:py-16">
      {/* Warm candlelight ambient glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[min(420px,95vw)] w-[min(420px,95vw)] -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-700"
        style={{
          background:
            'radial-gradient(circle, rgba(255,210,138,0.28) 0%, rgba(247,200,208,0.08) 45%, transparent 72%)',
          opacity: stage === 'lit' ? 1 : 0.25,
        }}
      />

      <div className="relative z-10 max-w-xl space-y-3">
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">
          {stage === 'lit'
            ? siteConfig.cake.prompt
            : stage === 'blown'
              ? siteConfig.cake.cutPrompt
              : siteConfig.cake.afterCutText}
        </h1>
        {stage === 'lit' && micActive && (
          <p className="text-xs text-[#F4DFB0]">
            Listening… blow gently into your microphone 💨
          </p>
        )}
      </div>

      {/* Layered SVG Birthday Cake */}
      <div
        className={`relative z-10 my-6 w-full max-w-[340px] select-none sm:my-8 ${stage === 'blown' ? 'cursor-crosshair touch-none' : ''}`}
        onPointerDown={(e) => {
          if (stage === 'blown') {
            draggingKnifeRef.current = true;
            lastPointerRef.current = { x: e.clientX, y: e.clientY };
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }
        }}
        onPointerMove={(e) => {
          if (stage === 'blown' && draggingKnifeRef.current) {
            const prev = lastPointerRef.current;
            const dist = prev
              ? Math.hypot(e.clientX - prev.x, e.clientY - prev.y)
              : Math.hypot(e.movementX, e.movementY);
            lastPointerRef.current = { x: e.clientX, y: e.clientY };
            setCutProgress((p) => {
              const next = Math.min(100, p + dist * 0.9);
              if (next >= 85) {
                draggingKnifeRef.current = false;
                lastPointerRef.current = null;
                completeCut();
              }
              return next;
            });
          }
        }}
        onPointerUp={() => {
          draggingKnifeRef.current = false;
          lastPointerRef.current = null;
        }}
        onPointerCancel={() => {
          draggingKnifeRef.current = false;
          lastPointerRef.current = null;
        }}
      >
        <svg viewBox="0 0 340 290" className="mx-auto h-auto w-full max-w-[340px]">
          {/* Cake stand / plate */}
          <ellipse cx="170" cy="256" rx="135" ry="18" fill="#EAD7CE" />
          <ellipse cx="170" cy="252" rx="124" ry="13" fill="#FFF8F3" />

          {/* Bottom tier */}
          <rect x="64" y="170" width="212" height="80" rx="16" fill="#F7C8D0" />
          {/* Drip frosting bottom */}
          <path
            d="M64 182 Q82 204 100 184 Q118 206 136 184 Q154 202 172 184 Q190 206 208 184 Q226 202 244 184 Q260 200 276 182 L276 170 L64 170 Z"
            fill="#FFF7F2"
          />
          {/* Name piped on cake */}
          <text
            x="170"
            y="224"
            textAnchor="middle"
            fontFamily="Caveat, cursive"
            fontSize="32"
            fontWeight="700"
            fill="#8A4B5A"
          >
            {siteConfig.cake.nameOnCake}
          </text>

          {/* Top tier */}
          <rect x="96" y="106" width="148" height="66" rx="14" fill="#FBD6BD" />
          <path
            d="M96 118 Q114 136 132 118 Q150 138 168 118 Q186 136 204 118 Q224 136 244 118 L244 106 L96 106 Z"
            fill="#FFF7F2"
          />

          {/* Decorative gold pearls */}
          {[108, 128, 148, 170, 192, 212, 232].map((cx) => (
            <circle key={cx} cx={cx} cy="168" r="3.5" fill="#E7B971" />
          ))}

          {/* Candles: "2" and "1" number candles + 2 tiny sparklers */}
          {useNumberCandles ? (
            <>
              <text
                x="148"
                y="102"
                textAnchor="middle"
                fontFamily="Playfair Display, Georgia, serif"
                fontSize="54"
                fontWeight="700"
                fill="#E7B971"
                stroke="#FFF7F2"
                strokeWidth="2"
              >
                2
              </text>
              <text
                x="192"
                y="102"
                textAnchor="middle"
                fontFamily="Playfair Display, Georgia, serif"
                fontSize="54"
                fontWeight="700"
                fill="#E7B971"
                stroke="#FFF7F2"
                strokeWidth="2"
              >
                1
              </text>
              {/* Tiny side candles */}
              <rect x="116" y="76" width="6" height="30" rx="3" fill="#E5DAF8" />
              <rect x="218" y="76" width="6" height="30" rx="3" fill="#F7C8D0" />
            </>
          ) : (
            [130, 155, 185, 210].map((x) => (
              <rect key={x} x={x - 4} y="66" width="8" height="40" rx="4" fill="#E7B971" />
            ))
          )}

          {/* Flames or Smoke Wisps */}
          {(useNumberCandles
            ? [
                { x: 148, y: 54 },
                { x: 192, y: 54 },
                { x: 119, y: 69 },
                { x: 221, y: 69 },
              ]
            : [
                { x: 130, y: 58 },
                { x: 155, y: 58 },
                { x: 185, y: 58 },
                { x: 210, y: 58 },
              ]
          ).map((f, idx) =>
            stage === 'lit' ? (
              <g
                key={idx}
                transform={`translate(${f.x}, ${f.y}) rotate(${leanDeg}) scale(${flameScale})`}
              >
                <ellipse cx="0" cy="-6" rx="7" ry="13" fill="#FFAA4C" opacity="0.9">
                  <animate
                    attributeName="ry"
                    values="12;14.5;11.5;13.5;12"
                    dur={`${0.55 + idx * 0.1}s`}
                    repeatCount="indefinite"
                  />
                </ellipse>
                <ellipse cx="0" cy="-4" rx="3.5" ry="7" fill="#FFF7B2" />
              </g>
            ) : (
              <motion.path
                key={idx}
                d={`M${f.x} ${f.y} Q${f.x - 6} ${f.y - 16} ${f.x + 5} ${f.y - 32}`}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="2"
                fill="none"
                initial={{ opacity: 0.8, y: 0 }}
                animate={{ opacity: 0, y: -18 }}
                transition={{ duration: 2.2, ease: 'easeOut' }}
              />
            )
          )}

          {/* Animated cut slice */}
          {stage === 'cut' && (
            <motion.g
              initial={{ x: 0, y: 0, opacity: 0 }}
              animate={{ x: 56, y: 12, opacity: 1 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            >
              <polygon points="180,170 250,170 250,245 180,245" fill="#FCE0E5" stroke="#E697A6" strokeWidth="1.5" />
              <line x1="180" y1="205" x2="250" y2="205" stroke="#FFF7F2" strokeWidth="6" />
              <text x="215" y="232" textAnchor="middle" fontSize="14" fill="#8A4B5A">
                🍰
              </text>
            </motion.g>
          )}
        </svg>

        {/* Subtle blow strength meter */}
        {stage === 'lit' && (
          <div className="mx-auto mt-2 h-2 w-48 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#FBD6BD] to-[#E7B971] transition-all duration-75"
              style={{ width: `${Math.round(blowStrength * 100)}%` }}
            />
          </div>
        )}
      </div>

      {/* Controls by stage */}
      <div className="relative z-10 flex flex-col items-center gap-3">
        {stage === 'lit' && micPromptOpen && (
          <div className="max-w-sm rounded-3xl bg-white/10 p-5 backdrop-blur-md ring-1 ring-white/15">
            <p className="text-sm font-medium text-[#FFF6F0]">
              {siteConfig.cake.micPrePromptTitle}
            </p>
            <p className="mt-1 text-xs text-[#DFCBD2]">{siteConfig.cake.micPrePromptBody}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => void enableMic()}
                className="flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E697A6] to-[#E6BC7B] px-5 py-2.5 text-xs font-medium text-white shadow-md transition hover:brightness-105"
              >
                <Mic className="h-3.5 w-3.5" />
                Use Microphone
              </button>
              <button
                type="button"
                onClick={() => setMicPromptOpen(false)}
                className="cursor-pointer rounded-full bg-white/15 px-5 py-2.5 text-xs font-medium text-[#FFF6F0] hover:bg-white/25"
              >
                Use Button Instead
              </button>
            </div>
          </div>
        )}

        {stage === 'lit' && !micPromptOpen && (
          <div className="flex flex-col items-center gap-2">
            {micDenied && (
              <p className="text-xs text-[#FBD6BD]">
                No worries — hold the button below to blow them out!
              </p>
            )}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setHoldingBlow(true);
              }}
              onPointerUp={() => setHoldingBlow(false)}
              onPointerLeave={() => setHoldingBlow(false)}
              onPointerCancel={() => setHoldingBlow(false)}
              onContextMenu={(e) => e.preventDefault()}
              className="flex cursor-pointer touch-none select-none items-center gap-2 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-7 py-3.5 text-sm font-medium text-white shadow-lg transition active:scale-95"
            >
              <Wind className="h-4 w-4" />
              Hold to blow out candles
            </button>
          </div>
        )}

        {stage === 'blown' && (
          <div className="space-y-3">
            {cutProgress > 0 && cutProgress < 100 && (
              <p className="text-xs text-[#F4DFB0]">Keep dragging across the cake…</p>
            )}
            <button
              type="button"
              onClick={completeCut}
              className="flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-8 py-3.5 text-sm font-medium text-white shadow-lg transition hover:scale-105"
            >
              <Scissors className="h-4 w-4" />
              Cut the Cake 🍰
            </button>
          </div>
        )}

        {stage === 'cut' && (
          <motion.button
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            type="button"
            onClick={() => onContinue('continue')}
            className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-9 py-3.5 text-sm font-medium text-white shadow-lg transition hover:scale-105"
          >
            Continue →
          </motion.button>
        )}
      </div>
    </div>
  );
}

export default CakeScene;
