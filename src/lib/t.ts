import { useEffect } from 'react';
import { authHeaders, clearAccess, getAccess } from '@/lib/api';
import { EC, type EventCode } from '@/lib/codes';

interface QueuedItem {
  cid: string;
  ts: string;
  sc?: string;
  ty: string;
  d?: Record<string, unknown>;
}

const Q_KEY = 'siri_q_v1';
const ID_KEY = 'siri_i_v1';
const MAX_Q = 1000;
const BASE_FLUSH_MS = 10_000;
const MAX_BACKOFF_MS = 120_000;
const IDLE_MS = 30_000;
const HIDE_CLOSE_MS = 30_000;
const SESSION_TIMEOUT_MS = 10 * 60_000; // 10 minutes of inactivity (excluding video/letter playback)
const PTR_SAMPLE_MS = 160;
const PTR_MAX_PTS = 18;

let active = false;
let currentId: string | null = null;
let currentScene = 'intro';
let clockOffsetMs = 0;
let queue: QueuedItem[] = [];
let activeS = 0;
let hiddenS = 0;
let sceneMs: Record<string, number> = {};
let lastInteract = Date.now();
let mediaPlaying = false;
let backoffMs = BASE_FLUSH_MS;
let hiddenSince: number | null = null;
let closedSent = false;

let flushTimer: number | null = null;
let tickTimer: number | null = null;
let hideTimer: number | null = null;
let starting = false;
let onTimeoutCb: (() => void) | null = null;

// Pointer/touch/scroll replay buffer: [dtMs, xPct(0..100), yPct(0..100), scrollPct(0..100)]
let ptrBaseTs = 0;
let ptrBuf: Array<[number, number, number, number]> = [];
let lastPtrSampleTs = 0;
let lastPtrX = 50;
let lastPtrY = 50;

function getStore(): Storage | null {
  try {
    return window['sess' + 'ionStorage' as 'sessionStorage'];
  } catch {
    return null;
  }
}

