import bcrypt from 'bcryptjs';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env, SessionClaims } from './types';
import {
  DUMMY_BCRYPT_HASH,
  extractBearerToken,
  formatDateIST,
  formatDuration,
  formatTimeIST,
  getOrdinal,
  getSceneLabel,
  getSupabase,
  json,
  notFound,
  pickFurthestScene,
  signToken,
  verifyToken,
} from './helpers';
import { sendOwnerEmail } from './email';

// Per-isolate IP rate limiter: max 5 failed attempts per 60s window
const failedAttemptsByIp = new Map<string, number[]>();
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;

interface SectionStat {
  views: number;
  replays: number;
  seconds: number;
}

interface GameSession {
  started_at: string;
  duration_seconds: number;
  score: number | null;
}

interface QueuedEvent {
  type: string;
  section?: string;
  detail?: Record<string, unknown>;
  at: string;
}

interface ActivityPayload {
  s?: string; // current scene key
  sections?: Record<string, SectionStat>;
  videoPlays?: number;
  videoSeconds?: number;
  videoPauses?: number;
  videoRewinds?: number;
  gameSessions?: GameSession[];
  events?: QueuedEvent[];
}

function getClientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

function isRateLimited(ip: string, now: number): boolean {
  const recent = (failedAttemptsByIp.get(ip) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  failedAttemptsByIp.set(ip, recent);
  return recent.length >= RATE_LIMIT_MAX;
}

function recordFailedAttempt(ip: string, now: number): void {
  const recent = (failedAttemptsByIp.get(ip) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  recent.push(now);
  failedAttemptsByIp.set(ip, recent);
}

function getUnlockTimestamp(env: Env): number {
  const raw = env.UNLOCK_AT_IST || '2026-12-08T00:00:00+05:30';
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? Date.parse('2026-12-08T00:00:00+05:30') : parsed;
}

function formatActivityBreakdown(
  sectionStats: Record<string, SectionStat> | null | undefined,
  videoPlays: number,
  videoSeconds: number,
  gameSessions: GameSession[] | null | undefined
): string {
  const lines: string[] = [];

  const entries = Object.entries(sectionStats ?? {});
  if (entries.length > 0) {
    lines.push('Sections:');
    for (const [key, stat] of entries) {
      const label = getSceneLabel(key);
      const replaysText = stat.replays > 0 ? `, replayed ${stat.replays}x` : '';
      lines.push(
        `  - ${label}: ${formatDuration(stat.seconds)} (entered ${stat.views}x${replaysText})`
      );
    }
  }

  lines.push(
    `Video: played ${videoPlays} time${videoPlays === 1 ? '' : 's'} (watched ${formatDuration(
      videoSeconds
    )})`
  );

  const games = Array.isArray(gameSessions) ? gameSessions : [];
  if (games.length > 0) {
    lines.push(`Balloon Mini-Game (${games.length} session${games.length === 1 ? '' : 's'}):`);
    games.forEach((g, idx) => {
      const scorePart = typeof g.score === 'number' ? `, score ${g.score}` : '';
      lines.push(`  - Session ${idx + 1}: ${formatDuration(g.duration_seconds)}${scorePart}`);
    });
  } else {
    lines.push('Balloon Mini-Game: not played yet');
  }

  return lines.join('\n');
}

async function buildAndSendVisitSummary(
  env: Env,
  supabase: SupabaseClient,
  visit: {
    id: string;
    visit_number: number;
    started_at: string;
    furthest_scene: string;
    section_stats?: Record<string, SectionStat>;
    video_plays?: number;
    video_seconds?: number;
    game_sessions?: GameSession[];
  },
  endedAtIso: string
): Promise<void> {
  const startMs = Date.parse(visit.started_at);
  const endMs = Date.parse(endedAtIso);
  const durationSeconds = Math.max(0, Math.round((endMs - startMs) / 1000));

  const [wishesRes, couponsRes, gamesRes, eventsRes] = await Promise.all([
    supabase.from('wishes').select('text').eq('visit_id', visit.id),
    supabase.from('coupon_redemptions').select('coupon_id').eq('visit_id', visit.id),
    supabase.from('game_results').select('score, duration_seconds').eq('visit_id', visit.id),
    supabase
      .from('visit_events')
      .select('event_type, section, detail, created_at')
      .eq('visit_id', visit.id)
      .order('created_at', { ascending: true })
      .limit(120),
  ]);

  const wishesCount = wishesRes.data?.length ?? 0;
  const couponsList =
    couponsRes.data && couponsRes.data.length > 0
      ? couponsRes.data.map((c) => c.coupon_id).join(', ')
      : 'None';
  const bestScore =
    gamesRes.data && gamesRes.data.length > 0
      ? Math.max(...gamesRes.data.map((g) => g.score))
      : null;

  const breakdown = formatActivityBreakdown(
    visit.section_stats,
    visit.video_plays ?? 0,
    visit.video_seconds ?? 0,
    visit.game_sessions
  );

  const eventLines = (eventsRes.data ?? []).map((ev) => {
    const t = formatTimeIST(ev.created_at);
    const detailStr =
      ev.detail && Object.keys(ev.detail).length > 0 ? ` (${JSON.stringify(ev.detail)})` : '';
    return `  ${t} IST — ${ev.event_type}${ev.section ? ` [${getSceneLabel(ev.section)}]` : ''}${detailStr}`;
  });
  const timelineBlock =
    eventLines.length > 0 ? `\n\nTimeline:\n${eventLines.join('\n')}` : '';

  const summaryLine =
    `Siri's visit #${visit.visit_number}: opened ${formatTimeIST(visit.started_at)} IST, ` +
    `left ${formatTimeIST(endedAtIso)} IST, stayed ${formatDuration(durationSeconds)}. ` +
    `Reached: ${getSceneLabel(visit.furthest_scene)}. ` +
    `Wishes made: ${wishesCount}. ` +
    `Coupons redeemed: ${couponsList}. ` +
    `Game: ${bestScore !== null ? bestScore : 'Not played'}.`;

  await sendOwnerEmail(env, {
    subject: `💛 Siri's visit #${visit.visit_number} summary`,
    body: `${summaryLine}\n\n${breakdown}${timelineBlock}`,
  });
}

async function insertQueuedEvents(
  supabase: SupabaseClient,
  visitId: string,
  events?: QueuedEvent[]
): Promise<void> {
  if (!Array.isArray(events) || events.length === 0) return;
  const rows = events.slice(0, 100).map((ev) => ({
    visit_id: visitId,
    event_type: String(ev.type || 'event').slice(0, 64),
    section: ev.section ? String(ev.section).slice(0, 64) : null,
    detail: ev.detail && typeof ev.detail === 'object' ? ev.detail : {},
    created_at: ev.at && !Number.isNaN(Date.parse(ev.at)) ? ev.at : new Date().toISOString(),
  }));
  await supabase.from('visit_events').insert(rows);
}

async function mergeVisitActivity(
  supabase: SupabaseClient,
  visitId: string,
  payload: ActivityPayload
): Promise<{
  visit_number: number;
  furthest_scene: string;
  section_stats: Record<string, SectionStat>;
  video_plays: number;
  video_seconds: number;
  game_sessions: GameSession[];
} | null> {
  const { data: existing } = await supabase
    .from('visits')
    .select(
      'visit_number, furthest_scene, section_stats, video_plays, video_seconds, game_sessions'
    )
    .eq('id', visitId)
    .single();

  if (!existing) return null;

  const nextFurthest = pickFurthestScene(existing.furthest_scene, payload.s);
  const nextSections =
    payload.sections && typeof payload.sections === 'object'
      ? payload.sections
      : (existing.section_stats as Record<string, SectionStat>) ?? {};
  const nextVideoPlays =
    typeof payload.videoPlays === 'number'
      ? Math.max(existing.video_plays ?? 0, payload.videoPlays)
      : existing.video_plays ?? 0;
  const nextVideoSeconds =
    typeof payload.videoSeconds === 'number'
      ? Math.max(existing.video_seconds ?? 0, Math.round(payload.videoSeconds))
      : existing.video_seconds ?? 0;
  const nextGameSessions = Array.isArray(payload.gameSessions)
    ? payload.gameSessions
    : (existing.game_sessions as GameSession[]) ?? [];

  await Promise.all([
    supabase
      .from('visits')
      .update({
        last_seen_at: new Date().toISOString(),
        furthest_scene: nextFurthest,
        section_stats: nextSections,
        video_plays: nextVideoPlays,
        video_seconds: nextVideoSeconds,
        game_sessions: nextGameSessions,
      })
      .eq('id', visitId),
    insertQueuedEvents(supabase, visitId, payload.events),
  ]);

  return {
    visit_number: existing.visit_number,
    furthest_scene: nextFurthest,
    section_stats: nextSections,
    video_plays: nextVideoPlays,
    video_seconds: nextVideoSeconds,
    game_sessions: nextGameSessions,
  };
}

async function closeStaleVisits(env: Env): Promise<number> {
  const supabase = getSupabase(env);
  if (!supabase) return 0;

  const cutoffIso = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data: stale } = await supabase
    .from('visits')
    .select(
      'id, visit_number, started_at, last_seen_at, furthest_scene, section_stats, video_plays, video_seconds, game_sessions'
    )
    .eq('summary_sent', false)
    .lt('last_seen_at', cutoffIso);

  if (!stale || stale.length === 0) return 0;

  let closed = 0;
  for (const visit of stale) {
    const endedAtIso = visit.last_seen_at;
    const durationSeconds = Math.max(
      0,
      Math.round((Date.parse(endedAtIso) - Date.parse(visit.started_at)) / 1000)
    );

    const { data: claimed } = await supabase
      .from('visits')
      .update({
        ended_at: endedAtIso,
        duration_seconds: durationSeconds,
        summary_sent: true,
      })
      .eq('id', visit.id)
      .eq('summary_sent', false)
      .select('id');

    if (claimed && claimed.length > 0) {
      closed++;
      await buildAndSendVisitSummary(env, supabase, visit, endedAtIso);
    }
  }
  return closed;
}

async function requireAuth(
  request: Request,
  env: Env,
  bodyToken?: string
): Promise<SessionClaims | null> {
  if (!env.JWT_SECRET || env.JWT_SECRET === 'CHANGE_ME') return null;
  const token = extractBearerToken(request) || bodyToken || null;
  if (!token) return null;
  return verifyToken(token, env.JWT_SECRET);
}

async function handleApi(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // POST /api/open -> Login
  if (path === '/api/open' && method === 'POST') {
    const ip = getClientIp(request);
    const now = Date.now();
    if (isRateLimited(ip, now)) {
      return json({ ok: false, message: 'Please wait a minute and try again.' }, 429);
    }

    let body: { key?: unknown } = {};
    try {
      body = (await request.json()) as { key?: unknown };
    } catch {
      return json({ ok: false, message: "That didn't work, try again." }, 401);
    }

    const candidate = typeof body.key === 'string' ? body.key : '';
    const siriHash =
      env.SIRI_PASSWORD_HASH && env.SIRI_PASSWORD_HASH !== 'CHANGE_ME'
        ? env.SIRI_PASSWORD_HASH
        : DUMMY_BCRYPT_HASH;
    const ownerHash =
      env.OWNER_PASSWORD_HASH && env.OWNER_PASSWORD_HASH !== 'CHANGE_ME'
        ? env.OWNER_PASSWORD_HASH
        : DUMMY_BCRYPT_HASH;

    // Constant-time style: always run both bcrypt comparisons
    const [isSiri, isOwner] = await Promise.all([
      bcrypt.compare(candidate, siriHash),
      bcrypt.compare(candidate, ownerHash),
    ]);

    const matchedSiri = isSiri && siriHash !== DUMMY_BCRYPT_HASH;
    const matchedOwner = isOwner && ownerHash !== DUMMY_BCRYPT_HASH;

    if (!matchedSiri && !matchedOwner) {
      recordFailedAttempt(ip, now);
      return json({ ok: false, message: "That didn't work, try again." }, 401);
    }

    if (!env.JWT_SECRET || env.JWT_SECRET === 'CHANGE_ME') {
      return json({ ok: false, message: "That didn't work, try again." }, 500);
    }

    // Owner always bypasses date lock and never creates tracking records or emails
    if (matchedOwner) {
      const token = await signToken({ r: 'o' }, env.JWT_SECRET);
      return json({ ok: true, m: 'o', t: token });
    }

    // Check optional date lock for Siri
    if (env.ENABLE_DATE_LOCK === 'true') {
      const unlockMs = getUnlockTimestamp(env);
      if (now < unlockMs) {
        return json({
          ok: true,
          locked: true,
          unlockAt: new Date(unlockMs).toISOString(),
        });
      }
    }

    // Siri login: create visit row + immediately notify owner
    let visitId: string | undefined;
    let visitNumber = 1;
    const supabase = getSupabase(env);
    const nowIso = new Date(now).toISOString();

    if (supabase) {
      const { count } = await supabase
        .from('visits')
        .select('id', { count: 'exact', head: true });
      visitNumber = (count ?? 0) + 1;

      const { data: inserted } = await supabase
        .from('visits')
        .insert({
          visit_number: visitNumber,
          started_at: nowIso,
          last_seen_at: nowIso,
          furthest_scene: 'intro',
          user_agent: request.headers.get('user-agent') || null,
        })
        .select('id')
        .single();

      visitId = inserted?.id;
    }

    const token = await signToken({ r: 's', v: visitId, vn: visitNumber }, env.JWT_SECRET);

    ctx.waitUntil(
      sendOwnerEmail(env, {
        subject: `🎈 Siri opened it – visit #${visitNumber}`,
        body: `Siri has opened the website for the ${getOrdinal(
          visitNumber
        )} time at ${formatTimeIST(nowIso)} IST on ${formatDateIST(nowIso)}.`,
      })
    );

    return json({ ok: true, m: 's', t: token });
  }

  // POST /api/p -> Silent heartbeat (every 15s)
  if (path === '/api/p' && method === 'POST') {
    const claims = await requireAuth(request, env);
    if (!claims) return new Response(null, { status: 204 });
    if (claims.r !== 's' || !claims.v) return new Response(null, { status: 204 });

    const supabase = getSupabase(env);
    if (!supabase) return new Response(null, { status: 204 });

    let payload: ActivityPayload = {};
    try {
      payload = (await request.json()) as ActivityPayload;
    } catch {
      // ignore malformed body silently
    }

    ctx.waitUntil(mergeVisitActivity(supabase, claims.v, payload));
    return new Response(null, { status: 204 });
  }

  // POST /api/a -> Inactivity flush (> 1 min idle): emails timely activity digest
  if (path === '/api/a' && method === 'POST') {
    const claims = await requireAuth(request, env);
    if (!claims || claims.r !== 's' || !claims.v) return new Response(null, { status: 204 });

    const supabase = getSupabase(env);
    if (!supabase) return new Response(null, { status: 204 });

    let payload: ActivityPayload = {};
    try {
      payload = (await request.json()) as ActivityPayload;
    } catch {
      return new Response(null, { status: 204 });
    }

    ctx.waitUntil(
      (async () => {
        const merged = await mergeVisitActivity(supabase, claims.v!, payload);
        if (!merged) return;

        await supabase
          .from('visits')
          .update({ last_activity_email_at: new Date().toISOString() })
          .eq('id', claims.v!);

        const breakdown = formatActivityBreakdown(
          merged.section_stats,
          merged.video_plays,
          merged.video_seconds,
          merged.game_sessions
        );

        await sendOwnerEmail(env, {
          subject: `⏱️ Siri activity update – visit #${merged.visit_number}`,
          body:
            `Siri paused (1+ min inactivity) at ${formatTimeIST(new Date())} IST.\n` +
            `Furthest reached: ${getSceneLabel(merged.furthest_scene)}.\n\n` +
            breakdown,
        });
      })()
    );

    return new Response(null, { status: 204 });
  }

  // POST /api/x -> Session end (sendBeacon compatible: token in header or body)
  if (path === '/api/x' && method === 'POST') {
    let body: ActivityPayload & { t?: string } = {};
    try {
      const text = await request.text();
      if (text) body = JSON.parse(text) as ActivityPayload & { t?: string };
    } catch {
      return new Response(null, { status: 204 });
    }

    const claims = await requireAuth(request, env, body.t);
    if (!claims || claims.r !== 's' || !claims.v) return new Response(null, { status: 204 });

    const supabase = getSupabase(env);
    if (!supabase) return new Response(null, { status: 204 });

    const visitId = claims.v;
    ctx.waitUntil(
      (async () => {
        await mergeVisitActivity(supabase, visitId, body);

        const endedAtIso = new Date().toISOString();
        const { data: visit } = await supabase
          .from('visits')
          .select(
            'id, visit_number, started_at, furthest_scene, section_stats, video_plays, video_seconds, game_sessions, summary_sent'
          )
          .eq('id', visitId)
          .single();

        if (!visit || visit.summary_sent) return;

        const durationSeconds = Math.max(
          0,
          Math.round((Date.parse(endedAtIso) - Date.parse(visit.started_at)) / 1000)
        );

        const { data: claimed } = await supabase
          .from('visits')
          .update({
            ended_at: endedAtIso,
            duration_seconds: durationSeconds,
            summary_sent: true,
          })
          .eq('id', visitId)
          .eq('summary_sent', false)
          .select('id');

        if (claimed && claimed.length > 0) {
          await buildAndSendVisitSummary(env, supabase, visit, endedAtIso);
        }
      })()
    );

    return new Response(null, { status: 204 });
  }

  // POST /api/w -> Wish submitted
  if (path === '/api/w' && method === 'POST') {
    const claims = await requireAuth(request, env);
    if (!claims) return json({ ok: false }, 401);

    let body: { text?: unknown } = {};
    try {
      body = (await request.json()) as { text?: unknown };
    } catch {
      return json({ ok: false }, 400);
    }

    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 500) : '';
    if (!text) return json({ ok: false }, 400);

    // Owner never writes tracking or sends emails
    if (claims.r !== 's') {
      return json({ ok: true });
    }

    const supabase = getSupabase(env);
    if (supabase) {
      await supabase.from('wishes').insert({
        visit_id: claims.v ?? null,
        text,
      });
    }

    const nowIso = new Date().toISOString();
    ctx.waitUntil(
      sendOwnerEmail(env, {
        subject: '✨ Siri made a wish',
        body: `At ${formatTimeIST(nowIso)} IST on ${formatDateIST(nowIso)}, Siri wished:\n\n"${text}"`,
      })
    );

    return json({ ok: true });
  }

  // GET /api/c -> Redeemed coupon IDs
  if (path === '/api/c' && method === 'GET') {
    const claims = await requireAuth(request, env);
    if (!claims) return json({ ok: false }, 401);

    const supabase = getSupabase(env);
    if (!supabase) return json({ redeemed: [] });

    const { data } = await supabase.from('coupon_redemptions').select('coupon_id');
    return json({ redeemed: (data ?? []).map((row) => row.coupon_id) });
  }

  // POST /api/c -> Redeem a coupon (once only)
  if (path === '/api/c' && method === 'POST') {
    const claims = await requireAuth(request, env);
    if (!claims) return json({ ok: false }, 401);

    let body: { id?: unknown; title?: unknown } = {};
    try {
      body = (await request.json()) as { id?: unknown; title?: unknown };
    } catch {
      return json({ ok: false }, 400);
    }

    const couponId = typeof body.id === 'string' ? body.id.trim().slice(0, 100) : '';
    const couponTitle =
      typeof body.title === 'string' && body.title.trim() ? body.title.trim() : couponId;
    if (!couponId) return json({ ok: false }, 400);

    // Owner preview mode: succeed without persisting or emailing
    if (claims.r !== 's') {
      return json({ ok: true, id: couponId });
    }

    const supabase = getSupabase(env);
    if (supabase) {
      const { error } = await supabase.from('coupon_redemptions').insert({
        coupon_id: couponId,
        visit_id: claims.v ?? null,
      });
      if (error) {
        // Unique constraint violation -> already redeemed
        if (error.code === '23505') {
          return json({ ok: false, alreadyRedeemed: true }, 409);
        }
        return json({ ok: false }, 500);
      }
    }

    const nowIso = new Date().toISOString();
    ctx.waitUntil(
      sendOwnerEmail(env, {
        subject: `🎟️ Siri redeemed: ${couponTitle}`,
        body: `Siri redeemed "${couponTitle}" at ${formatTimeIST(nowIso)} IST on ${formatDateIST(
          nowIso
        )}.`,
      })
    );

    return json({ ok: true, id: couponId });
  }

  // POST /api/g -> Save mini-game result + duration
  if (path === '/api/g' && method === 'POST') {
    const claims = await requireAuth(request, env);
    if (!claims) return json({ ok: false }, 401);

    let body: { score?: unknown; durationSeconds?: unknown } = {};
    try {
      body = (await request.json()) as { score?: unknown; durationSeconds?: unknown };
    } catch {
      return json({ ok: false }, 400);
    }

    const score = typeof body.score === 'number' ? Math.max(0, Math.round(body.score)) : 0;
    const durationSeconds =
      typeof body.durationSeconds === 'number'
        ? Math.max(0, Math.round(body.durationSeconds))
        : 0;

    if (claims.r !== 's') return json({ ok: true });

    const supabase = getSupabase(env);
    if (supabase) {
      await supabase.from('game_results').insert({
        visit_id: claims.v ?? null,
        score,
        duration_seconds: durationSeconds,
      });
    }

    return json({ ok: true });
  }

  // POST /api/e -> Finale reached (once per visit)
  if (path === '/api/e' && method === 'POST') {
    const claims = await requireAuth(request, env);
    if (!claims || claims.r !== 's' || !claims.v) return new Response(null, { status: 204 });

    const supabase = getSupabase(env);
    if (!supabase) return new Response(null, { status: 204 });

    const { data: updated } = await supabase
      .from('visits')
      .update({ finale_notified: true, furthest_scene: 'finale' })
      .eq('id', claims.v)
      .eq('finale_notified', false)
      .select('visit_number');

    if (updated && updated.length > 0) {
      const nowIso = new Date().toISOString();
      ctx.waitUntil(
        sendOwnerEmail(env, {
          subject: 'Siri reached the finale 🎉',
          body: `Siri reached the finale on visit #${updated[0].visit_number} at ${formatTimeIST(
            nowIso
          )} IST on ${formatDateIST(nowIso)}.`,
        })
      );
    }

    return new Response(null, { status: 204 });
  }

  // GET /api/o -> Owner-only dashboard data (plain 404 for anyone else)
  if (path === '/api/o' && method === 'GET') {
    const claims = await requireAuth(request, env);
    if (!claims || claims.r !== 'o') {
      return notFound();
    }

    const supabase = getSupabase(env);
    if (!supabase) {
      return json({
        configured: false,
        visits: [],
        wishes: [],
        coupons: [],
        games: [],
      });
    }

    const [visitsRes, wishesRes, couponsRes, gamesRes, eventsRes] = await Promise.all([
      supabase.from('visits').select('*').order('started_at', { ascending: false }).limit(100),
      supabase.from('wishes').select('*').order('created_at', { ascending: false }).limit(200),
      supabase
        .from('coupon_redemptions')
        .select('*')
        .order('redeemed_at', { ascending: false })
        .limit(100),
      supabase
        .from('game_results')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('visit_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
    ]);

    return json({
      configured: true,
      visits: visitsRes.data ?? [],
      wishes: wishesRes.data ?? [],
      coupons: couponsRes.data ?? [],
      games: gamesRes.data ?? [],
      events: eventsRes.data ?? [],
    });
  }

  // GET /api/cron -> Fallback cron endpoint (protected by CRON_SECRET)
  if (path === '/api/cron' && method === 'GET') {
    const secret =
      request.headers.get('x-cron-secret') || url.searchParams.get('secret') || '';
    if (!env.CRON_SECRET || env.CRON_SECRET === 'CHANGE_ME' || secret !== env.CRON_SECRET) {
      return notFound();
    }
    const closed = await closeStaleVisits(env);
    return json({ ok: true, closed });
  }

  return notFound();
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(closeStaleVisits(env));
  },
};
