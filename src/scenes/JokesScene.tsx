import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { audioManager } from '@/lib/audio';
import { jokeEntries, siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

export function JokesScene({ onContinue }: SceneProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [direction, setDirection] = useState(1);
  const [viewedIds, setViewedIds] = useState<string[]>(() =>
    jokeEntries[0] ? [jokeEntries[0].id] : []
  );

  const cardEnteredAtRef = useRef<number>(Date.now());
  const trackedIdsRef = useRef<Set<string>>(new Set());

  const total = jokeEntries.length;
  const currentJoke = jokeEntries[currentIdx];
  const isLast = currentIdx === total - 1;

  // Track each viewed card cleanly
  useEffect(() => {
    if (!currentJoke) return;
    cardEnteredAtRef.current = Date.now();
    setViewedIds((prev) => (prev.includes(currentJoke.id) ? prev : [...prev, currentJoke.id]));

    if (!trackedIdsRef.current.has(currentJoke.id)) {
      trackedIdsRef.current.add(currentJoke.id);
      track(
        EC.JOKE_REVEAL,
        { id: currentJoke.id, sec_on_card: 1, order: trackedIdsRef.current.size },
        'jokes'
      );
    }
  }, [currentJoke]);

  const goTo = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= total) return;
    audioManager.playSfx('pop');
    setDirection(nextIdx > currentIdx ? 1 : -1);
    setCurrentIdx(nextIdx);
  };

  return (
    <div className="pastel-sky flex min-h-dvh w-full flex-col items-center justify-center px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-20 sm:px-6">
      <div className="mx-auto flex w-full max-w-xl flex-col items-center text-center">
        <h1 className="font-display text-3xl font-semibold text-[#3B2A2A] sm:text-5xl">
          {siteConfig.jokes.heading}
        </h1>
        <p className="mt-2 text-sm text-[#6F5A5A] sm:text-base">{siteConfig.jokes.subheading}</p>

        {/* Progress counter */}
        <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/80 px-4 py-1 text-xs font-medium text-[#8A5A44] shadow-sm ring-1 ring-[#F2DDD7]">
          <span>
            {currentIdx + 1} of {total}
          </span>
        </div>

        {/* Single-card Inside Jokes Slideshow */}
        <div className="mt-6 w-full">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={currentJoke.id}
              custom={direction}
              initial={{ opacity: 0, x: direction * 36 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -36 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="glass-card relative w-full overflow-hidden rounded-3xl p-5 text-center sm:p-7"
            >
              <h2 className="font-display text-2xl font-semibold text-[#3B2A2A] sm:text-3xl">
                {currentJoke.title}
              </h2>

              <div className="mt-5 flex min-h-[200px] w-full items-center justify-center rounded-2xl bg-[#FFF9F5] px-5 py-7 ring-1 ring-[#F2DDD7] sm:min-h-[220px] sm:px-8 sm:py-9">
                <p className="font-hand text-2xl leading-relaxed text-[#3B2A2A] sm:text-3xl">
                  {currentJoke.reveal}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Slide navigation controls */}
        <div className="mt-6 flex w-full items-center justify-between gap-3">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => goTo(currentIdx - 1)}
            className="flex h-11 cursor-pointer items-center gap-1 rounded-full bg-white/85 px-5 text-sm font-medium text-[#5E4545] shadow-sm ring-1 ring-[#EBC9C3] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </button>

          {/* Clickable progress dots */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {jokeEntries.map((j, idx) => {
              const active = idx === currentIdx;
              const seen = viewedIds.includes(j.id);
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={`Go to joke ${idx + 1}`}
                  className={`h-2.5 cursor-pointer rounded-full transition-all ${
                    active
                      ? 'w-6 bg-[#D97C8B]'
                      : seen
                        ? 'w-2.5 bg-[#E7B971]'
                        : 'w-2.5 bg-[#EBC9C3]'
                  }`}
                />
              );
            })}
          </div>

          {!isLast ? (
            <button
              type="button"
              onClick={() => goTo(currentIdx + 1)}
              className="flex h-11 cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-5 text-sm font-medium text-white shadow-md transition hover:brightness-105 active:scale-95"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onContinue('continue')}
              className="flex h-11 cursor-pointer items-center gap-1 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-5 text-sm font-medium text-white shadow-md transition hover:brightness-105 active:scale-95"
            >
              Continue →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default JokesScene;
