import { Hono } from 'hono';
import type { Env } from './types';
import { SCENE_ORDER } from './types';
import { extractBearer, verifySessionJwt } from './auth';
import { getSupabase } from './helpers';

async function requireOwner(authHeader: string | undefined, env: Env): Promise<boolean> {
  if (!env.JWT_SECRET || env.JWT_SECRET === 'CHANGE_ME') return false;
  const token = extractBearer(authHeader);
  if (!token) return false;
  const claims = await verifySessionJwt(token, env.JWT_SECRET);
  return claims?.role === 'owner';
}

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function registerAdminRoutes(app: Hono<{ Bindings: Env }>): void {
  // Guard EVERY /api/admin/* route with a plain empty 404 for non-owners
  app.use('/api/admin/*', async (c, next) => {
    const ok = await requireOwner(c.req.header('authorization'), c.env);
    if (!ok) return c.body(null, 404);
    await next();
  });

  // GET /api/admin/overview
  app.get('/api/admin/overview', async (c) => {
    const supabase = getSupabase(c.env);
    if (!supabase) {
      return c.json({
        configured: false,
        liveNow: null,
        kpis: {
          totalVisits: 0,
          totalTimeSeconds: 0,
          avgVisitSeconds: 0,
          furthestSceneEver: 'intro',
          wishesCount: 0,
          couponsCount: 0,
          bestGameScore: null,
          videoCompletionPct: 0,
        },
        funnel: [],
        sceneRanking: [],
        skipRanking: [],
        wishes: [],
        coupons: [],
        games: [],
        wrongPasswords: [],
      });
    }

    const [visitsRes, wishesRes, couponsRes, gamesRes, eventsRes, wrongPassRes] = await Promise.all([
      supabase.from('visits').select('*').order('started_at', { ascending: false }).limit(200),
      supabase.from('wishes').select('*').order('created_at', { ascending: false }).limit(200),
      supabase
        .from('coupon_redemptions')
        .select('*')
        .order('redeemed_at', { ascending: false })
        .limit(100),
      supabase.from('game_results').select('*').order('created_at', { ascending: false }).limit(100),
      supabase
        .from('events')
        .select('visit_id, scene, type, data')
        .in('type', ['se', 'sx', 'sa', 'v1', 'v4'])
        .limit(5000),
      supabase
        .from('email_outbox')
        .select('id, subject, text_body, created_at')
        .eq('kind', 'wrong_pass')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const visits = visitsRes.data ?? [];
    const wishes = wishesRes.data ?? [];
    const coupons = couponsRes.data ?? [];
    const games = gamesRes.data ?? [];
    const events = eventsRes.data ?? [];
    const wrongPasswords = (wrongPassRes.data ?? []).map((r) => ({
      id: String(r.id),
      attempt: String(r.subject ?? ''),
      device: String(r.text_body ?? ''),
      created_at: String(r.created_at ?? ''),
    }));

    const totalVisits = visits.length;
    const totalTimeSeconds = visits.reduce(
      (acc, v) => acc + (v.duration_seconds ?? v.active_seconds ?? 0),
      0
    );
    const avgVisitSeconds = totalVisits > 0 ? Math.round(totalTimeSeconds / totalVisits) : 0;

    let maxRank = -1;
    let furthestSceneEver = 'intro';
    for (const v of visits) {
      const idx = (SCENE_ORDER as readonly string[]).indexOf(v.furthest_scene);
      if (idx > maxRank) {
        maxRank = idx;
        furthestSceneEver = v.furthest_scene;
      }
    }

    const bestGameScore =
      games.length > 0 ? Math.max(...games.map((g) => Number(g.score ?? 0))) : null;

    // Live now indicator (< 40s since last_seen_at and not ended)
    const now = Date.now();
    const liveVisit = visits.find(
      (v) => !v.ended_at && now - Date.parse(v.last_seen_at) < 40_000
    );
    const liveNow = liveVisit
      ? {
          visitId: liveVisit.id,
          visitNumber: liveVisit.visit_number,
          scene: liveVisit.furthest_scene,
          lastSeenAt: liveVisit.last_seen_at,
        }
      : null;

    // Video completion % across visits that started the video
    const videoStarts = new Set(events.filter((e) => e.type === 'v1').map((e) => e.visit_id));
    const videoCompletes = new Set(events.filter((e) => e.type === 'v4').map((e) => e.visit_id));
    const videoCompletionPct =
      videoStarts.size > 0 ? Math.round((videoCompletes.size / videoStarts.size) * 100) : 0;

    // Funnel across visits (scene 1 -> 11)
    const funnel = SCENE_ORDER.map((sc, idx) => {
      const count = visits.filter(
        (v) => (SCENE_ORDER as readonly string[]).indexOf(v.furthest_scene) >= idx
      ).length;
      return { scene: sc, visits: count };
    });

    // Scene time & skip ranking
    const timeByScene = new Map<string, number>();
    const skipsByScene = new Map<string, number>();
    for (const ev of events) {
      if (!ev.scene) continue;
      if (ev.type === 'sa') {
        const ms = Number((ev.data as Record<string, unknown>)?.ms ?? 0);
        if (Number.isFinite(ms)) {
          timeByScene.set(ev.scene, (timeByScene.get(ev.scene) ?? 0) + ms / 1000);
        }
      }
      if (ev.type === 'sx' && (ev.data as Record<string, unknown>)?.via === 'skip') {
        skipsByScene.set(ev.scene, (skipsByScene.get(ev.scene) ?? 0) + 1);
      }
    }

    const sceneRanking = [...timeByScene.entries()]
      .map(([scene, seconds]) => ({ scene, seconds: Math.round(seconds) }))
      .sort((a, b) => b.seconds - a.seconds);

    const skipRanking = [...skipsByScene.entries()]
      .map(([scene, skips]) => ({ scene, skips }))
      .sort((a, b) => b.skips - a.skips);

    return c.json(
      {
        configured: true,
        liveNow,
        kpis: {
          totalVisits,
          totalTimeSeconds,
          avgVisitSeconds,
          furthestSceneEver,
          wishesCount: wishes.length,
          couponsCount: coupons.length,
          bestGameScore,
          videoCompletionPct,
        },
        funnel,
        sceneRanking,
        skipRanking,
        wishes,
        coupons,
        games,
        wrongPasswords,
      },
      200,
      { 'cache-control': 'no-store' }
    );
  });

  // GET /api/admin/visits?page=1
  app.get('/api/admin/visits', async (c) => {
    const supabase = getSupabase(c.env);
    if (!supabase) return c.json({ visits: [], page: 1, hasMore: false });

    const page = Math.max(1, Number(c.req.query('page') || 1));
    const pageSize = 25;
    const from = (page - 1) * pageSize;
    const to = from + pageSize;

    const { data } = await supabase
      .from('visits')
      .select('*')
      .order('started_at', { ascending: false })
      .range(from, to);

    const rows = data ?? [];
    return c.json(
      {
        visits: rows.slice(0, pageSize),
        page,
        hasMore: rows.length > pageSize,
      },
      200,
      { 'cache-control': 'no-store' }
    );
  });

  // GET /api/admin/visit?id=<uuid>
  app.get('/api/admin/visit', async (c) => {
    const id = c.req.query('id');
    const supabase = getSupabase(c.env);
    if (!id || !supabase) return c.body(null, 404);

    const [visitRes, eventsRes, wishesRes, couponsRes, gamesRes] = await Promise.all([
      supabase.from('visits').select('*').eq('id', id).maybeSingle(),
      supabase
        .from('events')
        .select('id, ts, scene, type, data')
        .eq('visit_id', id)
        .order('ts', { ascending: true })
        .limit(1500),
      supabase.from('wishes').select('*').eq('visit_id', id).order('created_at', { ascending: true }),
      supabase
        .from('coupon_redemptions')
        .select('*')
        .eq('visit_id', id)
        .order('redeemed_at', { ascending: true }),
      supabase
        .from('game_results')
        .select('*')
        .eq('visit_id', id)
        .order('created_at', { ascending: true }),
    ]);

    if (!visitRes.data) return c.body(null, 404);

    return c.json(
      {
        visit: visitRes.data,
        events: eventsRes.data ?? [],
        wishes: wishesRes.data ?? [],
        coupons: couponsRes.data ?? [],
        games: gamesRes.data ?? [],
      },
      200,
      { 'cache-control': 'no-store' }
    );
  });

  // GET /api/admin/events?visit_id=<uuid>&cursor=<id>
  app.get('/api/admin/events', async (c) => {
    const visitId = c.req.query('visit_id');
    const cursor = Number(c.req.query('cursor') || 0);
    const supabase = getSupabase(c.env);
    if (!visitId || !supabase) return c.json({ events: [], nextCursor: null });

    let q = supabase
      .from('events')
      .select('id, ts, scene, type, data')
      .eq('visit_id', visitId)
      .order('id', { ascending: true })
      .limit(100);

    if (cursor > 0) q = q.gt('id', cursor);
    const { data } = await q;
    const rows = data ?? [];
    const nextCursor = rows.length === 100 ? rows[rows.length - 1].id : null;
    return c.json({ events: rows, nextCursor }, 200, { 'cache-control': 'no-store' });
  });

  // GET /api/admin/export?visit_id=|all&format=csv|json
  app.get('/api/admin/export', async (c) => {
    const visitId = c.req.query('visit_id') || 'all';
    const format = c.req.query('format') === 'json' ? 'json' : 'csv';
    const supabase = getSupabase(c.env);
    if (!supabase) return c.json({ visits: [], events: [] });

    if (visitId === 'all') {
      const { data: visits } = await supabase
        .from('visits')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(500);
      const rows = visits ?? [];
      if (format === 'json') {
        return new Response(JSON.stringify(rows, null, 2), {
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': 'attachment; filename="visits.json"',
          },
        });
      }
      const cols = [
        'visit_number',
        'started_at',
        'ended_at',
        'duration_seconds',
        'active_seconds',
        'hidden_seconds',
        'furthest_scene',
        'device_type',
        'browser',
        'screen',
        'end_reason',
      ];
      const csv = [
        cols.join(','),
        ...rows.map((r) => cols.map((k) => csvEscape((r as Record<string, unknown>)[k])).join(',')),
      ].join('\n');
      return new Response(csv, {
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="visits.csv"',
        },
      });
    }

    const { data: events } = await supabase
      .from('events')
      .select('ts, scene, type, data')
      .eq('visit_id', visitId)
      .order('ts', { ascending: true })
      .limit(2000);
    const rows = events ?? [];
    if (format === 'json') {
      return new Response(JSON.stringify(rows, null, 2), {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'content-disposition': `attachment; filename="visit-${visitId}.json"`,
        },
      });
    }
    const csv = [
      'ts,scene,type,data',
      ...rows.map((r) =>
        [csvEscape(r.ts), csvEscape(r.scene), csvEscape(r.type), csvEscape(JSON.stringify(r.data))].join(
          ','
        )
      ),
    ].join('\n');
    return new Response(csv, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="visit-${visitId}.csv"`,
      },
    });
  });
}
