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

interface ReplayFrame {
  tMs: number; // ms since visit start
  scene: string;
  x: number; // 0..100
  y: number; // 0..100
  sy: number; // scroll 0..100
  clickLabel?: string;
  eventText?: string;
  isClick?: boolean;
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

  // Build chronologically sorted replay timeline from pointer batches, clicks, and all semantic events
  const { frames, totalMs, clicksCount, pointerCount } = useMemo(() => {
    const tStart = Date.parse(startedAt) || (events[0] ? Date.parse(events[0].ts) : Date.now());
    const list: ReplayFrame[] = [];
    let curScene = 'intro';
    let lastX = 50;
    let lastY = 50;
    let lastSy = 0;
    let clicks = 0;
    let ptrs = 0;

    const sorted = [...events].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));

    for (const ev of sorted) {
      if (ev.scene) curScene = ev.scene;
      const evMs = Math.max(0, Date.parse(ev.ts) - tStart);

      if (ev.type === EC.PTR_BATCH && Array.isArray(ev.data?.pts)) {
        const base = typeof ev.data.t0 === 'number' ? ev.data.t0 - tStart : evMs;
        for (const pt of ev.data.pts as unknown[]) {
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
            });
          }
        }
        continue;
      }

      if (ev.type === EC.BTN_CLICK) {
        const x = typeof ev.data?.x === 'number' ? ev.data.x : lastX;
        const y = typeof ev.data?.y === 'number' ? ev.data.y : lastY;
        const sy = typeof ev.data?.sy === 'number' ? ev.data.sy : lastSy;
        const label = String(ev.data?.label ?? 'Button');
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
      });
    }

    list.sort((a, b) => a.tMs - b.tMs);
    const maxT = list.length > 0 ? Math.max(1000, list[list.length - 1].tMs) : 1000;
    return { frames: list, totalMs: maxT, clicksCount: clicks, pointerCount: ptrs };
  }, [decodeEvent, events, startedAt]);

  // Reset playhead when switching visits
  useEffect(() => {
    setPlaying(false);
    setPlayheadMs(0);
  }, [startedAt, events]);

  // Playback loop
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

  // Compute current interpolated state at playheadMs
  const currentState = useMemo(() => {
    if (frames.length === 0) {
      return {
        scene: 'intro',
        x: 50,
        y: 50,
        sy: 0,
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

    // Smooth linear interpolation between adjacent pointer frames
    if (next && next.scene === cur.scene && next.tMs > cur.tMs && next.tMs - cur.tMs < 2500) {
      const frac = Math.max(0, Math.min(1, (playheadMs - cur.tMs) / (next.tMs - cur.tMs)));
      x = cur.x + (next.x - cur.x) * frac;
      y = cur.y + (next.y - cur.y) * frac;
      sy = cur.sy + (next.sy - cur.sy) * frac;
    }

    // Recent cursor trail (last 16 points in the same scene)
    const trail: Array<{ x: number; y: number }> = [];
    for (let i = Math.max(0, idx - 16); i <= idx; i++) {
      if (frames[i].scene === cur.scene) {
        trail.push({ x: frames[i].x, y: frames[i].y });
      }
    }
    trail.push({ x, y });

    // Most recent click within 1.8 seconds (in replay time)
    let recentClick: ReplayFrame | null = null;
    for (let i = idx; i >= 0; i--) {
      if (playheadMs - frames[i].tMs > 1800) break;
      if (frames[i].isClick) {
        recentClick = frames[i];
        break;
      }
    }

    // Last 5 semantic events up to playhead
    const recentEvents: ReplayFrame[] = [];
    for (let i = idx; i >= 0 && recentEvents.length < 5; i--) {
      if (frames[i].eventText) {
        recentEvents.push(frames[i]);
      }
    }

    return { scene: cur.scene, x, y, sy, trail, recentClick, recentEvents };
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
          {/* Simulated Viewport Stage */}
          <div className="flex flex-col items-center">
            <div
              className={`relative w-full overflow-hidden rounded-2xl bg-gradient-to-br ${theme.bg} ${theme.fg} shadow-inner ring-1 ring-black/10 ${
                isPhone ? 'aspect-[9/14] max-w-[260px]' : 'aspect-[16/10]'
              }`}
            >
              {/* Simulated scene header */}
              <div className="pointer-events-none flex items-center justify-between border-b border-current/10 px-3 py-2 text-[11px] opacity-85">
                <span className="font-semibold">
                  {LABELS[currentState.scene] ?? currentState.scene}
                </span>
                <span className="font-mono opacity-75">Scroll {Math.round(currentState.sy)}%</span>
              </div>

              {/* Subtle right-edge scroll bar indicator */}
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
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                {currentState.trail.length > 1 && (
                  <polyline
                    fill="none"
                    stroke={theme.accent}
                    strokeWidth="0.7"
                    strokeOpacity="0.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={currentState.trail.map((p) => `${p.x},${p.y}`).join(' ')}
                  />
                )}
              </svg>

              {/* Click Ripple + Button Label */}
              {currentState.recentClick && (
                <div
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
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
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-all duration-75"
                style={{ left: `${currentState.x}%`, top: `${currentState.y}%` }}
              >
                {isPhone ? (
                  <div className="h-5 w-5 rounded-full border-2 border-white bg-[#E697A6]/80 shadow-md" />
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
