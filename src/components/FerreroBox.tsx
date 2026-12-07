import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Gift, Sparkles } from 'lucide-react';
import { audioManager } from '@/lib/audio';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';

export function FerreroBox() {
  const reduced = useReducedMotion();
  const [opened, setOpened] = useState(false);
  const [showChit, setShowChit] = useState(false);
  const [eaten, setEaten] = useState<number[]>([]);

  const handleOpen = () => {
    if (opened) return;
    setOpened(true);
    audioManager.playSfx('popper');
    setTimeout(() => audioManager.playSfx('chime'), 320);
    track(EC.FERRERO_OPEN, undefined, 'letter');

    try {
      void confetti({
        particleCount: 55,
        spread: 75,
        origin: { y: 0.65 },
        colors: ['#E7B971', '#F7DF9C', '#C98A2E', '#FFF8E6', '#F7C8D0'],
      });
    } catch {
      // silent
    }

    setTimeout(() => setShowChit(true), reduced ? 120 : 850);
  };

  const handleEat = (idx: number) => {
    if (!opened || eaten.includes(idx)) return;
    setEaten((prev) => [...prev, idx]);
    audioManager.playSfx('pop');
    track(EC.FERRERO_EAT, { idx: idx + 1 }, 'letter');
  };

  return (
    <div className="mt-10 flex flex-col items-center text-center">
      <div className="glass-card w-full max-w-xl rounded-3xl p-5 sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-[#FFF3D6] px-4 py-1 text-xs font-semibold text-[#9C6B21] ring-1 ring-[#E7B971]/60">
          <Gift className="h-3.5 w-3.5" />
          Here&apos;s your gift 🎁
        </div>

        <h2 className="font-display mt-3 text-2xl font-semibold text-[#3B2A2A] sm:text-3xl">
          Digital Box of Ferrero Rochers 🍫
        </h2>
        <p className="mt-1 text-xs text-[#6F5A5A]">
          {opened
            ? eaten.length > 0
              ? `You ate ${eaten.length}/16 digital chocolates 😋`
              : 'Tap any chocolate to take a bite ✨'
            : 'Delivered from Koramangala → Sarjapur · Zero shipping charges'}
        </p>

        {/* Interactive 3D-style Ferrero Rocher Box */}
        <div
          className="relative mx-auto mt-6 w-full max-w-[340px] select-none"
          style={{ perspective: '950px' }}
        >
          {/* Base Luxury Gold Tray */}
          <div
            onClick={!opened ? handleOpen : undefined}
            className={`relative rounded-2xl border-2 border-[#D9A755] bg-gradient-to-br from-[#6B3E26] via-[#4D2A18] to-[#3B1F11] p-4 shadow-2xl shadow-[#7D4F24]/30 ${
              !opened ? 'cursor-pointer transition hover:scale-[1.02]' : ''
            }`}
          >
            {/* Inner gold trim */}
            <div className="grid grid-cols-4 gap-2 rounded-xl border border-[#E7B971]/50 bg-[#2E170C]/80 p-2.5 sm:gap-3 sm:p-3">
              {Array.from({ length: 16 }).map((_, idx) => {
                const isEaten = eaten.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!opened || isEaten}
                    onClick={() => handleEat(idx)}
                    aria-label={`Ferrero Rocher ${idx + 1}`}
                    className={`group relative flex aspect-square items-center justify-center rounded-full transition ${
                      opened && !isEaten ? 'cursor-pointer hover:scale-110 active:scale-90' : ''
                    }`}
                  >
                    {/* Brown pleated paper cup */}
                    <div className="absolute inset-0 rounded-full border border-dashed border-[#8B5A3C]/70 bg-[#4A2511] shadow-inner" />

                    {!isEaten ? (
                      /* Crinkled Gold Foil Ball */
                      <div
                        className="relative h-[82%] w-[82%] rounded-full shadow-md"
                        style={{
                          background:
                            'radial-gradient(circle at 32% 28%, #FFF6C4 0%, #F2C96B 35%, #C9912E 72%, #8F5E12 100%)',
                        }}
                      >
                        {/* Iconic tiny white-and-gold oval Ferrero sticker on top */}
                        <div className="absolute left-1/2 top-1/2 h-[34%] w-[64%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#C9912E] bg-white/95 shadow-xs" />
                      </div>
                    ) : (
                      <span className="relative text-[10px] text-[#C9A27E]/70">😋</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Clear Acrylic Lid with Ferrero Rocher Emblem & Gold Ribbon */}
            <motion.div
              initial={false}
              animate={
                opened
                  ? {
                      rotateX: reduced ? 0 : 118,
                      opacity: reduced ? 0 : 0.18,
                      y: reduced ? -10 : -8,
                    }
                  : { rotateX: 0, opacity: 1, y: 0 }
              }
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              style={{
                transformOrigin: 'top center',
                pointerEvents: opened ? 'none' : 'auto',
              }}
              className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 border-[#F5D68E] bg-gradient-to-br from-white/55 via-[#FFF8E6]/35 to-[#E7B971]/35 backdrop-blur-[2px] shadow-inner"
            >
              {/* Gold ribbon */}
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-5 -translate-x-1/2 bg-gradient-to-b from-[#F5D68E] via-[#D9A755] to-[#B8832E] opacity-90 shadow-sm" />
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-5 -translate-y-1/2 bg-gradient-to-r from-[#F5D68E] via-[#D9A755] to-[#B8832E] opacity-90 shadow-sm" />

              {/* Iconic Oval Emblem */}
              <div className="relative z-10 rounded-full border-2 border-[#C9912E] bg-[#FFFDF7] px-5 py-2 shadow-lg">
                <div className="font-display text-[11px] font-bold tracking-[0.18em] text-[#5C3418]">
                  FERRERO
                </div>
                <div className="font-display -mt-0.5 text-[10px] font-semibold tracking-[0.22em] text-[#B8832E]">
                  ROCHER
                </div>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Open Button before opening */}
        {!opened && (
          <button
            type="button"
            onClick={handleOpen}
            className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#D9A755] via-[#E7B971] to-[#C48252] px-7 py-3 text-sm font-medium text-white shadow-lg shadow-[#D9A755]/30 transition hover:scale-105 active:scale-95"
          >
            <Sparkles className="h-4 w-4" />
            Open Your Ferrero Rocher Box ✨
          </button>
        )}

        {/* Folded Chit revealed after opening */}
        <AnimatePresence>
          {showChit && (
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.92, rotate: -2 }}
              animate={{ opacity: 1, y: 0, scale: 1, rotate: -1 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="relative mx-auto mt-7 max-w-md rounded-2xl border border-[#E7CFAF] bg-[#FFFDF7] px-6 py-5 shadow-xl shadow-[#8B6B56]/15"
            >
              {/* Tiny gold tape at top of chit */}
              <div
                className="pointer-events-none absolute -top-2.5 left-1/2 h-5 w-16 -translate-x-1/2 rounded-xs bg-[#F4DFB0]/90"
                aria-hidden="true"
              />
              <p className="font-hand text-2xl leading-snug text-[#3B2A2A] sm:text-3xl">
                if you want an actual box lmk and ill send it right away :P
              </p>
              <p className="mt-2 text-right font-hand text-xl text-[#9C6B21]">— Kittu 💛🍫</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
