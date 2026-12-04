import { useCallback, useEffect, useRef } from 'react';
import {
  getAccess,
  sendCloseBeacon,
  sendIdleFlush,
  sendPulse,
  submitGameScore,
  type GameRunMetric,
  type QueuedAction,
  type SectionMetric,
  type SyncSnapshot,
} from '@/lib/api';

const IDLE_THRESHOLD_MS = 60_000;
const HEARTBEAT_MS = 15_000;
const HIDDEN_END_MS = 30_000;

export interface ActivityController {
  logAction: (type: string, detail?: Record<string, unknown>, section?: string) => void;
  markSceneReplay: (sceneKey: string) => void;
  markVideoPlay: (atSecond?: number) => void;
  markVideoPause: (atSecond: number) => void;
  markVideoRewind: (fromSecond: number, toSecond: number) => void;
  setVideoPlaying: (playing: boolean) => void;
  startGameRun: () => void;
  endGameRun: (score: number, foundHeart?: boolean) => void;
}

export function useSessionSync(currentScene: string, enabled: boolean): ActivityController {
  const sceneRef = useRef(currentScene);
  const sectionsRef = useRef<Record<string, SectionMetric>>({});
  const videoPlaysRef = useRef(0);
  const videoSecondsRef = useRef(0);
  const videoPlayingRef = useRef(false);
  const gameSessionsRef = useRef<GameRunMetric[]>([]);
  const activeGameStartRef = useRef<number | null>(null);
  const eventQueueRef = useRef<QueuedAction[]>([]);

  const lastInteractionRef = useRef<number>(Date.now());
  const isIdleRef = useRef<boolean>(false);
  const dirtySinceIdleEmailRef = useRef<boolean>(false);
  const hiddenTimerRef = useRef<number | null>(null);
  const endedRef = useRef<boolean>(false);

  const enqueue = useCallback(
    (type: string, detail?: Record<string, unknown>, section?: string) => {
      eventQueueRef.current.push({
        type,
        section: section ?? sceneRef.current,
        detail,
        at: new Date().toISOString(),
      });
      if (eventQueueRef.current.length > 200) {
        eventQueueRef.current.shift();
      }
      dirtySinceIdleEmailRef.current = true;
    },
    []
  );

  const buildSnapshot = useCallback((drainEvents = true): SyncSnapshot => {
    const events = drainEvents ? eventQueueRef.current.splice(0, 100) : [];
    return {
      s: sceneRef.current,
      sections: { ...sectionsRef.current },
      videoPlays: videoPlaysRef.current,
      videoSeconds: Math.round(videoSecondsRef.current),
      gameSessions: [...gameSessionsRef.current],
      ...(events.length > 0 ? { events } : {}),
    };
  }, []);

  // Record entry into a scene
  useEffect(() => {
    if (!enabled) return;
    sceneRef.current = currentScene;
    const prev = sectionsRef.current[currentScene];
    if (prev) {
      sectionsRef.current[currentScene] = {
        ...prev,
        views: prev.views + 1,
        replays: prev.replays + 1,
      };
      enqueue('section_revisit', { visitCount: prev.views + 1 }, currentScene);
    } else {
      sectionsRef.current[currentScene] = {
        views: 1,
        replays: 0,
        seconds: 0,
      };
      enqueue('section_enter', undefined, currentScene);
    }
    lastInteractionRef.current = Date.now();
    isIdleRef.current = false;
    dirtySinceIdleEmailRef.current = true;
    sendPulse(buildSnapshot());
  }, [currentScene, enabled, buildSnapshot, enqueue]);

  const markSceneReplay = useCallback(
    (sceneKey: string) => {
      const prev = sectionsRef.current[sceneKey] ?? { views: 1, replays: 0, seconds: 0 };
      sectionsRef.current[sceneKey] = {
        ...prev,
        replays: prev.replays + 1,
      };
      enqueue('section_replay', { replays: prev.replays + 1 }, sceneKey);
      lastInteractionRef.current = Date.now();
      isIdleRef.current = false;
    },
    [enqueue]
  );

  const markVideoPlay = useCallback(
    (atSecond = 0) => {
      videoPlaysRef.current += 1;
      enqueue(
        'video_play',
        { playNumber: videoPlaysRef.current, atSec: Math.round(atSecond) },
        'video'
      );
      lastInteractionRef.current = Date.now();
      isIdleRef.current = false;
      sendPulse(buildSnapshot());
    },
    [buildSnapshot, enqueue]
  );

  const markVideoPause = useCallback(
    (atSecond: number) => {
      enqueue('video_pause', { atSec: Math.round(atSecond) }, 'video');
      lastInteractionRef.current = Date.now();
    },
    [enqueue]
  );

  const markVideoRewind = useCallback(
    (fromSecond: number, toSecond: number) => {
      enqueue(
        'video_rewind',
        { fromSec: Math.round(fromSecond), toSec: Math.round(toSecond) },
        'video'
      );
      lastInteractionRef.current = Date.now();
    },
    [enqueue]
  );

  const setVideoPlaying = useCallback((playing: boolean) => {
    videoPlayingRef.current = playing;
    if (playing) {
      lastInteractionRef.current = Date.now();
      isIdleRef.current = false;
    }
  }, []);

  const startGameRun = useCallback(() => {
    activeGameStartRef.current = Date.now();
    enqueue('game_started', undefined, 'minigame');
    lastInteractionRef.current = Date.now();
    isIdleRef.current = false;
  }, [enqueue]);

  const endGameRun = useCallback(
    (score: number, foundHeart = false) => {
      const started = activeGameStartRef.current;
      const now = Date.now();
      const durationSeconds = started ? Math.max(1, Math.round((now - started) / 1000)) : 0;
      activeGameStartRef.current = null;

      gameSessionsRef.current.push({
        started_at: new Date(started ?? now).toISOString(),
        duration_seconds: durationSeconds,
        score,
      });
      enqueue('game_ended', { score, durationSec: durationSeconds, foundHeart }, 'minigame');
      submitGameScore(score, durationSeconds);
      sendPulse(buildSnapshot());
    },
    [buildSnapshot, enqueue]
  );

  useEffect(() => {
    if (!enabled) return;
    const access = getAccess();
    if (!access || access.m !== 's') return;

    const markActive = () => {
      lastInteractionRef.current = Date.now();
      isIdleRef.current = false;
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'mousemove',
      'keydown',
      'scroll',
      'touchstart',
    ];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    // 1-second tick for active time accumulation + >1 min inactivity detection
    const secondTimer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;

      const now = Date.now();
      const elapsedIdle = now - lastInteractionRef.current;
      const isActivelyWatching = videoPlayingRef.current;

      if (elapsedIdle < IDLE_THRESHOLD_MS || isActivelyWatching) {
        const key = sceneRef.current;
        const cur = sectionsRef.current[key] ?? { views: 1, replays: 0, seconds: 0 };
        sectionsRef.current[key] = { ...cur, seconds: cur.seconds + 1 };
        if (isActivelyWatching) {
          videoSecondsRef.current += 1;
        }
        dirtySinceIdleEmailRef.current = true;
      } else if (!isIdleRef.current) {
        isIdleRef.current = true;
        if (dirtySinceIdleEmailRef.current) {
          dirtySinceIdleEmailRef.current = false;
          sendIdleFlush(buildSnapshot());
        }
      }
    }, 1000);

    // 15-second silent heartbeat
    const heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      sendPulse(buildSnapshot());
    }, HEARTBEAT_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (hiddenTimerRef.current !== null) window.clearTimeout(hiddenTimerRef.current);
        hiddenTimerRef.current = window.setTimeout(() => {
          if (!endedRef.current && document.visibilityState === 'hidden') {
            endedRef.current = true;
            sendCloseBeacon(buildSnapshot());
          }
        }, HIDDEN_END_MS);
      } else {
        if (hiddenTimerRef.current !== null) {
          window.clearTimeout(hiddenTimerRef.current);
          hiddenTimerRef.current = null;
        }
        endedRef.current = false;
        markActive();
      }
    };

    const handleUnload = () => {
      if (!endedRef.current) {
        endedRef.current = true;
        sendCloseBeacon(buildSnapshot());
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      window.clearInterval(secondTimer);
      window.clearInterval(heartbeatTimer);
      if (hiddenTimerRef.current !== null) window.clearTimeout(hiddenTimerRef.current);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [enabled, buildSnapshot]);

  return {
    logAction: enqueue,
    markSceneReplay,
    markVideoPlay,
    markVideoPause,
    markVideoRewind,
    setVideoPlaying,
    startGameRun,
    endGameRun,
  };
}
