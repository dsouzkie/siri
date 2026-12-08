import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Copy, Download, RefreshCw } from 'lucide-react';
import { authHeaders } from '@/lib/api';
import { EC } from '@/lib/codes';
import { siteConfig } from '@/lib/content';
import { VisitReplayPlayer } from '@/components/VisitReplayPlayer';

interface VisitRow {
  id: string;
  visit_number: number;
  started_at: string;
  last_seen_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  active_seconds: number | null;
  hidden_seconds: number | null;
  furthest_scene: string;
  device_type: string | null;
  browser: string | null;
  screen: string | null;
  end_reason: string | null;
  is_demo?: boolean;
}

interface EventRow {
  id: number;
  ts: string;
  scene: string | null;
  type: string;
  data: Record<string, unknown>;
}

interface OverviewPayload {
  configured: boolean;
  liveNow: { visitId: string; visitNumber: number; scene: string; lastSeenAt: string } | null;
  kpis: {
    totalVisits: number;
    totalTimeSeconds: number;
    avgVisitSeconds: number;
    furthestSceneEver: string;
    wishesCount: number;
    couponsCount: number;
    bestGameScore: number | null;
    videoCompletionPct: number;
  };
  funnel: Array<{ scene: string; visits: number }>;
  sceneRanking: Array<{ scene: string; seconds: number }>;
  skipRanking: Array<{ scene: string; skips: number }>;
  wishes: Array<{ id: string; text: string; created_at: string }>;
  coupons: Array<{ id: string; coupon_id: string; redeemed_at: string }>;
  games: Array<{ id: string; score: number; created_at: string }>;
  wrongPasswords?: Array<{ id: string; attempt: string; device: string; created_at: string }>;
}

interface VisitDetailPayload {
  visit: VisitRow;
  events: EventRow[];
  wishes: Array<{ id: string; text: string; created_at: string }>;
  coupons: Array<{ id: string; coupon_id: string; redeemed_at: string }>;
  games: Array<{ id: string; score: number; created_at: string }>;
  wrongPasswords?: Array<{ id: string; attempt: string; device: string; created_at: string }>;
}

const LABELS = siteConfig.sceneLabels as Record<string, string>;

function fmtIST(iso: string | null | undefined, timeOnly = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      ...(timeOnly ? {} : { day: '2-digit', month: 'short' }),
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
      .format(d)
      .toUpperCase() + (timeOnly ? ' IST' : ' IST')
  );
}

