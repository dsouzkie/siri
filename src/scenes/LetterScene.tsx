import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { FastForward, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import { audioManager } from '@/lib/audio';
import { FerreroBox } from '@/components/FerreroBox';
import { letterMarkdown, siteConfig, twentyOneItems } from '@/lib/content';
import { EC } from '@/lib/codes';
import { setMediaActive, track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

function toGraphemes(text: string): string[] {
  try {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
      return Array.from(seg.segment(text), (s) => s.segment);
    }
  } catch {
    // fallback below
  }
  return Array.from(text);
}

export function LetterScene({ onContinue }: SceneProps) {
  const reduced = useReducedMotion();

  // Strip [sparkle] tags for display while remembering their grapheme offsets
  // (grapheme-safe splitting ensures multi-codepoint emojis like ❤️ and 🫶🏻 never split mid-type)
  const { graphemes, sparkleOffsets } = useMemo(() => {
    const offsets: number[] = [];
    const all: string[] = [];
    const parts = letterMarkdown.trim().split('[sparkle]');
    parts.forEach((part, idx) => {
      const chunk = toGraphemes(part);
      all.push(...chunk);
      if (idx < parts.length - 1) offsets.push(all.length);
    });
    return { graphemes: all, sparkleOffsets: offsets };
  }, []);

  const [index, setIndex] = useState(() => (reduced ? graphemes.length : 0));
  const [playing, setPlaying] = useState(!reduced);
  const [speed, setSpeed] = useState(1); // 0.6 .. 2.2
  const [show21, setShow21] = useState(false);
  const [sparkleBurst, setSparkleBurst] = useState(0);

  const cursorRef = useRef<HTMLSpanElement | null>(null);
  const startedAtRef = useRef(Date.now());
  const doneLoggedRef = useRef(false);
  const lastPenRef = useRef(0);
  const lastAutoScrollRef = useRef(0);

  const isDone = index >= graphemes.length;

  useEffect(() => {
    setMediaActive(playing && !isDone);
    return () => setMediaActive(false);
  }, [playing, isDone]);

  useEffect(() => {
    if (!playing || isDone || reduced) return;
    const ch = graphemes[index];
    let delay = 38 / speed;
    if (ch === '.' || ch === '!' || ch === '?') delay = 320 / speed;
    else if (ch === ',' || ch === '—') delay = 160 / speed;
    else if (ch === '\n') delay = 380 / speed;
    else delay = (26 + Math.random() * 24) / speed;

    const timer = window.setTimeout(() => {
      const next = index + 1;
      setIndex(next);

      const now = performance.now();
      if (ch && ch.trim() && now - lastPenRef.current > 110) {
        lastPenRef.current = now;
        audioManager.playSfx('pen');
      }

      if (sparkleOffsets.includes(next)) {
        setSparkleBurst((b) => b + 1);
        audioManager.playSfx('chime');
      }

      if (next >= graphemes.length && !doneLoggedRef.current) {
        doneLoggedRef.current = true;
        const total_sec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        track(EC.LETTER_DONE, { total_sec }, 'letter');
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [graphemes, index, isDone, playing, reduced, sparkleOffsets, speed]);

  // Keep writing position gently scrolled into view without fighting mobile scrolling
  useEffect(() => {
    if (!playing || isDone || reduced) return;
    const now = performance.now();
    if (now - lastAutoScrollRef.current < 450) return;
    const el = cursorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.bottom > window.innerHeight * 0.78) {
      lastAutoScrollRef.current = now;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [index, isDone, playing, reduced]);

  const pct = Math.round((index / Math.max(1, graphemes.length)) * 100);

  const handleTogglePlay = () => {
    if (isDone) return;
    const next = !playing;
    setPlaying(next);
    track(next ? EC.LETTER_PLAY : EC.LETTER_PAUSE, { pct }, 'letter');
  };

  const handleSkip = () => {
    track(EC.LETTER_SKIP, { pct }, 'letter');
    setIndex(graphemes.length);
    setPlaying(false);
    if (!doneLoggedRef.current) {
      doneLoggedRef.current = true;
      const total_sec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      track(EC.LETTER_DONE, { total_sec }, 'letter');
    }
  };

  const handleReplay = () => {
    track(EC.LETTER_REPLAY, undefined, 'letter');
    doneLoggedRef.current = false;
    startedAtRef.current = Date.now();
    setIndex(0);
    setPlaying(true);
  };

  return (
    <div className="min-h-dvh w-full bg-gradient-to-b from-[#EDE0D4] via-[#F4E9DF] to-[#EADAD0] px-3.5 pb-[max(4rem,env(safe-area-inset-bottom))] pt-20 sm:px-8">
      <div className="mx-auto max-w-2xl">
        {/* Controls bar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/75 px-4 py-2.5 shadow-sm backdrop-blur-md ring-1 ring-[#E7D5C7]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={isDone}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#3B2A2A] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={handleSkip}
              disabled={isDone}
              className="flex cursor-pointer items-center gap-1 rounded-xl bg-[#FFF4EE] px-3 py-1.5 text-xs font-medium text-[#5E4545] hover:bg-[#FDE6DC] disabled:opacity-40"
            >
              <FastForward className="h-3.5 w-3.5" />
              Skip
            </button>
            <button
              type="button"
              onClick={handleReplay}
              className="flex cursor-pointer items-center gap-1 rounded-xl bg-[#FFF4EE] px-3 py-1.5 text-xs font-medium text-[#5E4545] hover:bg-[#FDE6DC]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Replay
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#6F5A5A]">
            Speed
            <input
              type="range"
              min="0.6"
              max="2.2"
              step="0.2"
              value={speed}
              onChange={(e) => {
                const v = Number(e.target.value);
                setSpeed(v);
                track(EC.LETTER_SPEED, { value: v }, 'letter');
              }}
              className="w-20 accent-[#D97C8B]"
            />
            <span className="w-7 text-right font-mono">{speed.toFixed(1)}x</span>
          </label>
        </div>

        {/* Parchment sheet */}
        <div
          className="relative overflow-hidden rounded-3xl bg-[#FFFBF4] p-5 shadow-2xl shadow-[#8B6B56]/20 ring-1 ring-[#E8D7C3] sm:p-12"
          style={{
            backgroundImage:
              'repeating-linear-gradient(transparent, transparent 35px, rgba(217, 190, 165, 0.22) 36px)',
          }}
        >
          {/* Floating sparkle burst at [sparkle] lines */}
          {sparkleBurst > 0 && !reduced && (
            <motion.div
              key={sparkleBurst}
              initial={{ opacity: 0.9, y: 12, scale: 0.8 }}
              animate={{ opacity: 0, y: -36, scale: 1.25 }}
              transition={{ duration: 1.4 }}
              className="pointer-events-none absolute right-6 top-6 text-2xl sm:right-8 sm:top-8"
              aria-hidden="true"
            >
              ✨💛✨
            </motion.div>
          )}

          <h1 className="font-hand text-3xl font-bold text-[#8A4B5A] sm:text-4xl">
            {siteConfig.letter.heading}
          </h1>

          <div className="font-hand mt-6 whitespace-pre-wrap text-[22px] leading-[36px] text-[#3B2A2A] sm:text-[28px]">
            {graphemes.slice(0, index).join('')}
            {!isDone && (
              <span ref={cursorRef} className="ml-0.5 inline-block animate-pulse text-[#C48252]">
                ✒️
              </span>
            )}
          </div>

          {isDone && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="font-hand mt-10 whitespace-pre-line text-right text-3xl font-semibold text-[#8A4B5A]"
            >
              {siteConfig.letter.signature}
            </motion.div>
          )}
        </div>

        {/* Digital Ferrero Rocher Gift Box */}
        {isDone && <FerreroBox />}

        {/* Optional "21 Things I Love About You" list */}
        {isDone && siteConfig.features?.twentyOneList && (
          <div className="mt-8 text-center">
            {!show21 ? (
              <button
                type="button"
                onClick={() => {
                  setShow21(true);
                  audioManager.playSfx('chime');
                  track(EC.LIST_21, { opened: true }, 'letter');
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-white/90 px-6 py-3 text-sm font-medium text-[#8A4B5A] shadow-md ring-1 ring-[#F2DDD7] transition hover:scale-105"
              >
                <Sparkles className="h-4 w-4 text-[#E7B971]" />
                Read 21 Things I Love About You ✨
              </button>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-card rounded-3xl p-6 text-left sm:p-8"
              >
                <h2 className="font-display mb-5 text-center text-2xl font-semibold text-[#3B2A2A]">
                  21 Things I Love About You 💛
                </h2>
                <ol className="space-y-3">
                  {twentyOneItems.map((item, i) => (
                    <motion.li
                      key={item.n}
                      initial={reduced ? { opacity: 1 } : { opacity: 0, x: -8 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: Math.min(i * 0.04, 0.4) }}
                      className="flex items-start gap-3 rounded-2xl bg-white/75 px-4 py-3 text-sm text-[#3B2A2A] ring-1 ring-[#F2DDD7]/70"
                    >
                      <span className="font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F7C8D0]/60 text-xs font-bold text-[#8A4B5A]">
                        {item.n}
                      </span>
                      <span className="leading-relaxed">{item.text}</span>
                    </motion.li>
                  ))}
                </ol>
              </motion.div>
            )}
          </div>
        )}

        {isDone && (
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => onContinue('continue')}
              className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-9 py-3.5 text-sm font-medium text-white shadow-lg transition hover:scale-105"
            >
              Continue →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default LetterScene;
