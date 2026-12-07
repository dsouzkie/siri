import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Send, Sparkles } from 'lucide-react';
import { audioManager } from '@/lib/audio';
import { submitWish } from '@/lib/api';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

export function WishJarScene({ onContinue }: SceneProps) {
  const maxWishes = siteConfig.wishes.maxWishes ?? 5;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [count, setCount] = useState(0);
  const [floatingId, setFloatingId] = useState(0);
  const typedOnceRef = useRef(false);

  useEffect(() => {
    track(EC.WISH_OPEN, undefined, 'wishes');
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || count >= maxWishes) return;

    setSending(true);
    await submitWish(trimmed);
    setSending(false);

    const nextCount = count + 1;
    setCount(nextCount);
    setText('');
    setFloatingId((n) => n + 1);
    audioManager.playSfx('chime');
    // Privacy rule: NEVER send wish text into events — only count & length
    track(EC.WISH_SENT, { count: nextCount, length: trimmed.length }, 'wishes');
  };

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#201930] via-[#342648] to-[#271C36] px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-20 text-center text-[#FFF6F0] sm:px-6">
      <div className="relative z-10 w-full max-w-lg space-y-5 sm:space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-semibold sm:text-5xl">
            {siteConfig.wishes.heading}
          </h1>
          <p className="text-sm text-[#DAC9DC]">{siteConfig.wishes.subheading}</p>
        </div>

        {/* Glowing Glass Jar */}
        <div className="relative mx-auto flex h-52 w-48 items-center justify-center sm:h-60 sm:w-52">
          <AnimatePresence>
            {floatingId > 0 && (
              <motion.div
                key={floatingId}
                initial={{ y: 70, opacity: 1, scale: 0.9 }}
                animate={{ y: -25, opacity: 0, scale: 1.15 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.3, ease: 'easeOut' }}
                className="pointer-events-none absolute z-20 flex h-10 w-10 items-center justify-center rounded-full bg-[#F4DFB0] text-lg shadow-lg shadow-[#E7B971]/60"
              >
                ✨
              </motion.div>
            )}
          </AnimatePresence>

          <svg width="190" height="225" viewBox="0 0 190 225" fill="none">
            {/* Lid */}
            <rect x="52" y="14" width="86" height="18" rx="6" fill="#E7B971" />
            <rect x="60" y="32" width="70" height="10" rx="3" fill="#D5A25A" />
            {/* Jar body */}
            <path
              d="M54 42 C32 58, 28 84, 30 165 C31 196, 48 210, 95 210 C142 210, 159 196, 160 165 C162 84, 158 58, 136 42 Z"
              fill="rgba(255, 245, 232, 0.12)"
              stroke="rgba(255, 240, 224, 0.45)"
              strokeWidth="2.5"
            />
            {/* Glass reflection */}
            <path
              d="M48 76 C44 108, 45 144, 49 175"
              stroke="rgba(255,255,255,0.32)"
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Glowing wish orbs inside jar */}
            {Array.from({ length: count }).map((_, i) => {
              const positions = [
                { cx: 74, cy: 174 },
                { cx: 112, cy: 178 },
                { cx: 92, cy: 148 },
                { cx: 68, cy: 132 },
                { cx: 118, cy: 136 },
              ];
              const pos = positions[i % positions.length];
              return (
                <g key={i}>
                  <circle cx={pos.cx} cy={pos.cy} r="14" fill="#E7B971" fillOpacity="0.28" />
                  <circle cx={pos.cx} cy={pos.cy} r="6.5" fill="#FFF3C4" />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Wish Input Form */}
        {count < maxWishes ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <textarea
              rows={3}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (!typedOnceRef.current && e.target.value.length > 0) {
                  typedOnceRef.current = true;
                  track(EC.WISH_TYPE, undefined, 'wishes');
                }
              }}
              placeholder={siteConfig.wishes.placeholder}
              maxLength={500}
              className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-base text-[#FFF6F0] placeholder:text-[#C5B3CA] outline-none backdrop-blur-md focus:border-[#E7B971] sm:text-sm"
            />
            <div className="flex items-center justify-between text-xs text-[#C5B3CA]">
              <span>
                {count === 0
                  ? 'Even one wish is enough ✨'
                  : count === 1
                    ? 'Your wish is glowing in the jar ✨'
                    : `${count} wishes glowing in the jar ✨`}
              </span>
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-6 py-2.5 text-sm font-medium text-white shadow-lg transition hover:brightness-105 disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                {sending ? 'Sending…' : siteConfig.wishes.buttonText}
              </button>
            </div>
          </form>
        ) : (
          <div className="rounded-2xl bg-white/10 p-4 text-sm text-[#F4DFB0]">
            <Sparkles className="mx-auto mb-1 h-5 w-5" />
            All {maxWishes} wishes are safely glowing in the jar ✨
          </div>
        )}

        <p className="font-hand text-2xl text-[#F7DFC4]">{siteConfig.wishes.closingLine}</p>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => onContinue(count > 0 ? 'continue' : 'skip')}
            className="cursor-pointer rounded-full bg-white/15 px-8 py-3 text-sm font-medium text-[#FFF6F0] ring-1 ring-white/25 transition hover:bg-white/25"
          >
            {count > 0 ? 'Continue →' : 'Skip for now →'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default WishJarScene;