function fmtDur(secs: number | null | undefined): string {
  if (typeof secs !== 'number' || Number.isNaN(secs)) return '—';
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

function fmtOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th Visit`;
  switch (n % 10) {
    case 1:
      return `${n}st Visit`;
    case 2:
      return `${n}nd Visit`;
    case 3:
      return `${n}rd Visit`;
    default:
      return `${n}th Visit`;
  }
}

function fmtMmSs(sec: unknown): string {
  const s = Math.max(0, Math.round(Number(sec ?? 0)));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Shared event decoder: code -> plain-English line
function decodeEvent(ev: EventRow): string {
  const d = ev.data ?? {};
  const sc = ev.scene ? LABELS[ev.scene] ?? ev.scene : '';
  switch (ev.type) {
    case EC.OPEN:
      return 'Opened the website';
    case EC.RESUME:
      return 'Resumed the website';
    case EC.HIDE:
      return `Switched away from tab (${String(d.sec ?? 0)}s)`;
    case EC.SHOW:
      return 'Returned to tab';
    case EC.CLOSE:
      return 'Closed the tab';
    case EC.ENTER:
      return `Entered ${sc}`;
    case EC.EXIT:
      return `Left ${sc} → ${LABELS[String(d.to ?? '')] ?? String(d.to ?? '')} (${String(d.via ?? '')})`;
    case EC.ACTIVE:
      return `Spent ${fmtDur(Number(d.ms ?? 0) / 1000)} active in ${sc}`;
    case EC.MENU:
      return 'Opened chapter menu';
    case EC.REPLAY:
      return `Replayed ${sc}`;
    case EC.AUDIO_START:
      return 'Tapped to begin (audio started)';
    case EC.MUTE:
      return `Audio ${String(d.state ?? '')}`;
    case EC.DUCK:
      return `Music duck ${String(d.state ?? '')} (${String(d.reason ?? '')})`;
    case EC.BALLOON_POP:
      return `Popped balloon #${String(d.n ?? d.i ?? '')}`;
    case EC.BALLOON_FIVE:
      return `Popped 5 balloons (${String(d.sec ?? 0)}s)`;
    case EC.BALLOON_SKIP:
      return 'Skipped remaining balloons';
    case EC.MIC_PERM:
      return `Mic permission: ${String(d.status ?? '')}`;
    case EC.BLOW_MODE:
      return `Candle blow mode: ${String(d.mode ?? '')}`;
    case EC.BLOW_TRY:
      return `Tried blowing candles (${String(d.mode ?? '')})`;
    case EC.BLOW_OUT:
      return `Blew out candles (${String(d.mode ?? '')}, ${String(d.sec ?? 0)}s)`;
    case EC.CAKE_CUT:
      return `Cut the cake (${String(d.sec ?? 0)}s)`;
    case EC.PHOTO_OPEN:
      return `Opened photo "${String(d.title ?? `#${String(d.idx ?? '')}`)}"`;
    case EC.PHOTO_CLOSE:
      return `Closed photo (looked ${String(d.dwell ?? 0)}s)`;
    case EC.SCROLL_DEPTH:
      return `Scrolled timeline to ${String(d.pct ?? 0)}%`;
    case EC.ENTRY_VIEW:
      return `Viewed timeline card #${Number(d.idx ?? 0) + 1}`;
    case EC.JOKE_START:
      return `Started scratching joke "${String(d.id ?? '')}"`;
    case EC.JOKE_PROG:
      return `Scratching joke "${String(d.id ?? '')}" (${String(d.pct ?? 0)}%)`;
    case EC.JOKE_REVEAL:
      return `Revealed joke "${String(d.id ?? '')}" (#${String(d.order ?? '')}, ${String(d.sec_on_card ?? 0)}s)`;
    case EC.LETTER_PLAY:
      return `Resumed letter at ${String(d.pct ?? 0)}%`;
    case EC.LETTER_PAUSE:
      return `Paused letter at ${String(d.pct ?? 0)}%`;
    case EC.LETTER_SPEED:
      return `Changed letter speed to ${String(d.value ?? 1)}x`;
    case EC.LETTER_SKIP:
      return `Skipped letter at ${String(d.pct ?? 0)}%`;
    case EC.LETTER_REPLAY:
      return 'Replayed the letter';
    case EC.LETTER_DONE:
      return `Finished reading letter (${String(d.total_sec ?? 0)}s)`;
    case EC.LIST_21:
      return 'Opened "21 Things I Love About You"';
    case EC.FERRERO_OPEN:
      return 'Opened the Digital Ferrero Rocher box 🍫';
    case EC.VID_PLAY:
      return `${d.replay ? 'Replayed' : 'Played'} video at ${fmtMmSs(d.pos)}`;
    case EC.VID_PAUSE:
      return `Paused video at ${fmtMmSs(d.pos)}`;
    case EC.VID_SEEK:
      return `${d.dir === 'back' ? 'Rewound' : 'Skipped'} video ${fmtMmSs(d.from)} → ${fmtMmSs(d.to)}`;
    case EC.VID_END:
      return 'Finished watching video';
    case EC.VID_FS:
      return d.on ? 'Entered video fullscreen' : 'Exited video fullscreen';
    case EC.VID_COV:
      return 'Watched video segment';
    case EC.WISH_OPEN:
      return 'Opened Wish Jar';
    case EC.WISH_TYPE:
      return 'Started writing a wish';
    case EC.WISH_SENT:
      return `Sent wish #${String(d.count ?? '')} (${String(d.length ?? 0)} chars)`;
    case EC.STAR_OPEN:
      return 'Opened Star Map';
    case EC.STAR_HOVER:
      return `Explored constellation: ${String(d.name ?? '')}`;
    case EC.COUPON_VIEW:
      return 'Viewed Birthday Coupons';
    case EC.COUPON_REDEEM:
      return `Redeemed coupon "${String(d.id ?? '')}"`;
    case EC.GAME_START:
      return 'Started Balloon Pop mini-game';
    case EC.GAME_END:
      return `Finished mini-game: score ${String(d.score ?? 0)} (golden: ${String(d.golden ?? 0)}, hearts: ${String(d.hearts ?? 0)})`;
    case EC.GAME_HEART:
      return 'Found secret heart balloon message!';
    case EC.FINALE_REACH:
      return 'Reached the Finale 🎉';
    case EC.FINALE_REPLAY:
      return 'Clicked "Replay from start"';
    case EC.FINALE_GAME:
      return 'Launched mini-game from Finale';
    case EC.FINALE_LETTER:
      return 'Jumped to letter from Finale';
    case EC.FINALE_CALL:
      return 'Tapped "Call me (if you want to)" 📞';
    case EC.VID_INTRO_START:
      return 'Tapped "Watch the video" on transition screen 🎬';
    case EC.FERRERO_EAT:
      return `Ate digital Ferrero Rocher #${String(d.idx ?? '')} 🍫`;
    case EC.INTRO_ANS:
      return `Answered ${String(d.q ?? '')} check: ${String(d.ans ?? '')}`;
    case EC.BTN_CLICK:
      return `Clicked "${String(d.label ?? 'Button')}" in ${sc || 'page'}`;
    case EC.ERR:
      return `Caught error in ${sc} (${String(d.kind ?? '')})`;
    default:
      return `${ev.type} (${sc})`;
  }
}

