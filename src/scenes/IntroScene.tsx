import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Eye, Headphones, Sparkles } from 'lucide-react';
import { audioManager } from '@/lib/audio';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

type PreCheckStep = 'laptop' | 'audio' | 'ready' | 'playing';

export function IntroScene({ onContinue }: SceneProps) {
  const reduced = useReducedMotion();
  const [step, setStep] = useState<PreCheckStep>('laptop');
  const [laptopReply, setLaptopReply] = useState<'yes' | 'no' | null>(null);
  const [audioReply, setAudioReply] = useState<'yes' | 'no' | null>(null);

  const [typed1, setTyped1] = useState('');
  const [showAgeFlip, setShowAgeFlip] = useState(false);
  const [ageFlipped, setAgeFlipped] = useState(false);
  const [typed2, setTyped2] = useState('');
  const [readyCta, setReadyCta] = useState(false);

  const line1 = siteConfig.intro.line1;
  const line2 = siteConfig.intro.line2;
  const useAgeFlip = Boolean(siteConfig.features?.introAgeFlip);
  const begun = step === 'playing';

  useEffect(() => {
    if (!begun) return;
    if (reduced) {
      setTyped1(line1);
      setShowAgeFlip(useAgeFlip);
      setAgeFlipped(true);
      setTyped2(line2);
      setReadyCta(true);
      return;
    }

    let cancelled = false;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    (async () => {
      for (let i = 1; i <= line1.length; i++) {
        if (cancelled) return;
        setTyped1(line1.slice(0, i));
        await sleep(55);
      }

      if (useAgeFlip) {
        await sleep(320);
        if (cancelled) return;
        setShowAgeFlip(true);
        await sleep(450);
        if (cancelled) return;
        setAgeFlipped(true);
        audioManager.playSfx('chime');
        await sleep(650);
      } else {
        await sleep(400);
      }

      for (let i = 1; i <= line2.length; i++) {
        if (cancelled) return;
        setTyped2(line2.slice(0, i));
        await sleep(48);
      }

      await sleep(350);
      if (!cancelled) setReadyCta(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [begun, line1, line2, reduced, useAgeFlip]);

  const handleTapBegin = () => {
    audioManager.startMusic('intro');
    audioManager.playSfx('chime');
    setStep('playing');
  };

  return (
    <div
      className={`relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-20 text-center transition-colors duration-1000 sm:px-6 ${
        begun ? 'pastel-sky' : 'bg-gradient-to-b from-[#23192D] via-[#3B263F] to-[#59384D]'
      }`}
    >
      {/* Rising decorative balloons after Tap to begin */}
      {begun && !reduced && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {[12, 26, 44, 68, 82, 91].map((left, idx) => (
            <motion.div
              key={idx}
              initial={{ y: '110vh', opacity: 0.7 }}
              animate={{ y: '-20vh', opacity: [0.65, 0.9, 0] }}
              transition={{
                duration: 11 + idx * 1.4,
                repeat: Infinity,
                delay: idx * 0.9,
                ease: 'linear',
              }}
              style={{ left: `${left}%` }}
              className="absolute"
            >
              <svg width="44" height="64" viewBox="0 0 60 88" fill="none">
                <ellipse
                  cx="30"
                  cy="34"
                  rx="22"
                  ry="27"
                  fill={['#F7C8D0', '#FBD6BD', '#E5DAF8', '#F4DFB0'][idx % 4]}
                />
                <path d="M30 61 Q34 74 28 86" stroke="#C9A8A1" strokeWidth="1.3" />
              </svg>
            </motion.div>
          ))}
        </div>
      )}

      {!begun ? (
        <AnimatePresence mode="wait">
          {/* Step 1: Full Concentration Check */}
          {step === 'laptop' && (
            <motion.div
              key="step-laptop"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="relative z-10 w-full max-w-md space-y-6 rounded-3xl bg-white/10 p-6 text-[#FFF5EE] shadow-2xl backdrop-blur-lg ring-1 ring-white/15 sm:p-8"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 text-[#F4DFB0]">
                <Eye className="h-7 w-7" />
              </div>

              <h2 className="font-display text-2xl font-semibold sm:text-3xl">
                Are you watching this with full concentration? 👀
              </h2>

              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playSfx('chime');
                    setLaptopReply('yes');
                    track(EC.INTRO_ANS, { q: 'concentration', ans: 'yes' }, 'intro');
                  }}
                  className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] to-[#E6BC7B] px-7 py-3 text-sm font-medium text-white shadow-md transition hover:scale-105"
                >
                  Yes 💛
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playSfx('pop');
                    setLaptopReply('no');
                    track(EC.INTRO_ANS, { q: 'concentration', ans: 'no' }, 'intro');
                  }}
                  className="cursor-pointer rounded-full bg-white/15 px-7 py-3 text-sm font-medium text-[#FFF5EE] ring-1 ring-white/25 transition hover:bg-white/25"
                >
                  No 😅
                </button>
              </div>

              <AnimatePresence mode="wait">
                {laptopReply === 'yes' && (
                  <motion.div
                    key="lap-yes"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-4 pt-2"
                  >
                    <p className="font-hand text-3xl text-[#F4DFB0]">good job siri piri 👏💛</p>
                    <button
                      type="button"
                      onClick={() => setStep('audio')}
                      className="cursor-pointer rounded-full bg-white/20 px-7 py-2.5 text-xs font-medium text-white ring-1 ring-white/30 transition hover:bg-white/30"
                    >
                      Next →
                    </button>
                  </motion.div>
                )}

                {laptopReply === 'no' && (
                  <motion.div
                    key="lap-no"
                    initial={{ x: 0, opacity: 0 }}
                    animate={{ x: [0, -8, 8, -5, 5, 0], opacity: 1 }}
                    transition={{ duration: 0.4 }}
                    className="space-y-4 pt-2"
                  >
                    <p className="font-hand text-3xl text-[#F7C8D0]">
                      why da chuth, watch with full concentration bbg 😂
                    </p>
                    <button
                      type="button"
                      onClick={() => setStep('audio')}
                      className="cursor-pointer rounded-full bg-white/15 px-6 py-2 text-xs text-[#DFCBD2] ring-1 ring-white/20 transition hover:bg-white/25"
                    >
                      Okay fine, continue →
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {/* Step 2: Headphones & Full Volume Check */}
          {step === 'audio' && (
            <motion.div
              key="step-audio"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="relative z-10 w-full max-w-md space-y-6 rounded-3xl bg-white/10 p-6 text-[#FFF5EE] shadow-2xl backdrop-blur-lg ring-1 ring-white/15 sm:p-8"
            >
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 text-[#F4DFB0]">
                <Headphones className="h-7 w-7" />
              </div>

              <h2 className="font-display text-2xl font-semibold sm:text-3xl">
                Wear your headphones — is your audio on full volume? 🎧
              </h2>

              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playSfx('chime');
                    setAudioReply('yes');
                    track(EC.INTRO_ANS, { q: 'audio', ans: 'yes' }, 'intro');
                  }}
                  className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] to-[#E6BC7B] px-7 py-3 text-sm font-medium text-white shadow-md transition hover:scale-105"
                >
                  Yes 🔊
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioManager.playSfx('pop');
                    setAudioReply('no');
                    track(EC.INTRO_ANS, { q: 'audio', ans: 'no' }, 'intro');
                  }}
                  className="cursor-pointer rounded-full bg-white/15 px-7 py-3 text-sm font-medium text-[#FFF5EE] ring-1 ring-white/25 transition hover:bg-white/25"
                >
                  No 🔇
                </button>
              </div>

              <AnimatePresence mode="wait">
                {audioReply === 'yes' && (
                  <motion.div
                    key="aud-yes"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-5 pt-2"
                  >
                    <p className="font-hand text-3xl text-[#F4DFB0]">
                      okay lets get sirious now 😏✨
                    </p>
                    <button
                      type="button"
                      onClick={handleTapBegin}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-8 py-3.5 text-sm font-medium text-white shadow-xl shadow-black/25 transition hover:scale-105 active:scale-95"
                    >
                      <Sparkles className="h-4 w-4" />
                      {siteConfig.intro.tapButton}
                    </button>
                  </motion.div>
                )}

                {audioReply === 'no' && (
                  <motion.div
                    key="aud-no"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-4 pt-2"
                  >
                    <p className="font-hand text-3xl text-[#F7C8D0]">
                      hey siri, please turn the volume up 🔊😌
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        audioManager.playSfx('chime');
                        setAudioReply('yes');
                      }}
                      className="cursor-pointer rounded-full bg-white/20 px-6 py-2.5 text-xs font-medium text-white ring-1 ring-white/30 transition hover:bg-white/30"
                    >
                      Okay, volume is up now! 🔊
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      ) : (
        <div className="relative z-10 max-w-2xl space-y-6">
          <h1 className="font-display min-h-[3.5rem] text-4xl font-semibold text-[#3B2A2A] sm:text-6xl">
            {typed1}
          </h1>

          {showAgeFlip && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="inline-flex items-center gap-3 rounded-full bg-white/75 px-5 py-2 shadow-sm ring-1 ring-[#F2DDD7]"
            >
              <span className="text-xs font-medium uppercase tracking-widest text-[#8C7373]">
                Chapter
              </span>
              <span className="font-display relative inline-flex h-8 w-10 items-center justify-center overflow-hidden text-2xl font-bold text-[#D97C8B]">
                <motion.span
                  key={ageFlipped ? '21' : '20'}
                  initial={{ y: 24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                >
                  {ageFlipped ? '21' : '20'}
                </motion.span>
              </span>
              <span className="text-xs text-[#C48252]">✨</span>
            </motion.div>
          )}

          <p className="font-hand min-h-[2.5rem] text-3xl text-[#6F5A5A] sm:text-4xl">
            {typed2}
          </p>

          {readyCta && (
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="pt-4"
            >
              <button
                type="button"
                onClick={() => onContinue('continue')}
                className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-9 py-4 text-base font-medium text-white shadow-lg shadow-[#E697A6]/30 transition hover:scale-105 active:scale-95"
              >
                {siteConfig.intro.cta} →
              </button>
            </motion.div>
          )}
        </div>
      )}
    </div>
  );
}

export default IntroScene;
