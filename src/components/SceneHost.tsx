import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { siteConfig } from '@/lib/content';
import { getSavedScene, setSavedScene } from '@/lib/api';
import { audioManager } from '@/lib/audio';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import { LoadingScreen } from '@/components/LoadingScreen';
import { SceneErrorBoundary } from '@/components/SceneErrorBoundary';
import { TopBar } from '@/components/TopBar';
import { SCENE_REGISTRY } from '@/scenes/registry';
import type { ExitVia } from '@/scenes/types';

const UNLOCKED_KEY = 'siri_u_v1';

function loadUnlocked(initialScene: string): string[] {
  try {
    const store = window[('sess' + 'ionStorage') as 'sessionStorage'];
    const raw = store.getItem(UNLOCKED_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return Array.from(new Set([...parsed, initialScene]));
      }
    }
  } catch {
    // ignore
  }
  const idx = siteConfig.sceneOrder.indexOf(initialScene);
  if (idx > 0) {
    return siteConfig.sceneOrder.slice(0, idx + 1);
  }
  return [siteConfig.sceneOrder[0] || 'intro'];
}

function saveUnlocked(list: string[]): void {
  try {
    const store = window[('sess' + 'ionStorage') as 'sessionStorage'];
    store.setItem(UNLOCKED_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

interface SceneHostProps {
  onSceneChange: (scene: string) => void;
}

export function SceneHost({ onSceneChange }: SceneHostProps) {
  const reduced = useReducedMotion();
  const order = siteConfig.sceneOrder;

  const [loading, setLoading] = useState(true);
  const [currentScene, setCurrentScene] = useState<string>(() => {
    const saved = getSavedScene();
    return saved && order.includes(saved) ? saved : order[0] || 'intro';
  });
  const [unlocked, setUnlocked] = useState<string[]>(() => loadUnlocked(currentScene));
  const [miniGameOpen, setMiniGameOpen] = useState(false);

  const prevSceneRef = useRef<string | null>(null);

  // Preload fonts and show brief warm gift-wrapping screen
  useEffect(() => {
    let done = false;
    const minWait = new Promise((r) => setTimeout(r, reduced ? 200 : 850));
    const fontsReady = document.fonts ? document.fonts.ready.catch(() => {}) : Promise.resolve();

    void Promise.all([minWait, fontsReady]).then(() => {
      if (!done) setLoading(false);
    });
    return () => {
      done = true;
    };
  }, [reduced]);

  // Keep parent, audio track & tracker synced with active scene
  useEffect(() => {
    const activeKey = miniGameOpen ? 'minigame' : currentScene;
    onSceneChange(activeKey);
    audioManager.setTrackForScene(activeKey);
    if (!miniGameOpen) {
      setSavedScene(currentScene);
    }
    if (prevSceneRef.current !== activeKey) {
      track(EC.ENTER, { from: prevSceneRef.current ?? 'gate' }, activeKey);
      prevSceneRef.current = activeKey;
    }
  }, [currentScene, miniGameOpen, onSceneChange]);

  const unlockScene = useCallback((sceneKey: string) => {
    setUnlocked((prev) => {
      if (prev.includes(sceneKey)) return prev;
      const next = [...prev, sceneKey];
      saveUnlocked(next);
      return next;
    });
  }, []);

  const navigateTo = useCallback(
    (target: string, via: ExitVia) => {
      const fromKey = miniGameOpen ? 'minigame' : currentScene;
      track(EC.EXIT, { to: target, via }, fromKey);
      if (target === 'minigame') {
        setMiniGameOpen(true);
        return;
      }
      setMiniGameOpen(false);
      if (target === currentScene) {
        track(EC.REPLAY, undefined, target);
      }
      unlockScene(target);
      setCurrentScene(target);
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    },
    [currentScene, miniGameOpen, reduced, unlockScene]
  );

  const handleContinue = useCallback(
    (via: 'continue' | 'skip' = 'continue') => {
      if (miniGameOpen) {
        navigateTo(currentScene, 'continue');
        return;
      }
      const idx = order.indexOf(currentScene);
      const next = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : order[0];
      navigateTo(next, via);
    },
    [currentScene, miniGameOpen, navigateTo, order]
  );

  // Mini-game unlocks after Scene 2 (balloons) is reached/passed
  const balloonsIdx = order.indexOf('balloons');
  const canPlayMiniGame =
    balloonsIdx >= 0 &&
    unlocked.some((sc) => order.indexOf(sc) > balloonsIdx || sc === 'finale');

  const activeKey = miniGameOpen ? 'minigame' : currentScene;
  const SceneComponent = SCENE_REGISTRY[activeKey] ?? SCENE_REGISTRY.intro;

  return (
    <>
      <AnimatePresence>{loading && <LoadingScreen />}</AnimatePresence>

      <TopBar
        currentScene={currentScene}
        unlockedScenes={unlocked}
        canPlayMiniGame={canPlayMiniGame}
        isMiniGameOpen={miniGameOpen}
        onSelectScene={(sc) => navigateTo(sc, 'menu')}
        onOpenMiniGame={() => navigateTo('minigame', 'menu')}
      />

      <main className="relative min-h-dvh w-full overflow-x-clip">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeKey}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -12 }}
            transition={{ duration: reduced ? 0.15 : 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="min-h-dvh w-full"
          >
            <SceneErrorBoundary sceneKey={activeKey} onContinue={() => handleContinue('continue')}>
              <Suspense
                fallback={
                  <div className="pastel-sky flex min-h-dvh items-center justify-center text-sm text-[#6F5A5A]">
                    Loading…
                  </div>
                }
              >
                <SceneComponent
                  sceneKey={activeKey}
                  onContinue={handleContinue}
                  onJumpTo={(sc, via = 'jump') => navigateTo(sc, via)}
                  onOpenMiniGame={() => navigateTo('minigame', 'jump')}
                />
              </Suspense>
            </SceneErrorBoundary>
          </motion.div>
        </AnimatePresence>
      </main>
    </>
  );
}
