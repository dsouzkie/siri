import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Film, Maximize, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { audioManager } from '@/lib/audio';
import { siteConfig } from '@/lib/content';
import { EC } from '@/lib/codes';
import { track } from '@/lib/t';
import { useVideoTracking } from '@/hooks/useVideoTracking';
import type { SceneProps } from '@/scenes/types';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VideoScene({ onContinue }: SceneProps) {
  const mode = siteConfig.video.mode === 'youtube' ? 'youtube' : 'direct';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [showIntro, setShowIntro] = useState(true);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // Default to Insta 9:16 portrait; auto-adjusts to exact video dimensions on metadata load (e.g. 9:16 or 4:5)
  const [aspectRatio, setAspectRatio] = useState<string>('9 / 16');

  useVideoTracking(videoRef, mode);

  useEffect(() => {
    return () => {
      audioManager.unduck('video');
    };
  }, []);

  const startPlayback = () => {
    setStarted(true);
    audioManager.duck('video');
    if (mode === 'direct' && videoRef.current) {
      void videoRef.current.play().catch(() => {});
    }
  };

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      audioManager.duck('video');
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const toggleFullscreen = () => {
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const target = frameRef.current || vid;
    if (!target) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (typeof target.requestFullscreen === 'function') {
      void target.requestFullscreen().catch(() => {
        vid?.webkitEnterFullscreen?.();
      });
    } else if (vid && typeof vid.webkitEnterFullscreen === 'function') {
      vid.webkitEnterFullscreen();
    }
  };

  return (
    <div className="relative flex min-h-dvh w-full flex-col items-center justify-center bg-[#120D18] px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-20 text-center text-[#FFF6F0] transition-colors duration-1000 sm:px-8 sm:py-16">
      <AnimatePresence mode="wait">
        {showIntro && (
          <motion.div
            key="video-intro"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto flex max-w-lg flex-col items-center space-y-6 rounded-3xl bg-white/5 px-7 py-10 shadow-2xl ring-1 ring-white/10 backdrop-blur-md sm:px-10 sm:py-12"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E7B971]/15 text-[#F4DFB0] ring-1 ring-[#E7B971]/30">
              <Film className="h-7 w-7" />
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-3xl font-semibold leading-snug text-[#FFF6F0] sm:text-4xl">
                Up next is a video that I made for you 💛
              </h1>
              <p className="font-hand text-3xl text-[#F7DFC4] sm:text-4xl">
                I hope you like it.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowIntro(false);
                setStarted(true);
                audioManager.duck('video');
                track(EC.VID_INTRO_START, undefined, 'video');
                if (mode === 'direct' && videoRef.current) {
                  void videoRef.current.play().catch(() => {});
                }
              }}
              className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-8 py-3.5 text-sm font-medium text-white shadow-xl shadow-black/30 transition hover:scale-105 active:scale-95"
            >
              <Play className="h-4 w-4 fill-current" />
              Watch the video
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Keep video mounted behind intro so mobile pre-buffers immediately */}
      <motion.div
        key="video-player"
        initial={false}
        animate={{ opacity: showIntro ? 0 : 1, scale: showIntro ? 0.97 : 1 }}
        transition={{ duration: 0.5 }}
        className={
          showIntro
            ? 'pointer-events-none fixed h-0 w-0 overflow-hidden opacity-0'
            : 'flex w-full max-w-4xl flex-col items-center space-y-5'
        }
      >
        <div
          ref={frameRef}
          style={{ aspectRatio }}
          className="relative mx-auto h-[min(74dvh,720px)] max-w-[min(92vw,430px)] overflow-hidden rounded-[2rem] bg-black shadow-2xl shadow-black/75 ring-1 ring-white/15"
        >
          {mode === 'youtube' && siteConfig.video.youtubeId ? (
            started ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${siteConfig.video.youtubeId}?autoplay=1&playsinline=1&rel=0`}
                title="Birthday video"
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            ) : (
              <button
                type="button"
                onClick={startPlayback}
                className="group relative flex h-full w-full cursor-pointer items-center justify-center"
              >
                <img
                  src={siteConfig.video.poster}
                  alt="Video poster"
                  className="h-full w-full object-cover opacity-85 transition group-hover:scale-105"
                />
                <span className="absolute flex h-20 w-20 items-center justify-center rounded-full bg-white/90 text-[#3B2A2A] shadow-2xl transition group-hover:scale-110">
                  <Play className="ml-1 h-8 w-8 fill-current" />
                </span>
              </button>
            )
          ) : (
            <>
              <video
                ref={videoRef}
                src={siteConfig.video.src}
                poster={siteConfig.video.poster}
                preload="auto"
                playsInline
                onPlay={() => {
                  setStarted(true);
                  setPlaying(true);
                  setEnded(false);
                  audioManager.duck('video');
                }}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(e) => {
                  const el = e.currentTarget;
                  setCurrentTime(el.currentTime);
                  if (Number.isFinite(el.duration) && el.duration > 0 && el.duration !== duration) {
                    setDuration(el.duration);
                  }
                }}
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  if (Number.isFinite(el.duration) && el.duration > 0) {
                    setDuration(el.duration);
                  }
                  if (el.videoWidth > 0 && el.videoHeight > 0) {
                    setAspectRatio(`${el.videoWidth} / ${el.videoHeight}`);
                  }
                }}
                onDurationChange={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) setDuration(d);
                }}
                onWaiting={() => setBuffering(true)}
                onPlaying={() => setBuffering(false)}
                onEnded={() => {
                  setPlaying(false);
                  setEnded(true);
                  audioManager.unduck('video');
                }}
                onError={() => setLoadFailed(true)}
                onClick={() => {
                  if (started) togglePlay();
                }}
                className="h-full w-full cursor-pointer object-contain"
              />

              {/* Big play overlay before start */}
              {!started && (
                <button
                  type="button"
                  onClick={startPlayback}
                  aria-label="Play video"
                  className="group absolute inset-0 flex cursor-pointer items-center justify-center bg-black/30"
                >
                  <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/90 text-[#3B2A2A] shadow-2xl transition group-hover:scale-110">
                    <Play className="ml-1 h-8 w-8 fill-current" />
                  </span>
                </button>
              )}

              {buffering && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30 text-xs text-white/80">
                  Buffering…
                </div>
              )}

              {loadFailed && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1B1324]/95 px-6 text-center">
                  <p className="font-display text-2xl text-[#F7DFC4]">
                    Video placeholder ready 🎬
                  </p>
                  <p className="mt-2 max-w-md text-xs text-[#C9B3B8]">
                    Add your R2 video URL or YouTube unlisted ID in <code>content/config.json</code>.
                  </p>
                </div>
              )}

              {/* Custom controls bar — 2-row layout so the scrubber spans full width on vertical video */}
              {started && !loadFailed && (
                <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3.5 pb-3 pt-6">
                  <input
                    type="range"
                    min={0}
                    max={duration > 0 ? duration : Math.max(1, currentTime)}
                    step={0.25}
                    value={duration > 0 ? Math.min(currentTime, duration) : 0}
                    disabled={duration <= 0}
                    onChange={(e) => {
                      const t = Number(e.target.value);
                      if (videoRef.current) videoRef.current.currentTime = t;
                      setCurrentTime(t);
                    }}
                    aria-label="Seek video"
                    className="h-1.5 w-full cursor-pointer accent-[#E7B971]"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={togglePlay}
                        aria-label={playing ? 'Pause' : 'Play'}
                        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15"
                      >
                        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </button>

                      <span className="whitespace-nowrap font-mono text-xs text-white/85">
                        {fmtTime(currentTime)}
                        {duration > 0 ? ` / ${fmtTime(duration)}` : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (!videoRef.current) return;
                          videoRef.current.muted = !videoRef.current.muted;
                          setMuted(videoRef.current.muted);
                        }}
                        aria-label={muted ? 'Unmute video' : 'Mute video'}
                        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15"
                      >
                        {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                      </button>

                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        aria-label="Fullscreen"
                        className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15"
                      >
                        <Maximize className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {(ended || started || loadFailed) && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4 pt-2"
          >
            {ended && (
              <p className="font-hand text-3xl text-[#F7DFC4]">{siteConfig.video.closingLine}</p>
            )}
            <button
              type="button"
              onClick={() => {
                audioManager.unduck('video');
                onContinue('continue');
              }}
              className="cursor-pointer rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B] px-9 py-3.5 text-sm font-medium text-white shadow-lg transition hover:scale-105"
            >
              Continue →
            </button>
          </motion.div>
        )}
          </motion.div>
    </div>
  );
}

export default VideoScene;
