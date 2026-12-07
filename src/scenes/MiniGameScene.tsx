import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { BalloonEngine, type BalloonItem } from '@/components/BalloonEngine';
import { submitGameResult } from '@/lib/api';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import type { SceneProps } from '@/scenes/types';

export function MiniGameScene({ onContinue }: SceneProps) {
  const duration = siteConfig.miniGame.durationSeconds ?? 60;
  const [timeLeft, setTimeLeft] = useState(duration);
  const [running, setRunning] = useState(true);
  const [score, setScore] = useState(0);
  const [goldenCount, setGoldenCount] = useState(0);
  const [heartCount, setHeartCount] = useState(0);
  const [secretMessage, setSecretMessage] = useState<string | null>(null);

  const scoreRef = useRef(0);
  const goldenRef = useRef(0);
  const heartRef = useRef(0);
  scoreRef.current = score;
  goldenRef.current = goldenCount;
  heartRef.current = heartCount;

  useEffect(() => {
    if (!running) return;
    track(EC.GAME_START, undefined, 'minigame');
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setRunning(false);
          track(
            EC.GAME_END,
            { score: scoreRef.current, golden: goldenRef.current, hearts: heartRef.current },
            'minigame'
          );
          submitGameResult(scoreRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const handlePop = (b: BalloonItem) => {
    if (!running) return;
    if (b.kind === 'golden') {
      setScore((s) => s + 3);
      setGoldenCount((g) => g + 1);
    } else if (b.kind === 'heart') {
      setScore((s) => s + 5);
      setHeartCount((h) => h + 1);
      setSecretMessage(siteConfig.miniGame.heartBalloonMessage);
      track(EC.GAME_HEART, undefined, 'minigame');
    } else {
      setScore((s) => s + 1);
    }
  };

  const handlePlayAgain = () => {
    setScore(0);
    setGoldenCount(0);
    setHeartCount(0);
    setSecretMessage(null);
    setTimeLeft(duration);
    setRunning(true);
  };

  return (
    <div className="pastel-sky relative flex min-h-dvh w-full flex-col items-center justify-between overflow-hidden px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[calc(max(1rem,env(safe-area-inset-top))+3.5rem)] text-center sm:px-6 sm:py-16">
      <BalloonEngine
        mode="game"
        active={running}
        includeGolden21={siteConfig.features?.gameGolden21Balloon !== false}
        onPop={handlePop}
      />

      {/* Top HUD */}
      <div className="pointer-events-none relative z-10 flex items-center gap-4">
        <div className="glass-card rounded-full px-5 py-2 text-sm font-semibold text-[#3B2A2A]">
          🎈 {score}
        </div>
        <div className="glass-card rounded-full px-5 py-2 font-mono text-sm font-semibold text-[#8A4B5A]">
          {timeLeft}s
        </div>
      </div>

      {/* Secret heart balloon toast */}
      <div className="pointer-events-none relative z-10 max-w-md px-4">
        <AnimatePresence>
          {secretMessage && running && (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              className="glass-card rounded-3xl px-6 py-4"
            >
              <p className="font-hand text-2xl text-[#8A4B5A]">{secretMessage}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* End score card */}
      {!running ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="glass-card relative z-20 max-w-md rounded-3xl p-8"
        >
          <h2 className="font-display text-3xl font-semibold text-[#3B2A2A]">
            You popped {score} balloons! 🎈
          </h2>
          {goldenCount > 0 && (
            <p className="mt-2 text-xs text-[#C48252]">
              Including {goldenCount} golden 21 bonus balloon{goldenCount === 1 ? '' : 's'} ✨
            </p>
          )}
          {secretMessage && (
            <p className="font-hand mt-3 text-2xl text-[#8A4B5A]">{secretMessage}</p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={handlePlayAgain}
              className="flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-6 py-3 text-sm font-medium text-white shadow-md transition hover:scale-105"
            >
              <RotateCcw className="h-4 w-4" />
              Play again
            </button>
            <button
              type="button"
              onClick={() => onContinue('continue')}
              className="flex cursor-pointer items-center gap-2 rounded-full bg-white/85 px-6 py-3 text-sm font-medium text-[#3B2A2A] ring-1 ring-[#EBC9C3] hover:bg-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          </div>
        </motion.div>
      ) : (
        <div className="relative z-10">
          <button
            type="button"
            onClick={() => onContinue('continue')}
            className="cursor-pointer rounded-full bg-white/80 px-5 py-2 text-xs font-medium text-[#6F5A5A] ring-1 ring-[#EBC9C3] hover:bg-white"
          >
            ← Back to story
          </button>
        </div>
      )}
    </div>
  );
}

export default MiniGameScene;