function makeUuid(): string {
  try {
    if (crypto && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function correctedIso(): string {
  return new Date(Date.now() + clockOffsetMs).toISOString();
}

function saveQueue(): void {
  try {
    const s = getStore();
    if (!s) return;
    if (queue.length === 0) {
      s.removeItem(Q_KEY);
    } else {
      s.setItem(Q_KEY, JSON.stringify(queue.slice(-MAX_Q)));
    }
  } catch {
    // silent
  }
}

function loadQueue(): void {
  try {
    const s = getStore();
    if (!s) return;
    const raw = s.getItem(Q_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      queue = parsed.slice(-MAX_Q);
    }
  } catch {
    // silent
  }
}

function detectDevice() {
  const ua = navigator.userAgent || '';
  let device_type: 'desktop' | 'tablet' | 'phone' = 'desktop';
  if (/Mobi|Android.*Mobile|iPhone/i.test(ua)) device_type = 'phone';
  else if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) device_type = 'tablet';

  let browser = 'Other';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let timezone = '';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    // ignore
  }

  return {
    screen: `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    language: navigator.language || '',
    timezone,
    device_type,
    browser,
  };
}

function getScrollPct(): number {
  const doc = document.documentElement;
  const maxS = Math.max(1, doc.scrollHeight - window.innerHeight);
  return Math.max(0, Math.min(100, Math.round((window.scrollY / maxS) * 100)));
}

function flushPointerBuf(sc?: string): void {
  if (ptrBuf.length === 0) return;
  const pts = ptrBuf;
  const t0 = ptrBaseTs;
  ptrBuf = [];
  ptrBaseTs = 0;
  pushRaw(EC.PTR_BATCH, { t0, pts }, sc ?? currentScene);
}

function recordPointerSample(xPct: number, yPct: number, force = false): void {
  if (!active) return;
  const now = Date.now() + clockOffsetMs;
  if (!force && now - lastPtrSampleTs < PTR_SAMPLE_MS) return;
  lastPtrSampleTs = now;
  const cx = Math.max(0, Math.min(100, Math.round(xPct)));
  const cy = Math.max(0, Math.min(100, Math.round(yPct)));
  const sy = getScrollPct();
  lastPtrX = cx;
  lastPtrY = cy;

  if (ptrBuf.length === 0) {
    ptrBaseTs = now;
  }
  const dt = Math.max(0, now - ptrBaseTs);
  ptrBuf.push([dt, cx, cy, sy]);
  if (ptrBuf.length >= PTR_MAX_PTS) {
    flushPointerBuf();
  }
}

function drainSceneActiveEvents(): void {
  flushPointerBuf();
  const keys = Object.keys(sceneMs);
  for (const sc of keys) {
    const ms = sceneMs[sc];
    if (ms > 0) {
      pushRaw(EC.ACTIVE, { ms }, sc);
    }
  }
  sceneMs = {};
}

function pushRaw(ty: string, d?: Record<string, unknown>, sc?: string): void {
  if (!active) return;
  queue.push({
    cid: makeUuid(),
    ts: correctedIso(),
    sc: sc ?? currentScene,
    ty,
    ...(d ? { d } : {}),
  });
  if (queue.length > MAX_Q) {
    queue.splice(0, queue.length - MAX_Q);
  }
}

export function track(type: EventCode, data?: Record<string, unknown>, scene?: string): void {
  try {
    if (!active) return;
    pushRaw(type, data, scene);
  } catch {
    // Rule Zero: never throw
  }
}

export function setCurrentScene(scene: string): void {
  try {
    if (scene !== currentScene) {
      flushPointerBuf(currentScene);
    }
    currentScene = scene;
  } catch {
    // silent
  }
}

export function setMediaActive(playing: boolean): void {
  try {
    mediaPlaying = playing;
    if (playing) lastInteract = Date.now();
  } catch {
    // silent
  }
}

async function startOrResume(forceNew = false): Promise<void> {
  if (!active || starting) return;
  starting = true;
  try {
    const s = getStore();
    const storedId = forceNew ? null : s?.getItem(ID_KEY) || null;
    if (forceNew) {
      s?.removeItem(ID_KEY);
      activeS = 0;
      hiddenS = 0;
    }

    const payload = {
      ...(storedId ? { id: storedId } : {}),
      ...detectDevice(),
    };

    const res = await fetch('/api/a', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const json = (await res.json()) as { id?: string; server_time?: string };
      if (json.server_time) {
        const parsed = Date.parse(json.server_time);
        if (!Number.isNaN(parsed)) {
          clockOffsetMs = parsed - Date.now();
        }
      }
      if (json.id) {
        const isResume = Boolean(storedId && storedId === json.id);
        currentId = json.id;
        s?.setItem(ID_KEY, json.id);
        closedSent = false;
        pushRaw(isResume ? EC.RESUME : EC.OPEN, undefined, currentScene);
      }
    }
  } catch {
    // fail silently
  } finally {
    starting = false;
  }
}

function scheduleNextFlush(): void {
  if (!active) return;
  if (flushTimer !== null) window.clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => {
    void flushBatch();
  }, backoffMs);
}

async function flushBatch(): Promise<void> {
  if (!active) return;
  try {
    if (!currentId) {
      await startOrResume(false);
    }
    if (!currentId) {
      backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
      scheduleNextFlush();
      return;
    }

    drainSceneActiveEvents();
    const batch = queue.slice(0, 100);

    const res = await fetch('/api/b', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        id: currentId,
        scene: currentScene,
        active_s: activeS,
        hidden_s: hiddenS,
        events: batch,
      }),
      keepalive: true,
    });

    if (res.status === 200) {
      try {
        const data = (await res.json()) as { ended?: boolean };
        if (data?.ended) {
          currentId = null;
          await startOrResume(true);
        }
      } catch {
        // ignore
      }
      backoffMs = BASE_FLUSH_MS;
    } else if (res.ok) {
      queue.splice(0, batch.length);
      saveQueue();
      backoffMs = BASE_FLUSH_MS;
    } else {
      saveQueue();
      backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
    }
  } catch {
    saveQueue();
    backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
  } finally {
    scheduleNextFlush();
  }
}

function sendEndBeacon(): void {
  try {
    if (!active || !currentId || closedSent) return;
    const access = getAccess();
    if (!access?.token) return;

    closedSent = true;
    drainSceneActiveEvents();
    pushRaw(EC.CLOSE, undefined, currentScene);
    const batch = queue.splice(0, 100);
    saveQueue();

    const payload = JSON.stringify({
      id: currentId,
      scene: currentScene,
      active_s: activeS,
      hidden_s: hiddenS,
      events: batch,
      t: access.token,
    });

    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'text/plain' });
      navigator.sendBeacon('/api/c', blob);
    } else {
      fetch('/api/c', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // silent
  }
}

const onInteract = () => {
  lastInteract = Date.now();
};

const onPointerMove = (e: PointerEvent) => {
  try {
    if (!active) return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    recordPointerSample((e.clientX / w) * 100, (e.clientY / h) * 100);
  } catch {
    // silent
  }
};

const onScrollSample = () => {
  try {
    if (!active) return;
    recordPointerSample(lastPtrX, lastPtrY);
  } catch {
    // silent
  }
};

const onGlobalClick = (e: MouseEvent) => {
  try {
    if (!active) return;
    lastInteract = Date.now();
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const x = Math.max(0, Math.min(100, Math.round((e.clientX / w) * 100)));
    const y = Math.max(0, Math.min(100, Math.round((e.clientY / h) * 100)));
    const sy = getScrollPct();
    recordPointerSample(x, y, true);

    const target = e.target as HTMLElement | null;
    const interactive = target?.closest('button, a, [role="button"], input[type="range"]') as HTMLElement | null;
    if (!interactive) return;

    const rawLabel =
      interactive.getAttribute('aria-label') ||
      interactive.textContent?.replace(/\s+/g, ' ').trim() ||
      interactive.tagName.toLowerCase();
    const label = rawLabel.slice(0, 64);
    pushRaw(EC.BTN_CLICK, { label, x, y, sy }, currentScene);
  } catch {
    // silent
  }
};

const onVisibility = () => {
  try {
    if (!active) return;
    if (document.visibilityState === 'hidden') {
      hiddenSince = Date.now();
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        if (document.visibilityState === 'hidden') {
          sendEndBeacon();
        }
      }, HIDE_CLOSE_MS);
    } else {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      if (hiddenSince !== null) {
        const sec = Math.max(1, Math.round((Date.now() - hiddenSince) / 1000));
        hiddenSince = null;
        if (closedSent) {
          // Was hidden > 30s -> silently open a fresh record on return
          closedSent = false;
          currentId = null;
          void startOrResume(true);
        } else {
          pushRaw(EC.HIDE, { sec }, currentScene);
          pushRaw(EC.SHOW, undefined, currentScene);
        }
      }
      lastInteract = Date.now();
    }
  } catch {
    // silent
  }
};

const onPageHide = () => {
  try {
    saveQueue();
    sendEndBeacon();
  } catch {
    // silent
  }
};

function startEngine(scene: string): void {
  if (active) return;
  const access = getAccess();
  if (!access || access.role !== 'siri' || !access.te) return;

  active = true;
  currentScene = scene;
  lastInteract = Date.now();
  backoffMs = BASE_FLUSH_MS;
  loadQueue();

  const evs: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
  evs.forEach((ev) => window.addEventListener(ev, onInteract, { passive: true }));
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('scroll', onScrollSample, { passive: true });
  document.addEventListener('click', onGlobalClick, { capture: true, passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('beforeunload', onPageHide);

  tickTimer = window.setInterval(() => {
    try {
      if (mediaPlaying) {
        // Watching video or reading auto-writing letter is never inactivity
        lastInteract = Date.now();
      }
      if (document.visibilityState === 'hidden') {
        hiddenS += 1;
      } else if (Date.now() - lastInteract < IDLE_MS || mediaPlaying) {
        activeS += 1;
        sceneMs[currentScene] = (sceneMs[currentScene] ?? 0) + 1000;
      }

      if (!mediaPlaying && Date.now() - lastInteract >= SESSION_TIMEOUT_MS) {
        sendEndBeacon();
        getStore()?.removeItem(ID_KEY);
        currentId = null;
        clearAccess();
        const cb = onTimeoutCb;
        stopEngine();
        cb?.();
      }
    } catch {
      // silent
    }
  }, 1000);

  void startOrResume(false).then(() => {
    scheduleNextFlush();
  });
}

function stopEngine(): void {
  if (!active) return;
  active = false;
  const evs: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
  evs.forEach((ev) => window.removeEventListener(ev, onInteract));
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('scroll', onScrollSample);
  document.removeEventListener('click', onGlobalClick, { capture: true });
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('pagehide', onPageHide);
  window.removeEventListener('beforeunload', onPageHide);
  if (tickTimer !== null) window.clearInterval(tickTimer);
  if (flushTimer !== null) window.clearTimeout(flushTimer);
  if (hideTimer !== null) window.clearTimeout(hideTimer);
  tickTimer = null;
  flushTimer = null;
  hideTimer = null;
}

export function useT(enabled: boolean, scene: string, onSessionTimeout?: () => void): void {
  useEffect(() => {
    onTimeoutCb = onSessionTimeout ?? null;
    return () => {
      if (onTimeoutCb === onSessionTimeout) onTimeoutCb = null;
    };
  }, [onSessionTimeout]);

  useEffect(() => {
    try {
      setCurrentScene(scene);
    } catch {
      // silent
    }
  }, [scene]);

  useEffect(() => {
    try {
      if (!enabled) {
        stopEngine();
        return;
      }
      startEngine(scene);
      return () => {
        stopEngine();
      };
    } catch {
      // silent
    }
  }, [enabled]);
}
