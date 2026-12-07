import { useEffect, useMemo, useRef, useState } from 'react';
import { MousePointer2, Pause, Play, RotateCcw } from 'lucide-react';
import { EC } from '@/lib/codes';
import { siteConfig } from '@/lib/content';

export interface ReplayEventRow {
  id: number;
  ts: string;
  scene: string | null;
  type: string;
  data: Record<string, unknown>;
}

interface SceneSnapshot {
  balloonsPopped: number;
  cakeStage: 'lit' | 'blown' | 'cut';
  activePhoto: string | null;
  jokeId: string | null;
  ferreroOpen: boolean;
  ferreroEaten: number;
  videoPlaying: boolean;
  videoPos: number;
  videoDur: number;
  videoFs: boolean;
  wishesCount: number;
  activeStar: string | null;
  calledMe: boolean;
}

interface ReplayFrame {
  tMs: number;
  scene: string;
  x: number;
  y: number;
  sy: number;
  clickLabel?: string;
  eventText?: string;
  isClick?: boolean;
  state: SceneSnapshot;
}

const LABELS = siteConfig.sceneLabels as Record<string, string>;

const SCENE_THEMES: Record<string, { bg: string; fg: string; accent: string }> = {
  intro: { bg: 'from-[#2B1F36] to-[#56354B]', fg: 'text-[#FFF5EE]', accent: '#F4DFB0' },
  balloons: { bg: 'from-[#FFF4EE] to-[#F9E8F2]', fg: 'text-[#3B2A2A]', accent: '#E697A6' },
  cake: { bg: 'from-[#2C1F33] to-[#452E43]', fg: 'text-[#FFF6F0]', accent: '#E7B971' },
  timeline: { bg: 'from-[#FFF9F5] to-[#F7E8E2]', fg: 'text-[#3B2A2A]', accent: '#D97C8B' },
  jokes: { bg: 'from-[#FFF6F0] to-[#F7E5EE]', fg: 'text-[#3B2A2A]', accent: '#E697A6' },
  letter: { bg: 'from-[#EDE0D4] to-[#F4E9DF]', fg: 'text-[#3B2A2A]', accent: '#C48252' },
  video: { bg: 'from-[#120D18] to-[#1F162B]', fg: 'text-[#FFF6F0]', accent: '#E7B971' },
  wishes: { bg: 'from-[#201930] to-[#342648]', fg: 'text-[#FFF6F0]', accent: '#F4DFB0' },
  starmap: { bg: 'from-[#090B1A] to-[#1B2242]', fg: 'text-[#FFF6F0]', accent: '#F4DFB0' },
  finale: { bg: 'from-[#0D0C1D] to-[#231B3E]', fg: 'text-[#FFF6F0]', accent: '#E7B971' },
  minigame: { bg: 'from-[#FFF4EE] to-[#F9E8F2]', fg: 'text-[#3B2A2A]', accent: '#E697A6' },
};

