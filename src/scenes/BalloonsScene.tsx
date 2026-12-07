import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BalloonEngine, type BalloonItem } from '@/components/BalloonEngine';
import { balloonMessages, siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

export function BalloonsScene({ onContinue }: SceneProps) {
  const total = siteConfig.features?.balloons21 ? Math.min(21, balloonMessages.length) : 12;
  const minPops = siteConfig.balloons.minPopsToContinue ?? 5;

  const [poppedCount, setPoppedCount] = useState(0);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const enteredAtRef = useRef(Date.now());
  const reachedFiveRef = useRef(false);

  const handlePop = (balloon: BalloonItem) => {
    const msgIdx = poppedCount % balloonMessages.length;
    const msg = balloonMessages[msgIdx];
    const nextCount = poppedCount + 1;
    setPoppedCount(nextCount);
    setLastMessage(msg);

    track(EC.BALLOON_POP, { i: balloon.id, msgId: msgIdx, n: nextCount }, 'balloons');

    if (nextCount >= minPops && !reachedFiveRef.current) {
      reachedFiveRef.current = true;
      const sec = Math.max(1, Math.round((Date.now() - enteredAtRef.current) / 1000));
      track(EC.BALLOON_FIVE, { sec }, 'balloons');
    }
  };

  return (
    <div className="pastel-sky relative flex min-h-dvh w-full flex-col items-center justify-between overflow-hidden px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[calc(max(1rem,env(safe-area-inset-top))+3.5rem)] text-center sm:px-6 sm:py-16">
      <BalloonEngine mode="opening" totalCount={total} active={true} onPop={handlePop} />

      {/* Header */}
      <div className="pointer-events-none relative z-10 mt-2 space-y-2">
        <h1 className="font-display text-3xl font-semibold text-[#3B2A2A] sm:text-4xl">
          {siteConfig.balloons.heading}
        </h1>
        <p className="text-sm text-[#6F5A5A]">{siteConfig.balloons.subheading}</p>
        <div className="inline-block rounded-full bg-white/80 px-4 py-1 text-xs font-medium text-[#8A5A44] shadow-sm ring-1 ring-[#F2DDD7]">
          Popped {poppedCount}/{total}
        </div>
      </div>

      {/* Floating revealed message card */}
      <div className="pointer-events-none relative z-10 flex min-h-[120px] items-center justify-center px-4">
        <AnimatePresence mode="wait">
          {lastMessage && (
            <motion.div
              key={lastMessage + poppedCount}
              initial={{ opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.35 }}
              className="glass-card max-w-md rounded-3xl px-7 py-5"
            >
              <p className="font-hand text-2xl text-[#3B2A2A] sm:text-3xl">{lastMessage}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom controls */}
      <div className="relative z-10 flex items-center gap-3">
        {poppedCount >= minPops ? (
          <motion.button
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            type="button"
            onClick={() => onContinue('continue')}
            className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-8 py-3.5 text-sm font-medium text-white shadow-lg transition hover:scale-105"
          >
            Continue →
          </motion.button>
        ) : (
          <button
            type="button"
            onClick={() => {
              track(EC.BALLOON_SKIP, { popped: poppedCount }, 'balloons');
              onContinue('skip');
            }}
            className="cursor-pointer rounded-full bg-white/75 px-5 py-2.5 text-xs font-medium text-[#6F5A5A] ring-1 ring-[#EBC9C3] transition hover:bg-white"
          >
            Skip for now →
          </button>
        )}
      </div>
    </div>
  );
}

export default BalloonsScene;
