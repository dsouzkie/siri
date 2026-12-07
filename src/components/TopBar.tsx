import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Gamepad2, Menu, Volume2, VolumeX, X } from 'lucide-react';
import { audioManager } from '@/lib/audio';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';

interface TopBarProps {
  currentScene: string;
  unlockedScenes: string[];
  canPlayMiniGame: boolean;
  isMiniGameOpen: boolean;
  onSelectScene: (scene: string) => void;
  onOpenMiniGame: () => void;
}

export function TopBar({
  currentScene,
  unlockedScenes,
  canPlayMiniGame,
  isMiniGameOpen,
  onSelectScene,
  onOpenMiniGame,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [muted, setMuted] = useState(() => audioManager.isMuted());

  useEffect(() => {
    return audioManager.subscribe(() => {
      setMuted(audioManager.isMuted());
    });
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [menuOpen]);

  const labels = siteConfig.sceneLabels as Record<string, string>;

  return (
    <>
      {/* Persistent top-right floating controls */}
      <div className="fixed right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] z-40 flex items-center gap-2 sm:right-6 sm:top-6">
        <button
          type="button"
          onClick={() => audioManager.toggleMute()}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="glass-card flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[#3B2A2A] transition hover:scale-105 active:scale-95 sm:h-10 sm:w-10"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => {
            setMenuOpen(true);
            track(EC.MENU);
          }}
          aria-label="Open menu"
          className="glass-card flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-[#3B2A2A] transition hover:scale-105 active:scale-95 sm:h-10"
        >
          <Menu className="h-4 w-4" />
          <span className="hidden sm:inline">Menu</span>
        </button>
      </div>

      {/* Scene Picker Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-40 bg-[#3B2A2A]/25 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="fixed bottom-0 right-0 top-0 z-50 flex w-80 max-w-[85vw] flex-col bg-[#FFF9F5]/95 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between border-b border-[#F2DDD7] pb-4">
                <h2 className="font-display text-xl font-semibold text-[#3B2A2A]">
                  Chapters 💛
                </h2>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close menu"
                  className="cursor-pointer rounded-full p-2 text-[#6F5A5A] hover:bg-[#F7C8D0]/30"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 flex-1 space-y-1.5 overflow-y-auto pr-1">
                {siteConfig.sceneOrder.map((sc, idx) => {
                  const unlocked = unlockedScenes.includes(sc);
                  const active = !isMiniGameOpen && currentScene === sc;
                  return (
                    <button
                      key={sc}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        setMenuOpen(false);
                        onSelectScene(sc);
                      }}
                      className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left text-sm transition ${
                        active
                          ? 'bg-gradient-to-r from-[#E697A6]/30 to-[#FBD6BD]/40 font-semibold text-[#3B2A2A]'
                          : unlocked
                            ? 'cursor-pointer text-[#3B2A2A] hover:bg-[#FFF1EA]'
                            : 'cursor-not-allowed text-[#B7A29E] opacity-55'
                      }`}
                    >
                      <span>
                        <span className="mr-2 text-xs text-[#A3857E]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        {labels[sc] ?? sc}
                      </span>
                      {active && <span className="text-xs text-[#D97C8B]">●</span>}
                    </button>
                  );
                })}
              </div>

              {canPlayMiniGame && (
                <div className="mt-4 border-t border-[#F2DDD7] pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenMiniGame();
                    }}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-4 py-3 text-sm font-medium text-white shadow-md transition hover:brightness-105"
                  >
                    <Gamepad2 className="h-4 w-4" />
                    Play Balloon Game 🎈
                  </button>
                </div>
              )}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