function fmtMs(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const INITIAL_STATE: SceneSnapshot = {
  balloonsPopped: 0,
  cakeStage: 'lit',
  activePhoto: null,
  jokeId: null,
  ferreroOpen: false,
  ferreroEaten: 0,
  videoPlaying: false,
  videoPos: 0,
  videoDur: 0,
  videoFs: false,
  wishesCount: 0,
  activeStar: null,
  calledMe: false,
};

function SceneStageVisual({
  scene,
  sy,
  state,
}: {
  scene: string;
  sy: number;
  state: SceneSnapshot;
}) {
  switch (scene) {
    case 'intro':
      return (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <div className="rounded-2xl bg-white/10 px-5 py-4 ring-1 ring-white/15 backdrop-blur-sm">
            <div className="font-display text-lg font-semibold">Happy Birthday, Siri 💛</div>
            <div className="mt-1 inline-block rounded-full bg-white/15 px-3 py-0.5 text-[10px] text-[#F4DFB0]">
              Chapter 21 ✨
            </div>
            <div className="mt-3 flex justify-center gap-2">
              <span className="rounded-full bg-[#E697A6]/80 px-3 py-1 text-[10px] text-white">
                Yes 💛
              </span>
              <span className="rounded-full bg-white/15 px-3 py-1 text-[10px]">Tap to begin</span>
            </div>
          </div>
        </div>
      );

    case 'balloons':
    case 'minigame':
      return (
        <div className="relative flex h-full flex-col items-center justify-between px-4 py-4">
          <div className="text-center">
            <div className="font-display text-sm font-semibold">
              {scene === 'minigame' ? 'Balloon Mini-Game 🎈' : 'Pop a few balloons 🎈'}
            </div>
            <div className="mt-1 inline-block rounded-full bg-white/80 px-2.5 py-0.5 text-[10px] text-[#8A5A44]">
              Popped {state.balloonsPopped}/21
            </div>
          </div>
          <div className="flex gap-3 text-xl opacity-85">
            <span>🎈</span>
            <span className="-mt-3">🎈</span>
            <span>🎈</span>
            <span className="-mt-2">🎈</span>
          </div>
          <div className="rounded-full bg-gradient-to-r from-[#E697A6] to-[#E6BC7B] px-4 py-1 text-[10px] text-white">
            Continue →
          </div>
        </div>
      );

    case 'cake':
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
          <div className="text-4xl">
            {state.cakeStage === 'lit' ? '🎂🕯️' : state.cakeStage === 'blown' ? '🎂💨' : '🍰🎉'}
          </div>
          <div className="font-display text-sm font-semibold">
            {state.cakeStage === 'lit'
              ? 'Candles Lit'
              : state.cakeStage === 'blown'
                ? 'Candles Blown Out!'
                : 'Cake Cut!'}
          </div>
          <div className="rounded-full bg-white/15 px-3 py-1 text-[10px] text-[#F4DFB0]">
            {state.cakeStage === 'lit'
              ? 'Hold to blow / Mic'
              : state.cakeStage === 'blown'
                ? 'Cut the Cake 🍰'
                : 'Continue →'}
          </div>
        </div>
      );

    case 'timeline':
      return (
        <div className="flex h-full flex-col items-center justify-center px-5 text-center">
          <div className="font-display text-xs font-semibold opacity-80">Our Story · Timeline</div>
          <div
            className="mt-2 w-full max-w-[190px] space-y-1.5 transition-transform duration-150"
            style={{ transform: `translateY(${(50 - sy) * 0.25}px)` }}
          >
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="flex items-center gap-2 rounded-xl bg-white/85 p-2 text-left shadow-xs ring-1 ring-[#F2DDD7]"
              >
                <div className="h-7 w-9 shrink-0 rounded-md bg-[#F7C8D0]/50" />
                <div className="min-w-0 flex-1">
                  <div className="h-1.5 w-3/4 rounded bg-[#3B2A2A]/25" />
                  <div className="mt-1 h-1.5 w-1/2 rounded bg-[#3B2A2A]/15" />
                </div>
              </div>
            ))}
          </div>
          {state.activePhoto && (
            <div className="mt-2 rounded-full bg-[#3B2A2A] px-3 py-0.5 text-[10px] text-white">
              Viewing photo: {state.activePhoto}
            </div>
          )}
        </div>
      );

    case 'jokes':
      return (
        <div className="flex h-full flex-col items-center justify-center px-5 text-center">
          <div className="w-full max-w-[210px] rounded-2xl bg-white/85 p-4 shadow-sm ring-1 ring-[#F2DDD7]">
            <div className="font-display text-xs font-semibold text-[#3B2A2A]">
              Our Inside Jokes
            </div>
            <div className="mt-2 rounded-xl bg-[#FFF9F5] px-3 py-4 text-[11px] text-[#6F5A5A] ring-1 ring-[#F2DDD7]">
              {state.jokeId ? `Viewing ${state.jokeId}` : 'Slideshow Card'}
            </div>
            <div className="mt-2 flex justify-between text-[9px] text-[#8A5A44]">
              <span>← Prev</span>
              <span>Next →</span>
            </div>
          </div>
        </div>
      );

    case 'letter':
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center">
          <div className="w-full max-w-[210px] rounded-2xl bg-[#FFFBF4] p-3.5 text-left shadow-sm ring-1 ring-[#E8D7C3]">
            <div className="font-hand text-sm font-bold text-[#8A4B5A]">Hello Siru! ❤️🥺</div>
            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 w-full rounded bg-[#3B2A2A]/20" />
              <div className="h-1.5 w-5/6 rounded bg-[#3B2A2A]/20" />
              <div className="h-1.5 w-2/3 rounded bg-[#3B2A2A]/20" />
            </div>
          </div>
          {state.ferreroOpen && (
            <div className="rounded-full bg-[#FFF3D6] px-3 py-0.5 text-[10px] font-medium text-[#9C6B21]">
              🍫 Ferrero Box opened · {state.ferreroEaten}/16 eaten
            </div>
          )}
        </div>
      );

    case 'video': {
      const pct = state.videoDur > 0 ? Math.min(100, (state.videoPos / state.videoDur) * 100) : 0;
      return (
        <div className="flex h-full flex-col items-center justify-center px-4">
          <div className="relative flex aspect-[9/14] h-[78%] flex-col justify-between overflow-hidden rounded-2xl bg-black/85 p-3 ring-1 ring-white/20">
            <div className="flex items-center justify-between text-[9px] text-white/70">
              <span>{state.videoPlaying ? '▶ Playing' : '⏸ Paused'}</span>
              {state.videoFs && <span className="rounded bg-white/15 px-1.5">Fullscreen</span>}
            </div>
            <div className="text-center text-2xl">{state.videoPlaying ? '🎬' : '⏸️'}</div>
            <div className="space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-[#E7B971] transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex justify-between font-mono text-[9px] text-white/80">
                <span>{fmtSec(state.videoPos)}</span>
                <span>{state.videoDur > 0 ? fmtSec(state.videoDur) : '--:--'}</span>
              </div>
            </div>
          </div>
        </div>
      );
    }

    case 'wishes':
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
          <div className="text-3xl">🫙✨</div>
          <div className="font-display text-sm font-semibold">The Wish Jar</div>
          <div className="rounded-full bg-white/15 px-3 py-0.5 text-[10px] text-[#F4DFB0]">
            {state.wishesCount} wish{state.wishesCount === 1 ? '' : 'es'} glowing
          </div>
        </div>
      );

    case 'starmap':
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
          <div className="flex h-24 w-24 items-center justify-center rounded-full border border-white/20 bg-white/5 text-xl">
            ✨🌌
          </div>
          <div className="font-display text-xs font-semibold">28 May 2026 · Bengaluru Sky</div>
          {state.activeStar && (
            <div className="rounded-full bg-[#F4DFB0] px-2.5 py-0.5 text-[10px] font-semibold text-[#090B1A]">
              ✦ {state.activeStar}
            </div>
          )}
        </div>
      );

    case 'finale':
      return (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
          <div className="font-display text-base font-semibold">Happy 21st, Siri 💛</div>
          <div className="flex flex-wrap justify-center gap-1.5 text-[9px]">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5">Replay</span>
            <span className="rounded-full bg-[#E697A6]/80 px-2.5 py-0.5">Balloon Game</span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5">Letter</span>
          </div>
          <div
            className={`rounded-full px-3 py-1 text-[10px] ${
              state.calledMe
                ? 'bg-[#E7B971] font-semibold text-[#0D0C1D]'
                : 'bg-[#F4DFB0]/15 text-[#F7DFC4] ring-1 ring-[#E7B971]/40'
            }`}
          >
            📞 {state.calledMe ? 'Tapped Call Me!' : 'Call me (if you want to)'}
          </div>
        </div>
      );

    default:
      return null;
  }
}