export function PanelView() {
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [detail, setDetail] = useState<VisitDetailPayload | null>(null);
  const [tab, setTab] = useState<'visits' | 'funnel' | 'wishes' | 'game' | 'passwords'>('visits');
  const [feedFilter, setFeedFilter] = useState<'all' | 'buttons' | 'video' | 'nav' | 'interactions'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      setError(null);
      const [ovRes, visRes] = await Promise.all([
        fetch('/api/admin/overview', { headers: authHeaders() }),
        fetch('/api/admin/visits?page=1', { headers: authHeaders() }),
      ]);
      if (!ovRes.ok) {
        setError('Unable to load dashboard.');
        setLoading(false);
        return;
      }
      const ov = (await ovRes.json()) as OverviewPayload;
      const vis = visRes.ok ? ((await visRes.json()) as { visits: VisitRow[] }) : { visits: [] };
      setOverview(ov);
      setVisits(vis.visits ?? []);
      setLoading(false);
    } catch {
      setError('Connection issue while loading dashboard.');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const id = window.setInterval(() => void loadAll(), 30_000);
    return () => window.clearInterval(id);
  }, [loadAll]);

  const openVisitDetail = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/visit?id=${encodeURIComponent(id)}`, {
        headers: authHeaders(),
      });
      if (res.ok) {
        setDetail((await res.json()) as VisitDetailPayload);
      }
    } catch {
      // ignore
    }
  };

  const downloadExport = async (visitId: string, format: 'csv' | 'json') => {
    try {
      const res = await fetch(
        `/api/admin/export?visit_id=${encodeURIComponent(visitId)}&format=${format}`,
        { headers: authHeaders() }
      );
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = visitId === 'all' ? `visits.${format}` : `visit-${visitId}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  };

  const detailAnalytics = useMemo(() => {
    if (!detail) return null;
    const evs = detail.events;

    // Scene bar data + visited/skipped breakdown for THIS visit
    const secTotals = new Map<string, number>();
    const visitedScenes = new Set<string>();
    const skippedScenes = new Set<string>();
    let buttonClicks = 0;

    for (const e of evs) {
      if (e.scene) visitedScenes.add(e.scene);
      if (e.type === EC.ACTIVE && e.scene) {
        secTotals.set(e.scene, (secTotals.get(e.scene) ?? 0) + Number(e.data?.ms ?? 0) / 1000);
      }
      if (e.type === EC.EXIT && e.scene && e.data?.via === 'skip') {
        skippedScenes.add(e.scene);
      }
      if (e.type === EC.BTN_CLICK) {
        buttonClicks++;
      }
    }
    const sceneBars = [...secTotals.entries()].map(([sc, sec]) => ({
      scene: LABELS[sc] ?? sc,
      seconds: Math.round(sec),
    }));
    const visitFunnel = siteConfig.sceneOrder.map((sc) => ({
      key: sc,
      label: LABELS[sc] ?? sc,
      visited: visitedScenes.has(sc),
      skipped: skippedScenes.has(sc),
      seconds: Math.round(secTotals.get(sc) ?? 0),
    }));

    // Video heatmap + seeks + pauses
    let vidDur = 0;
    const secHeat = new Map<number, number>();
    const pauses: number[] = [];
    const seeks: Array<{ from: number; to: number; dir: string; ts: string }> = [];
    let plays = 0;
    let completions = 0;

    for (const e of evs) {
      if (e.type === EC.VID_PLAY) plays++;
      if (e.type === EC.VID_END) completions++;
      if (e.type === EC.VID_PAUSE) pauses.push(Number(e.data?.pos ?? 0));
      if (e.type === EC.VID_SEEK) {
        seeks.push({
          from: Number(e.data?.from ?? 0),
          to: Number(e.data?.to ?? 0),
          dir: String(e.data?.dir ?? 'fwd'),
          ts: e.ts,
        });
      }
      if (typeof e.data?.dur === 'number' && e.data.dur > vidDur) vidDur = e.data.dur;
      if (e.type === EC.VID_COV && Array.isArray(e.data?.r)) {
        for (const rng of e.data.r as unknown[]) {
          if (Array.isArray(rng) && rng.length === 2) {
            const a = Math.max(0, Math.floor(Number(rng[0])));
            const b = Math.max(a, Math.floor(Number(rng[1])));
            for (let s = a; s <= b && s - a < 3600; s++) {
              secHeat.set(s, (secHeat.get(s) ?? 0) + 1);
            }
          }
        }
      }
    }

    const totalBuckets = 40;
    const maxSec = Math.max(vidDur, ...secHeat.keys(), 1);
    const bucketSize = Math.max(1, Math.ceil(maxSec / totalBuckets));
    const heatBuckets = Array.from({ length: totalBuckets }, (_, i) => {
      let maxHit = 0;
      for (let s = i * bucketSize; s < (i + 1) * bucketSize; s++) {
        maxHit = Math.max(maxHit, secHeat.get(s) ?? 0);
      }
      return maxHit;
    });
    const maxHeat = Math.max(1, ...heatBuckets);

    const filteredFeed = evs.filter((e) => {
      if (e.type === EC.ACTIVE || e.type === EC.VID_COV || e.type === EC.PTR_BATCH) return false;
      if (feedFilter === 'all') return true;
      if (feedFilter === 'buttons') return e.type === EC.BTN_CLICK;
      if (feedFilter === 'video') return e.type.startsWith('v');
      if (feedFilter === 'nav') return ['se', 'sx', 'so', 'sr', 'sc', 'th', 'ts'].includes(e.type);
      return e.type !== EC.BTN_CLICK && !e.type.startsWith('v') && !['se', 'sx', 'so', 'sr', 'sc'].includes(e.type);
    });

    return {
      sceneBars,
      visitFunnel,
      buttonClicks,
      plays,
      completions,
      pauses,
      seeks,
      uniqueWatched: secHeat.size,
      vidDur,
      heatBuckets,
      maxHeat,
      filteredFeed,
    };
  }, [detail, feedFilter]);

  const copySummary = () => {
    if (!detail) return;
    const v = detail.visit;
    const txt = `Visit #${v.visit_number} · Opened ${fmtIST(v.started_at)} · Duration ${fmtDur(
      v.duration_seconds
    )} · Furthest: ${LABELS[v.furthest_scene] ?? v.furthest_scene}`;
    void navigator.clipboard?.writeText(txt).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-[#FFF9F5] p-6 sm:p-8">
        <div className="mx-auto max-w-6xl animate-pulse space-y-4">
          <div className="h-10 w-64 rounded-xl bg-[#F2DDD7]" />
          <div className="grid gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-white" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#FFF9F5] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] text-[#3B2A2A] sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-3xl font-semibold">Owner Dashboard</h1>
            {overview?.liveNow && (
              <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live now · {LABELS[overview.liveNow.scene] ?? overview.liveNow.scene}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void downloadExport('all', 'csv')}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-medium shadow-sm ring-1 ring-[#EBC9C3] hover:bg-[#FFF1EA]"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-medium shadow-sm ring-1 ring-[#EBC9C3] hover:bg-[#FFF1EA]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <a
              href="/"
              className="rounded-xl bg-[#3B2A2A] px-4 py-2 text-xs font-medium text-white hover:opacity-90"
            >
              Back to Site
            </a>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        {overview && !overview.configured && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Connect Supabase (<code>SUPABASE_URL</code> + <code>SUPABASE_SERVICE_KEY</code>) to view
            recorded visits.
          </div>
        )}

        {/* 8 Overview KPI Cards */}
        {overview && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total Visits', val: String(overview.kpis.totalVisits) },
              { label: 'Total Time', val: fmtDur(overview.kpis.totalTimeSeconds) },
              { label: 'Avg Visit', val: fmtDur(overview.kpis.avgVisitSeconds) },
              {
                label: 'Furthest Ever',
                val: LABELS[overview.kpis.furthestSceneEver] ?? overview.kpis.furthestSceneEver,
              },
              { label: 'Wishes', val: String(overview.kpis.wishesCount) },
              { label: 'Coupons Redeemed', val: String(overview.kpis.couponsCount) },
              {
                label: 'Best Game Score',
                val: overview.kpis.bestGameScore !== null ? String(overview.kpis.bestGameScore) : '—',
              },
              { label: 'Video Completion', val: `${overview.kpis.videoCompletionPct}%` },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-[#F2DDD7]">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#8C7373]">
                  {k.label}
                </div>
                <div className="font-display mt-1 text-2xl font-semibold">{k.val}</div>
              </div>
            ))}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#F2DDD7] pb-3">
          {(
            [
              { id: 'visits', label: 'Visits' },
              { id: 'funnel', label: 'Funnel' },
              { id: 'wishes', label: 'Wishes' },
              { id: 'game', label: 'Game' },
              {
                id: 'passwords',
                label: `Wrong Passwords${overview?.wrongPasswords?.length ? ` (${overview.wrongPasswords.length})` : ''}`,
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition ${
                tab === t.id
                  ? 'bg-[#3B2A2A] text-white'
                  : 'bg-white text-[#6F5A5A] ring-1 ring-[#EBC9C3] hover:bg-[#FFF1EA]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab: Visits + Detail */}
        {tab === 'visits' && (
          <div className="space-y-6">
            <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
              <h2 className="font-display mb-4 text-xl font-semibold">Visits</h2>
              {visits.length === 0 ? (
                <p className="text-sm text-[#6F5A5A]">No visits yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#F2DDD7] text-xs uppercase text-[#8C7373]">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Opened IST</th>
                        <th className="py-2 pr-3">Left IST</th>
                        <th className="py-2 pr-3">Duration</th>
                        <th className="py-2 pr-3">Active</th>
                        <th className="py-2 pr-3">Furthest</th>
                        <th className="py-2 pr-3">Device</th>
                        <th className="py-2">Ended By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F8ECE8]">
                      {visits.map((v) => (
                        <tr
                          key={v.id}
                          onClick={() => void openVisitDetail(v.id)}
                          className={`cursor-pointer transition hover:bg-[#FFF4EE] ${
                            detail?.visit.id === v.id ? 'bg-[#FFF1EA]' : ''
                          }`}
                        >
                          <td className="py-2.5 pr-3 font-semibold whitespace-nowrap">
                            {fmtOrdinal(v.visit_number)}
                            {v.is_demo && (
                              <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">
                                demo
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">{fmtIST(v.started_at)}</td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {v.ended_at ? fmtIST(v.ended_at) : 'Active'}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {fmtDur(v.duration_seconds)}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {fmtDur(v.active_seconds)}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            {LABELS[v.furthest_scene] ?? v.furthest_scene}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-[#6F5A5A]">
                            {v.device_type || '—'} · {v.browser || '—'}
                          </td>
                          <td className="py-2.5 text-xs text-[#6F5A5A]">{v.end_reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Visit Detail Panel */}
            {detail && detailAnalytics && (
              <section className="space-y-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#F2DDD7] sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl font-semibold">
                      {fmtOrdinal(detail.visit.visit_number)} — Full Breakdown
                    </h3>
                    <p className="text-xs text-[#6F5A5A]">
                      Opened {fmtIST(detail.visit.started_at)} ·{' '}
                      {detail.visit.ended_at ? `Left ${fmtIST(detail.visit.ended_at)}` : 'Currently Active'} ·{' '}
                      {detail.visit.device_type || '—'} · {detail.visit.browser || '—'} ·{' '}
                      {detail.visit.screen || '—'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={copySummary}
                      className="flex cursor-pointer items-center gap-1 rounded-xl bg-[#FFF4EE] px-3 py-1.5 text-xs font-medium text-[#5E4545]"
                    >
                      <Copy className="h-3.5 w-3.5" /> {copied ? 'Copied!' : 'Copy Summary'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadExport(detail.visit.id, 'csv')}
                      className="flex cursor-pointer items-center gap-1 rounded-xl bg-[#FFF4EE] px-3 py-1.5 text-xs font-medium text-[#5E4545]"
                    >
                      <Download className="h-3.5 w-3.5" /> CSV
                    </button>
                  </div>
                </div>

                {/* Visit-Wise KPIs */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { label: 'Total Duration', val: fmtDur(detail.visit.duration_seconds) },
                    { label: 'Active Time', val: fmtDur(detail.visit.active_seconds) },
                    { label: 'Hidden Time', val: fmtDur(detail.visit.hidden_seconds) },
                    { label: 'Button Clicks', val: String(detailAnalytics.buttonClicks) },
                    {
                      label: 'Furthest Scene',
                      val: LABELS[detail.visit.furthest_scene] ?? detail.visit.furthest_scene,
                    },
                    { label: 'Video Rewinds', val: String(detailAnalytics.seeks.filter((s) => s.dir === 'back').length) },
                    { label: 'Wishes Sent', val: String(detail.wishes.length) },
                    {
                      label: 'Best Game Score',
                      val:
                        detail.games.length > 0
                          ? String(Math.max(...detail.games.map((g) => g.score)))
                          : '—',
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl bg-[#FFF9F5] px-3.5 py-2.5 ring-1 ring-[#F2DDD7]"
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8C7373]">
                        {item.label}
                      </div>
                      <div className="font-display mt-0.5 text-lg font-semibold text-[#3B2A2A]">
                        {item.val}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Visit Replay Simulation Player */}
                <VisitReplayPlayer
                  startedAt={detail.visit.started_at}
                  deviceType={detail.visit.device_type}
                  events={detail.events}
                  decodeEvent={decodeEvent}
                />

                {/* Visit-Wise Scene Journey Funnel */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#8C7373]">
                    Visit Scene Journey &amp; Time Spent
                  </h4>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {detailAnalytics.visitFunnel.map((step, i) => (
                      <div
                        key={step.key}
                        className={`rounded-xl px-3 py-2 text-xs ring-1 ${
                          step.visited
                            ? 'bg-[#FFF4EE] text-[#3B2A2A] ring-[#EBC9C3]'
                            : 'bg-neutral-50 text-[#A3857E] opacity-60 ring-neutral-200'
                        }`}
                      >
                        <div className="font-semibold truncate">
                          {i + 1}. {step.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6F5A5A]">
                          {step.visited
                            ? `${fmtDur(step.seconds)}${step.skipped ? ' · skipped' : ''}`
                            : 'Not reached'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Scene Time Bar Chart */}
                {detailAnalytics.sceneBars.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#8C7373]">
                      Active Seconds per Scene
                    </h4>
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={detailAnalytics.sceneBars}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#F2DDD7" />
                          <XAxis dataKey="scene" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="seconds" fill="#E697A6" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Video Heatmap & Seeks Panel */}
                <div className="rounded-2xl bg-[#FFF9F5] p-5 ring-1 ring-[#F2DDD7]">
                  <h4 className="font-display text-lg font-semibold">Video Analytics</h4>
                  <p className="mt-1 text-xs text-[#6F5A5A]">
                    Plays: <b>{detailAnalytics.plays}</b> · Pauses:{' '}
                    <b>{detailAnalytics.pauses.length}</b> · Rewinds:{' '}
                    <b>{detailAnalytics.seeks.filter((s) => s.dir === 'back').length}</b> · Unique
                    watched: <b>{fmtDur(detailAnalytics.uniqueWatched)}</b> · Completions:{' '}
                    <b>{detailAnalytics.completions}</b>
                  </p>

                  {/* Coverage Heatmap Bar */}
                  <div className="mt-3">
                    <div className="mb-1 text-[11px] text-[#8C7373]">
                      Watch Coverage Heatmap (brighter = rewatched more)
                    </div>
                    <div className="flex h-6 w-full overflow-hidden rounded-lg bg-[#F2DDD7]/50">
                      {detailAnalytics.heatBuckets.map((val, i) => (
                        <div
                          key={i}
                          className="flex-1"
                          style={{
                            backgroundColor:
                              val === 0
                                ? 'transparent'
                                : `rgba(217, 124, 139, ${0.25 + 0.75 * (val / detailAnalytics.maxHeat)})`,
                          }}
                          title={`Watches: ${val}`}
                        />
                      ))}
                    </div>
                  </div>

                  {detailAnalytics.seeks.length > 0 && (
                    <div className="mt-3 text-xs">
                      <span className="font-semibold">Seeks: </span>
                      {detailAnalytics.seeks
                        .map(
                          (s) =>
                            `[${fmtIST(s.ts, true)}] ${fmtMmSs(s.from)}→${fmtMmSs(s.to)} (${s.dir === 'back' ? 'rewind' : 'skip'})`
                        )
                        .join(' · ')}
                    </div>
                  )}
                </div>

                {/* Visit-Wise Wishes & Games */}
                {(detail.wishes.length > 0 || detail.games.length > 0) && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {detail.wishes.length > 0 && (
                      <div className="rounded-2xl bg-[#FFF9F5] p-4 ring-1 ring-[#F2DDD7]">
                        <h4 className="font-display text-base font-semibold">
                          Wishes in this Visit ({detail.wishes.length})
                        </h4>
                        <ul className="mt-2 space-y-2 text-xs">
                          {detail.wishes.map((w) => (
                            <li key={w.id} className="rounded-xl bg-white p-2.5 ring-1 ring-[#F2DDD7]">
                              <p className="text-[#3B2A2A]">&ldquo;{w.text}&rdquo;</p>
                              <p className="mt-1 text-[10px] text-[#8C7373]">{fmtIST(w.created_at, true)}</p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {detail.games.length > 0 && (
                      <div className="rounded-2xl bg-[#FFF9F5] p-4 ring-1 ring-[#F2DDD7]">
                        <h4 className="font-display text-base font-semibold">
                          Balloon Game in this Visit ({detail.games.length})
                        </h4>
                        <ul className="mt-2 space-y-1.5 text-xs">
                          {detail.games.map((g) => (
                            <li
                              key={g.id}
                              className="flex justify-between rounded-xl bg-white px-3 py-2 ring-1 ring-[#F2DDD7]"
                            >
                              <span className="font-semibold">🎈 {g.score} pts</span>
                              <span className="text-[10px] text-[#8C7373]">{fmtIST(g.created_at, true)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Chronological Plain-English Activity Feed */}
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display text-lg font-semibold">
                      Full Button &amp; Activity Log
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {(['all', 'buttons', 'video', 'nav', 'interactions'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFeedFilter(f)}
                          className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs capitalize ${
                            feedFilter === f
                              ? 'bg-[#3B2A2A] text-white'
                              : 'bg-[#FFF4EE] text-[#6F5A5A]'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="max-h-80 divide-y divide-[#F8ECE8] overflow-y-auto text-sm">
                    {detailAnalytics.filteredFeed.map((ev) => (
                      <div key={ev.id} className="flex justify-between gap-4 py-2">
                        <span>{decodeEvent(ev)}</span>
                        <span className="shrink-0 text-xs text-[#8C7373]">
                          {fmtIST(ev.ts, true)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        {/* Tab: Funnel */}
        {tab === 'funnel' && overview && (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
              <h2 className="font-display mb-4 text-xl font-semibold">Scene Funnel (1 → 11)</h2>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overview.funnel.map((f) => ({
                      scene: LABELS[f.scene] ?? f.scene,
                      visits: f.visits,
                    }))}
                    layout="vertical"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#F2DDD7" />
                    <XAxis type="number" allowDecimals={false} />
                    <YAxis dataKey="scene" type="category" width={120} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="visits" fill="#E7B971" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
              <h2 className="font-display text-xl font-semibold">Time &amp; Skip Rankings</h2>
              <div>
                <h3 className="text-xs font-semibold uppercase text-[#8C7373]">Most Time Spent</h3>
                <ul className="mt-2 space-y-1 text-sm">
                  {overview.sceneRanking.slice(0, 6).map((r) => (
                    <li key={r.scene} className="flex justify-between">
                      <span>{LABELS[r.scene] ?? r.scene}</span>
                      <span className="font-medium">{fmtDur(r.seconds)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase text-[#8C7373]">Most Skipped</h3>
                {overview.skipRanking.length === 0 ? (
                  <p className="mt-1 text-xs text-[#6F5A5A]">No skipped scenes yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {overview.skipRanking.map((r) => (
                      <li key={r.scene} className="flex justify-between">
                        <span>{LABELS[r.scene] ?? r.scene}</span>
                        <span className="font-medium">{r.skips}x</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        )}

        {/* Tab: Wishes */}
        {tab === 'wishes' && overview && (
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
            <h2 className="font-display mb-4 text-xl font-semibold">
              Wishes ({overview.wishes.length})
            </h2>
            {overview.wishes.length === 0 ? (
              <p className="text-sm text-[#6F5A5A]">No wishes yet.</p>
            ) : (
              <ul className="space-y-3">
                {overview.wishes.map((w) => (
                  <li key={w.id} className="rounded-xl bg-[#FFF9F5] p-4 text-sm">
                    <p>&ldquo;{w.text}&rdquo;</p>
                    <p className="mt-1 text-xs text-[#8C7373]">{fmtIST(w.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Tab: Wrong Passwords */}
        {tab === 'passwords' && overview && (
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
            <h2 className="font-display mb-4 text-xl font-semibold">
              Wrong Password Attempts ({overview.wrongPasswords?.length ?? 0})
            </h2>
            {!overview.wrongPasswords || overview.wrongPasswords.length === 0 ? (
              <p className="text-sm text-[#6F5A5A]">No wrong password attempts logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#F2DDD7] text-xs uppercase text-[#8C7373]">
                      <th className="py-2 pr-4">Entered Password</th>
                      <th className="py-2 pr-4">Device</th>
                      <th className="py-2">Time (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F8ECE8]">
                    {overview.wrongPasswords.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 pr-4 font-mono font-medium text-[#B95B6A]">
                          {p.attempt}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-[#6F5A5A]">{p.device || '—'}</td>
                        <td className="py-2.5 whitespace-nowrap text-xs text-[#8C7373]">
                          {fmtIST(p.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Tab: Game */}
        {tab === 'game' && overview && (
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
            <h2 className="font-display mb-4 text-xl font-semibold">
              Balloon Pop Scores ({overview.games.length})
            </h2>
            {overview.games.length === 0 ? (
              <p className="text-sm text-[#6F5A5A]">No games played yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {overview.games.map((g) => (
                  <li
                    key={g.id}
                    className="flex justify-between rounded-xl bg-[#FFF9F5] px-4 py-3"
                  >
                    <span className="font-medium">{g.score} pts</span>
                    <span className="text-xs text-[#8C7373]">{fmtIST(g.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export default PanelView;
