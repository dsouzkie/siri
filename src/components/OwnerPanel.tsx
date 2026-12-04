import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Film,
  Gamepad2,
  Heart,
  RefreshCw,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { fetchOwnerData, type OwnerDashboardData } from '@/lib/api';
import { siteConfig } from '@/lib/content';

function formatIST(iso: string | null | undefined, withSeconds = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      ...(withSeconds ? { second: '2-digit' } : {}),
      hour12: true,
    })
      .format(d)
      .toUpperCase() + ' IST'
  );
}

function formatSecs(secs: number | null | undefined): string {
  if (typeof secs !== 'number' || Number.isNaN(secs)) return '—';
  const safe = Math.max(0, Math.round(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatVideoTs(sec: unknown): string {
  if (typeof sec !== 'number') return '0:00';
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function describeEvent(
  ev: OwnerDashboardData['events'][number],
  labels: Record<string, string>
): string {
  const secLabel = ev.section ? labels[ev.section] ?? ev.section : '';
  const d = ev.detail ?? {};
  switch (ev.event_type) {
    case 'section_enter':
      return `Opened ${secLabel}`;
    case 'section_revisit':
      return `Revisited ${secLabel} (visit #${String(d.visitCount ?? '')})`;
    case 'section_replay':
      return `Replayed ${secLabel} (replay #${String(d.replays ?? '')})`;
    case 'video_play':
      return `Played video (play #${String(d.playNumber ?? 1)} at ${formatVideoTs(d.atSec)})`;
    case 'video_pause':
      return `Paused video at ${formatVideoTs(d.atSec)}`;
    case 'video_rewind':
      return `Rewound video ${formatVideoTs(d.fromSec)} → ${formatVideoTs(d.toSec)}`;
    case 'video_ended':
      return 'Finished watching video';
    case 'photo_opened':
      return `Opened photo "${String(d.title ?? 'Photo')}"`;
    case 'joke_revealed':
      return `Scratched inside joke "${String(d.title ?? '')}"`;
    case 'letter_replayed':
      return 'Replayed the letter';
    case 'letter_paused':
      return 'Paused the letter';
    case 'letter_skipped':
      return 'Skipped letter animation to end';
    case 'candles_blown':
      return `Blew out candles (${String(d.method ?? 'button')})`;
    case 'cake_cut':
      return 'Cut the birthday cake';
    case 'game_started':
      return 'Started Balloon Pop mini-game';
    case 'game_ended':
      return `Finished mini-game — score ${String(d.score ?? 0)} in ${formatSecs(
        Number(d.durationSec ?? 0)
      )}${d.foundHeart ? ' (found secret heart!)' : ''}`;
    default:
      return `${ev.event_type}${secLabel ? ` · ${secLabel}` : ''}`;
  }
}

export function OwnerPanel() {
  const [data, setData] = useState<OwnerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedVisitId, setSelectedVisitId] = useState<string | 'all'>('all');
  const [eventFilter, setEventFilter] = useState<'all' | 'video' | 'sections' | 'game'>('all');
  const [liveRefresh, setLiveRefresh] = useState(false);

  const load = useCallback(async () => {
    const res = await fetchOwnerData();
    setData(res);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!liveRefresh) return;
    const id = window.setInterval(() => {
      void load();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [liveRefresh, load]);

  const labels = siteConfig.sceneLabels as Record<string, string>;

  const stats = useMemo(() => {
    if (!data) return null;
    const visits =
      selectedVisitId === 'all'
        ? data.visits
        : data.visits.filter((v) => v.id === selectedVisitId);
    const events =
      selectedVisitId === 'all'
        ? data.events ?? []
        : (data.events ?? []).filter((e) => e.visit_id === selectedVisitId);

    const totalSeconds = visits.reduce((acc, v) => acc + (v.duration_seconds ?? 0), 0);
    const totalVideoPlays = visits.reduce((acc, v) => acc + (v.video_plays ?? 0), 0);
    const totalVideoSeconds = visits.reduce((acc, v) => acc + (v.video_seconds ?? 0), 0);
    const videoPauses = events.filter((e) => e.event_type === 'video_pause').length;
    const videoRewinds = events.filter((e) => e.event_type === 'video_rewind').length;

    const allGameSessions = visits.flatMap((v) => v.game_sessions ?? []);
    const totalGameSeconds = allGameSessions.reduce((acc, g) => acc + (g.duration_seconds ?? 0), 0);
    const bestScore =
      data.games.length > 0 ? Math.max(...data.games.map((g) => g.score)) : null;

    // Aggregate section time & replays
    const sectionTotals: Record<string, { seconds: number; views: number; replays: number }> = {};
    for (const v of visits) {
      for (const [k, st] of Object.entries(v.section_stats ?? {})) {
        const cur = sectionTotals[k] ?? { seconds: 0, views: 0, replays: 0 };
        sectionTotals[k] = {
          seconds: cur.seconds + (st.seconds ?? 0),
          views: cur.views + (st.views ?? 0),
          replays: cur.replays + (st.replays ?? 0),
        };
      }
    }

    const maxSectionSecs = Math.max(
      1,
      ...Object.values(sectionTotals).map((s) => s.seconds)
    );

    const filteredEvents = events.filter((e) => {
      if (eventFilter === 'all') return true;
      if (eventFilter === 'video') return e.event_type.startsWith('video_');
      if (eventFilter === 'sections') return e.event_type.startsWith('section_');
      if (eventFilter === 'game') return e.event_type.startsWith('game_');
      return true;
    });

    return {
      visits,
      totalSeconds,
      totalVideoPlays,
      totalVideoSeconds,
      videoPauses,
      videoRewinds,
      allGameSessions,
      totalGameSeconds,
      bestScore,
      sectionTotals,
      maxSectionSecs,
      filteredEvents,
    };
  }, [data, selectedVisitId, eventFilter]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFF9F5] p-8 text-sm text-[#6F5A5A]">
        Loading dashboard…
      </div>
    );
  }

  if (!data || !stats) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-neutral-800">
        <p className="font-mono text-sm">404 — Not Found</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFF9F5] px-4 py-8 text-[#3B2A2A] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold">Siri&apos;s Activity Dashboard</h1>
            <p className="text-sm text-[#6F5A5A]">
              All timestamps in IST · Owner preview sessions are never tracked.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-xs font-medium shadow-sm ring-1 ring-[#EBC9C3]">
              <input
                type="checkbox"
                checked={liveRefresh}
                onChange={(e) => setLiveRefresh(e.target.checked)}
                className="accent-[#D97C8B]"
              />
              Auto-refresh (15s)
            </label>
            <button
              onClick={() => void load()}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-medium shadow-sm ring-1 ring-[#EBC9C3] hover:bg-[#FFF1EA]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <a
              href="/"
              className="rounded-xl bg-[#3B2A2A] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
            >
              Preview Site
            </a>
          </div>
        </div>

        {!data.configured && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Supabase is not configured yet. Add <code>SUPABASE_URL</code> and{' '}
            <code>SUPABASE_SERVICE_KEY</code> to your Cloudflare secrets / <code>.dev.vars</code>.
          </div>
        )}

        {/* Visit filter pills */}
        {data.visits.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-[#8C7373]">
              Filter:
            </span>
            <button
              onClick={() => setSelectedVisitId('all')}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                selectedVisitId === 'all'
                  ? 'bg-[#3B2A2A] text-white'
                  : 'bg-white text-[#3B2A2A] ring-1 ring-[#EBC9C3] hover:bg-[#FFF1EA]'
              }`}
            >
              All Visits ({data.visits.length})
            </button>
            {data.visits.map((v) => (
              <button
                key={v.id}
                onClick={() => setSelectedVisitId(v.id)}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  selectedVisitId === v.id
                    ? 'bg-[#D97C8B] text-white'
                    : 'bg-white text-[#3B2A2A] ring-1 ring-[#EBC9C3] hover:bg-[#FFF1EA]'
                }`}
              >
                Visit #{v.visit_number} · {formatIST(v.started_at)}
              </button>
            ))}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#F2DDD7]">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#8C7373]">
              <Users className="h-4 w-4 text-[#D97C8B]" />
              Visits &amp; Time
            </div>
            <div className="font-display mt-2 text-2xl font-semibold">
              {stats.visits.length} visit{stats.visits.length === 1 ? '' : 's'}
            </div>
            <p className="mt-1 flex items-center gap-1 text-xs text-[#6F5A5A]">
              <Clock className="h-3.5 w-3.5" /> Total: {formatSecs(stats.totalSeconds)}
            </p>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#F2DDD7]">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#8C7373]">
              <Film className="h-4 w-4 text-[#C48252]" />
              Video Engagement
            </div>
            <div className="font-display mt-2 text-2xl font-semibold">
              {stats.totalVideoPlays} play{stats.totalVideoPlays === 1 ? '' : 's'}
            </div>
            <p className="mt-1 text-xs text-[#6F5A5A]">
              Watched {formatSecs(stats.totalVideoSeconds)} · {stats.videoPauses} pause
              {stats.videoPauses === 1 ? '' : 's'} · {stats.videoRewinds} rewind
              {stats.videoRewinds === 1 ? '' : 's'}
            </p>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#F2DDD7]">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#8C7373]">
              <Gamepad2 className="h-4 w-4 text-[#8B6CC9]" />
              Balloon Mini-Game
            </div>
            <div className="font-display mt-2 text-2xl font-semibold">
              {stats.allGameSessions.length} round{stats.allGameSessions.length === 1 ? '' : 's'}
            </div>
            <p className="mt-1 text-xs text-[#6F5A5A]">
              Time: {formatSecs(stats.totalGameSeconds)} · Best:{' '}
              {stats.bestScore !== null ? `${stats.bestScore} pts` : '—'}
            </p>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#F2DDD7]">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#8C7373]">
              <Heart className="h-4 w-4 text-[#D97C8B]" />
              Wishes &amp; Coupons
            </div>
            <div className="font-display mt-2 text-2xl font-semibold">
              {data.wishes.length} wish{data.wishes.length === 1 ? '' : 'es'}
            </div>
            <p className="mt-1 text-xs text-[#6F5A5A]">
              {data.coupons.length} coupon{data.coupons.length === 1 ? '' : 's'} redeemed
            </p>
          </div>
        </div>

        {/* Section Breakdown Bar Chart */}
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
          <h2 className="font-display mb-4 text-xl font-semibold">
            Time Spent &amp; Replays by Section
          </h2>
          {Object.keys(stats.sectionTotals).length === 0 ? (
            <p className="text-sm text-[#6F5A5A]">No section activity recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(stats.sectionTotals).map(([key, st]) => {
                const pct = Math.max(4, Math.round((st.seconds / stats.maxSectionSecs) * 100));
                return (
                  <div key={key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#3B2A2A]">
                        {labels[key] ?? key}
                      </span>
                      <span className="text-[#6F5A5A]">
                        {formatSecs(st.seconds)} · opened {st.views}x
                        {st.replays > 0 ? ` · replayed ${st.replays}x` : ''}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#FFF1EA]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#E697A6] via-[#E9A996] to-[#E6BC7B]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Visits Table */}
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
          <h2 className="font-display mb-4 text-xl font-semibold">
            Visit History ({stats.visits.length})
          </h2>
          {stats.visits.length === 0 ? (
            <p className="text-sm text-[#6F5A5A]">No visits recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#F2DDD7] text-xs uppercase tracking-wider text-[#8C7373]">
                    <th className="py-2 pr-4">#</th>
                    <th className="py-2 pr-4">Opened</th>
                    <th className="py-2 pr-4">Closed</th>
                    <th className="py-2 pr-4">Duration</th>
                    <th className="py-2 pr-4">Furthest</th>
                    <th className="py-2">Video &amp; Game</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F8ECE8]">
                  {stats.visits.map((v) => (
                    <tr
                      key={v.id}
                      onClick={() =>
                        setSelectedVisitId((cur) => (cur === v.id ? 'all' : v.id))
                      }
                      className="cursor-pointer align-top transition hover:bg-[#FFF9F5]"
                    >
                      <td className="py-3 pr-4 font-semibold">#{v.visit_number}</td>
                      <td className="py-3 pr-4 whitespace-nowrap">{formatIST(v.started_at)}</td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {v.ended_at ? formatIST(v.ended_at) : 'Active now'}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {formatSecs(v.duration_seconds)}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        {labels[v.furthest_scene] ?? v.furthest_scene}
                      </td>
                      <td className="py-3 text-xs text-[#5E4A4A]">
                        <div>
                          Video: {v.video_plays ?? 0}x ({formatSecs(v.video_seconds ?? 0)})
                        </div>
                        {v.game_sessions && v.game_sessions.length > 0 && (
                          <div className="mt-0.5 text-[#8A5A44]">
                            Game:{' '}
                            {v.game_sessions
                              .map(
                                (g, i) =>
                                  `#${i + 1} ${formatSecs(g.duration_seconds)}${
                                    typeof g.score === 'number' ? ` (${g.score} pts)` : ''
                                  }`
                              )
                              .join(' · ')}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Chronological Event Timeline */}
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">
              Exact Event Timeline ({stats.filteredEvents.length})
            </h2>
            <div className="flex gap-1.5">
              {(['all', 'video', 'sections', 'game'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setEventFilter(tab)}
                  className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-medium capitalize transition ${
                    eventFilter === tab
                      ? 'bg-[#3B2A2A] text-white'
                      : 'bg-[#FFF4EE] text-[#6F5A5A] hover:bg-[#FDE6DC]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {stats.filteredEvents.length === 0 ? (
            <p className="text-sm text-[#6F5A5A]">No events recorded for this filter yet.</p>
          ) : (
            <div className="max-h-96 divide-y divide-[#F8ECE8] overflow-y-auto text-sm">
              {stats.filteredEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-2.5"
                >
                  <span className="text-[#3B2A2A]">{describeEvent(ev, labels)}</span>
                  <span className="text-xs text-[#8C7373]">{formatIST(ev.created_at, true)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Wishes, Coupons, Game Results */}
        <div className="grid gap-6 md:grid-cols-3">
          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
            <h2 className="font-display mb-3 flex items-center gap-2 text-xl font-semibold">
              <Sparkles className="h-4 w-4 text-[#E7B971]" />
              Wishes ({data.wishes.length})
            </h2>
            {data.wishes.length === 0 ? (
              <p className="text-sm text-[#6F5A5A]">No wishes yet.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {data.wishes.map((w) => (
                  <li key={w.id} className="rounded-xl bg-[#FFF9F5] p-3">
                    <p className="text-[#3B2A2A]">&ldquo;{w.text}&rdquo;</p>
                    <p className="mt-1 text-xs text-[#8C7373]">{formatIST(w.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
            <h2 className="font-display mb-3 flex items-center gap-2 text-xl font-semibold">
              <Ticket className="h-4 w-4 text-[#D97C8B]" />
              Coupons ({data.coupons.length})
            </h2>
            {data.coupons.length === 0 ? (
              <p className="text-sm text-[#6F5A5A]">None redeemed yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.coupons.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center justify-between rounded-xl bg-[#FFF9F5] px-3 py-2"
                  >
                    <span className="font-medium">{c.coupon_id}</span>
                    <span className="text-xs text-[#8C7373]">{formatIST(c.redeemed_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-[#F2DDD7]">
            <h2 className="font-display mb-3 flex items-center gap-2 text-xl font-semibold">
              <Gamepad2 className="h-4 w-4 text-[#8B6CC9]" />
              Game Scores ({data.games.length})
            </h2>
            {data.games.length === 0 ? (
              <p className="text-sm text-[#6F5A5A]">No games played yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.games.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between rounded-xl bg-[#FFF9F5] px-3 py-2"
                  >
                    <span className="font-medium">
                      {g.score} pts
                      {typeof g.duration_seconds === 'number' && g.duration_seconds > 0
                        ? ` · ${formatSecs(g.duration_seconds)}`
                        : ''}
                    </span>
                    <span className="text-xs text-[#8C7373]">{formatIST(g.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