export function VisitReplayPlayer({
  startedAt,
  deviceType,
  events,
  decodeEvent,
}: {
  startedAt: string;
  deviceType: string | null;
  events: ReplayEventRow[];
  decodeEvent: (ev: ReplayEventRow) => string;
}) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4 | 8>(2);
  const [playheadMs, setPlayheadMs] = useState(0);

  const rafRef = useRef(0);
  const lastTickRef = useRef(0);

  const { frames, totalMs, clicksCount, pointerCount } = useMemo(() => {
    const tStart = Date.parse(startedAt) || (events[0] ? Date.parse(events[0].ts) : Date.now());
    const list: ReplayFrame[] = [];
    let curScene = 'intro';
    let lastX = 50;
    let lastY = 50;
    let lastSy = 0;
    let clicks = 0;
    let ptrs = 0;
    let snap: SceneSnapshot = { ...INITIAL_STATE };

    const sorted = [...events].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));

    for (const ev of sorted) {
      if (ev.scene) curScene = ev.scene;
      const evMs = Math.max(0, Date.parse(ev.ts) - tStart);
      const d = ev.data ?? {};

      // Update live UI state snapshot from each semantic event
      if (ev.type === EC.BALLOON_POP) {
        snap = { ...snap, balloonsPopped: Number(d.n ?? snap.balloonsPopped + 1) };
      } else if (ev.type === EC.BLOW_OUT) {
        snap = { ...snap, cakeStage: 'blown' };
      } else if (ev.type === EC.CAKE_CUT) {
        snap = { ...snap, cakeStage: 'cut' };
      } else if (ev.type === EC.PHOTO_OPEN) {
        snap = { ...snap, activePhoto: String(d.title ?? `#${String(d.idx ?? '')}`) };
      } else if (ev.type === EC.PHOTO_CLOSE) {
        snap = { ...snap, activePhoto: null };
      } else if (ev.type === EC.JOKE_REVEAL) {
        snap = { ...snap, jokeId: String(d.id ?? '') };
      } else if (ev.type === EC.FERRERO_OPEN) {
        snap = { ...snap, ferreroOpen: true };
      } else if (ev.type === EC.FERRERO_EAT) {
        snap = { ...snap, ferreroOpen: true, ferreroEaten: snap.ferreroEaten + 1 };
      } else if (ev.type === EC.VID_PLAY) {
        snap = {
          ...snap,
          videoPlaying: true,
          videoPos: Number(d.pos ?? snap.videoPos),
          videoDur: Number(d.dur ?? snap.videoDur) || snap.videoDur,
        };
      } else if (ev.type === EC.VID_PAUSE) {
        snap = { ...snap, videoPlaying: false, videoPos: Number(d.pos ?? snap.videoPos) };
      } else if (ev.type === EC.VID_SEEK) {
        snap = { ...snap, videoPos: Number(d.to ?? snap.videoPos) };
      } else if (ev.type === EC.VID_END) {
        const dur = Number(d.dur ?? snap.videoDur) || snap.videoDur;
        snap = { ...snap, videoPlaying: false, videoPos: dur, videoDur: dur };
      } else if (ev.type === EC.VID_FS) {
        snap = { ...snap, videoFs: Boolean(d.on) };
      } else if (ev.type === EC.WISH_SENT) {
        snap = { ...snap, wishesCount: Number(d.count ?? snap.wishesCount + 1) };
      } else if (ev.type === EC.STAR_HOVER) {
        snap = { ...snap, activeStar: String(d.name ?? '') };
      } else if (ev.type === EC.FINALE_CALL) {
        snap = { ...snap, calledMe: true };
      }

      if (ev.type === EC.PTR_BATCH && Array.isArray(d.pts)) {
        const base = typeof d.t0 === 'number' ? d.t0 - tStart : evMs;
        for (const pt of d.pts as unknown[]) {
          if (Array.isArray(pt) && pt.length >= 3) {
            const dt = Number(pt[0]) || 0;
            const x = Number(pt[1]) || 50;
            const y = Number(pt[2]) || 50;
            const sy = Number(pt[3] ?? lastSy) || 0;
            lastX = x;
            lastY = y;
            lastSy = sy;
            ptrs++;
            list.push({
              tMs: Math.max(0, base + dt),
              scene: curScene,
              x,
              y,
              sy,
              state: snap,
            });
          }
        }
        continue;
      }

      if (ev.type === EC.BTN_CLICK) {
        const x = typeof d.x === 'number' ? d.x : lastX;
        const y = typeof d.y === 'number' ? d.y : lastY;
        const sy = typeof d.sy === 'number' ? d.sy : lastSy;
        const label = String(d.label ?? 'Button');
        lastX = x;
        lastY = y;
        lastSy = sy;
        clicks++;
        list.push({
          tMs: evMs,
          scene: curScene,
          x,
          y,
          sy,
          isClick: true,
          clickLabel: label,
          eventText: `Clicked "${label}"`,
          state: snap,
        });
        continue;
      }

      if (ev.type === EC.ACTIVE || ev.type === EC.VID_COV) continue;

      list.push({
        tMs: evMs,
        scene: curScene,
        x: lastX,
        y: lastY,
        sy: lastSy,
        eventText: decodeEvent(ev),
        state: snap,
      });
    }

    list.sort((a, b) => a.tMs - b.tMs);
    const maxT = list.length > 0 ? Math.max(1000, list[list.length - 1].tMs) : 1000;
    return { frames: list, totalMs: maxT, clicksCount: clicks, pointerCount: ptrs };
  }, [decodeEvent, events, startedAt]);

  useEffect(() => {
    setPlaying(false);
    setPlayheadMs(0);
  }, [startedAt, events]);

  useEffect(() => {
    if (!playing) return;
    lastTickRef.current = performance.now();

    const step = (now: number) => {
      const dt = (now - lastTickRef.current) * speed;
      lastTickRef.current = now;
      setPlayheadMs((prev) => {
        const next = prev + dt;
        if (next >= totalMs) {
          setPlaying(false);
          return totalMs;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, speed, totalMs]);

  const currentState = useMemo(() => {
    if (frames.length === 0) {
      return {
        scene: 'intro',
        x: 50,
        y: 50,
        sy: 0,
        state: INITIAL_STATE,
        trail: [] as Array<{ x: number; y: number }>,
        recentClick: null as ReplayFrame | null,
        recentEvents: [] as ReplayFrame[],
      };
    }

    let idx = 0;
    for (let i = 0; i < frames.length; i++) {
      if (frames[i].tMs <= playheadMs) idx = i;
      else break;
    }

    const cur = frames[idx];
    const next = frames[idx + 1];
    let x = cur.x;
    let y = cur.y;
    let sy = cur.sy;

    if (next && next.scene === cur.scene && next.tMs > cur.tMs && next.tMs - cur.tMs < 2500) {
      const frac = Math.max(0, Math.min(1, (playheadMs - cur.tMs) / (next.tMs - cur.tMs)));
      x = cur.x + (next.x - cur.x) * frac;
      y = cur.y + (next.y - cur.y) * frac;
      sy = cur.sy + (next.sy - cur.sy) * frac;
    }

    // Advance videoPos smoothly while videoPlaying is true
    let liveState = cur.state;
    if (cur.scene === 'video' && cur.state.videoPlaying) {
      const elapsedSec = Math.max(0, (playheadMs - cur.tMs) / 1000);
      const nextPos =
        cur.state.videoDur > 0
          ? Math.min(cur.state.videoDur, cur.state.videoPos + elapsedSec)
          : cur.state.videoPos + elapsedSec;
      liveState = { ...cur.state, videoPos: nextPos };
    }

    const trail: Array<{ x: number; y: number }> = [];
    for (let i = Math.max(0, idx - 16); i <= idx; i++) {
      if (frames[i].scene === cur.scene) {
        trail.push({ x: frames[i].x, y: frames[i].y });
      }
    }
    trail.push({ x, y });

    let recentClick: ReplayFrame | null = null;
    for (let i = idx; i >= 0; i--) {
      if (playheadMs - frames[i].tMs > 1800) break;
      if (frames[i].isClick) {
        recentClick = frames[i];
        break;
      }
    }

    const recentEvents: ReplayFrame[] = [];
    for (let i = idx; i >= 0 && recentEvents.length < 6; i--) {
      if (frames[i].eventText) {
        recentEvents.push(frames[i]);
      }
    }

    return { scene: cur.scene, x, y, sy, state: liveState, trail, recentClick, recentEvents };
  }, [frames, playheadMs]);

  const theme = SCENE_THEMES[currentState.scene] ?? SCENE_THEMES.intro;
  const isPhone = deviceType === 'phone';

  return (
    <div className="rounded-2xl bg-[#FFF9F5] p-4 ring-1 ring-[#F2DDD7] sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-lg font-semibold text-[#3B2A2A]">
            🎬 Visit Replay Simulation
          </h4>
          <p className="text-xs text-[#6F5A5A]">
            {clicksCount} button clicks · {pointerCount} pointer samples ·{' '}
            {isPhone ? 'Phone viewport' : 'Desktop viewport'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {([1, 2, 4, 8] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                speed === s
                  ? 'bg-[#3B2A2A] text-white'
                  : 'bg-white text-[#6F5A5A] ring-1 ring-[#EBC9C3] hover:bg-[#FFF1EA]'
              }`}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>

      {frames.length === 0 ? (
        <p className="py-6 text-center text-xs text-[#8C7373]">
          No replay events recorded for this visit yet.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="flex flex-col items-center">
            <div
              className={`relative w-full overflow-hidden rounded-2xl bg-gradient-to-br ${theme.bg} ${theme.fg} shadow-inner ring-1 ring-black/10 ${
                isPhone ? 'aspect-[9/14] max-w-[270px]' : 'aspect-[16/10]'
              }`}
            >
              {/* Simulated scene header */}
              <div className="pointer-events-none relative z-10 flex items-center justify-between border-b border-current/10 px-3 py-2 text-[11px] opacity-90">
                <span className="font-semibold">
                  {LABELS[currentState.scene] ?? currentState.scene}
                </span>
                <span className="font-mono opacity-75">Scroll {Math.round(currentState.sy)}%</span>
              </div>

              {/* Live Scene Visual Stage (video player, cake, balloons, letter, stars, etc.) */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 top-8">
                <SceneStageVisual
                  scene={currentState.scene}
                  sy={currentState.sy}
                  state={currentState.state}
                />
              </div>

              {/* Right-edge scroll bar indicator */}
              <div className="pointer-events-none absolute bottom-2 right-1.5 top-9 w-1 rounded-full bg-current/10">
                <div
                  className="w-full rounded-full bg-current/45 transition-all duration-150"
                  style={{
                    height: '22%',
                    transform: `translateY(${currentState.sy * 3.5}%)`,
                  }}
                />
              </div>

              {/* SVG Cursor Trail */}
              <svg
                className="pointer-events-none absolute inset-0 z-20 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                {currentState.trail.length > 1 && (
                  <polyline
                    fill="none"
                    stroke={theme.accent}
                    strokeWidth="0.7"
                    strokeOpacity="0.65"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={currentState.trail.map((p) => `${p.x},${p.y}`).join(' ')}
                  />
                )}
              </svg>

              {/* Click Ripple + Button Label */}
              {currentState.recentClick && (
                <div
                  className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${currentState.recentClick.x}%`,
                    top: `${currentState.recentClick.y}%`,
                  }}
                >
                  <span className="block h-8 w-8 animate-ping rounded-full bg-[#E697A6]/60" />
                  <div className="absolute left-1/2 top-5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#3B2A2A] px-2.5 py-0.5 text-[10px] font-medium text-white shadow-lg">
                    Clicked: {currentState.recentClick.clickLabel}
                  </div>
                </div>
              )}

              {/* Live Animated Cursor / Finger */}
              <div
                className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 transition-all duration-75"
                style={{ left: `${currentState.x}%`, top: `${currentState.y}%` }}
              >
                {isPhone ? (
                  <div className="h-5 w-5 rounded-full border-2 border-white bg-[#E697A6]/85 shadow-md" />
                ) : (
                  <MousePointer2 className="h-5 w-5 fill-[#E697A6] text-white drop-shadow" />
                )}
              </div>
            </div>

            {/* Playback Controls + Scrub Bar */}
            <div className="mt-3 flex w-full items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (playheadMs >= totalMs) setPlayheadMs(0);
                  setPlaying((p) => !p);
                }}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#3B2A2A] text-white shadow-sm hover:opacity-90"
                aria-label={playing ? 'Pause replay' : 'Play replay'}
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setPlayheadMs(0);
                }}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#5E4545] ring-1 ring-[#EBC9C3] hover:bg-[#FFF1EA]"
                aria-label="Restart replay"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <input
                type="range"
                min={0}
                max={totalMs}
                step={50}
                value={playheadMs}
                onChange={(e) => {
                  setPlaying(false);
                  setPlayheadMs(Number(e.target.value));
                }}
                className="min-w-0 flex-1 accent-[#D97C8B]"
              />

              <span className="shrink-0 font-mono text-xs text-[#6F5A5A]">
                {fmtMs(playheadMs)} / {fmtMs(totalMs)}
              </span>
            </div>
          </div>

          {/* Synchronized Live Action Log */}
          <div className="flex flex-col rounded-xl bg-white p-3.5 ring-1 ring-[#F2DDD7]">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#8C7373]">
              Live Actions at {fmtMs(playheadMs)}
            </div>
            <div className="flex-1 space-y-2 text-xs">
              {currentState.recentEvents.length === 0 ? (
                <p className="text-[#8C7373]">Press Play to simulate this visit…</p>
              ) : (
                currentState.recentEvents.map((ev, i) => (
                  <div
                    key={`${ev.tMs}-${i}`}
                    className={`rounded-lg px-2.5 py-1.5 ${
                      i === 0 ? 'bg-[#FFF1EA] font-medium text-[#3B2A2A]' : 'text-[#6F5A5A]'
                    }`}
                  >
                    <span className="mr-1.5 font-mono text-[10px] text-[#A3857E]">
                      {fmtMs(ev.tMs)}
                    </span>
                    {ev.eventText}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
