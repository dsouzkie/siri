import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { siteConfig, timelineEntries, type TimelineEntry } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

export function TimelineScene({ onContinue }: SceneProps) {
  const reduced = useReducedMotion();
  const [selected, setSelected] = useState<{ entry: TimelineEntry; idx: number } | null>(null);
  const [currentAge, setCurrentAge] = useState(0);

  const lightboxOpenedAtRef = useRef<number>(0);
  const maxScrollRef = useRef(0);
  const lastScrollEmitRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const maxScrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.min(100, Math.round((window.scrollY / maxScrollable) * 100));
      if (pct > maxScrollRef.current) maxScrollRef.current = pct;

      setCurrentAge(Math.min(21, Math.round((pct / 100) * 21)));

      const now = Date.now();
      if (now - lastScrollEmitRef.current >= 1000) {
        lastScrollEmitRef.current = now;
        track(EC.SCROLL_DEPTH, { pct, max: maxScrollRef.current }, 'timeline');
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const openPhoto = (entry: TimelineEntry, idx: number) => {
    setSelected({ entry, idx });
    lightboxOpenedAtRef.current = Date.now();
    track(EC.PHOTO_OPEN, { idx, title: entry.title }, 'timeline');
  };

  const closePhoto = () => {
    if (!selected) return;
    const dwell = Math.max(1, Math.round((Date.now() - lightboxOpenedAtRef.current) / 1000));
    track(EC.PHOTO_CLOSE, { idx: selected.idx, dwell }, 'timeline');
    setSelected(null);
  };

  return (
    <div className="pastel-sky relative min-h-dvh w-full px-4 pb-[max(4rem,env(safe-area-inset-bottom))] pt-20 sm:px-8">
      {/* Sticky Age 0 -> 21 chip */}
      {siteConfig.features?.timelineAgeCounter && (
        <div className="fixed left-[max(1rem,env(safe-area-inset-left))] top-[max(1rem,env(safe-area-inset-top))] z-30 rounded-full bg-white/85 px-4 py-2 text-xs font-medium text-[#8A5A44] shadow-sm backdrop-blur-md ring-1 ring-[#F2DDD7] sm:left-6 sm:top-6">
          Age <span className="font-display text-sm font-bold text-[#D97C8B]">{currentAge}</span> → 21
        </div>
      )}

      <div className="mx-auto max-w-4xl">
        <div className="mb-16 text-center">
          <h1 className="font-display text-4xl font-semibold text-[#3B2A2A] sm:text-5xl">
            {siteConfig.timeline.heading}
          </h1>
          <p className="mt-3 text-sm text-[#6F5A5A] sm:text-base">
            {siteConfig.timeline.subheading}
          </p>
        </div>

        {/* Winding vertical timeline */}
        <div className="relative space-y-16 pb-12">
          {/* Center dotted line */}
          <div
            className="pointer-events-none absolute bottom-0 left-1/2 top-0 hidden w-0.5 -translate-x-1/2 border-l-2 border-dashed border-[#E6B8B0] md:block"
            aria-hidden="true"
          />

          {timelineEntries.map((entry, idx) => {
            const isLeft = idx % 2 === 0;
            const rot = ((idx * 7) % 5) - 2; // subtle -2..2 deg
            return (
              <motion.article
                key={idx}
                initial={reduced ? { opacity: 1 } : { opacity: 0, y: 28 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                onViewportEnter={() => {
                  track(EC.ENTRY_VIEW, { idx, ms: 1000 }, 'timeline');
                }}
                className={`relative flex flex-col items-center md:flex-row ${
                  isLeft ? 'md:justify-start' : 'md:justify-end'
                }`}
              >
                {/* Heart/star node on center line */}
                <div
                  className="pointer-events-none absolute left-1/2 top-1/2 hidden h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#FFF9F5] text-sm shadow-sm ring-2 ring-[#F7C8D0] md:flex"
                  aria-hidden="true"
                >
                  {idx % 2 === 0 ? '💛' : '✨'}
                </div>

                {/* Polaroid Card */}
                <button
                  type="button"
                  onClick={() => openPhoto(entry, idx)}
                  style={{ transform: reduced ? undefined : `rotate(${rot}deg)` }}
                  className="group relative w-full max-w-sm cursor-pointer rounded-2xl bg-white p-3.5 pb-5 text-left shadow-xl shadow-[#BA7E72]/15 ring-1 ring-[#F2DDD7] transition duration-300 hover:scale-[1.02] hover:shadow-2xl md:w-[44%]"
                >
                  {/* Washi tape detail */}
                  <div
                    className="pointer-events-none absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 -rotate-2 rounded-xs bg-[#FBD6BD]/75 shadow-xs"
                    aria-hidden="true"
                  />

                  <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#FFF4EE]">
                    <img
                      src={entry.image}
                      alt={entry.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  </div>

                  <div className="mt-3.5 px-1">
                    <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-[#B37A6E]">
                      <span>{entry.date}</span>
                      {typeof entry.age === 'number' && <span>Age {entry.age}</span>}
                    </div>
                    <h2 className="font-display mt-1 text-xl font-semibold text-[#3B2A2A]">
                      {entry.title}
                    </h2>
                    <p className="font-hand mt-1 text-xl leading-snug text-[#6F5A5A]">
                      {entry.caption}
                    </p>
                  </div>
                </button>
              </motion.article>
            );
          })}
        </div>

        {/* Closing card */}
        <div className="mt-10 text-center">
          <div className="glass-card mx-auto max-w-lg rounded-3xl p-8">
            <p className="font-display text-2xl italic text-[#3B2A2A]">
              {siteConfig.timeline.closingLine}
            </p>
            <button
              type="button"
              onClick={() => onContinue('continue')}
              className="mt-6 cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-8 py-3.5 text-sm font-medium text-white shadow-lg transition hover:scale-105"
            >
              Continue →
            </button>
          </div>
        </div>
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closePhoto}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#23192D]/80 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-4 shadow-2xl sm:p-6"
            >
              <button
                type="button"
                onClick={closePhoto}
                aria-label="Close photo"
                className="absolute right-3 top-3 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/90 text-[#3B2A2A] shadow-md hover:bg-[#FFF1EA] sm:right-4 sm:top-4"
              >
                <X className="h-5 w-5" />
              </button>
              <img
                src={selected.entry.image}
                alt={selected.entry.title}
                className="max-h-[58dvh] w-full rounded-2xl bg-[#FFF9F5] object-contain sm:max-h-[65dvh]"
              />
              <div className="mt-4 text-center">
                <p className="text-xs uppercase tracking-wider text-[#B37A6E]">
                  {selected.entry.date}
                </p>
                <h3 className="font-display mt-1 text-2xl font-semibold text-[#3B2A2A]">
                  {selected.entry.title}
                </h3>
                <p className="font-hand mt-1 text-2xl text-[#6F5A5A]">{selected.entry.caption}</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default TimelineScene;
