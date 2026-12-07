import { Hono } from 'hono';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env, SessionClaims } from './types';
import { extractBearer, verifySessionJwt } from './auth';
import { formatDuration, formatIST, getSceneLabel, getSupabase, pickFurthestScene } from './helpers';
import {
  buildFinaleEmail,
  buildMilestoneEmail,
  buildOpenedEmail,
  buildVisitSummaryEmail,
  queueAndSendEmail,
  retryOutboxEmails,
} from './email';
import { VALID_EVENT_CODES } from '../src/lib/codes';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_EVENT_DATA_BYTES = 1024;
const RESUME_WINDOW_MS = 10 * 60_000;

const startSchema = z.object({
  id: z.string().uuid().optional(),
  visit_id: z.string().uuid().optional(),
  screen: z.string().max(40).optional(),
  viewport: z.string().max(40).optional(),
  language: z.string().max(32).optional(),
  timezone: z.string().max(64).optional(),
  device_type: z.enum(['desktop', 'tablet', 'phone']).optional(),
  browser: z.string().max(64).optional(),
});

const eventItemSchema = z.object({
  cid: z.string().uuid(),
  ts: z.string().max(40),
  sc: z.string().max(32).optional(),
  ty: z.string().max(16),
  d: z.record(z.string(), z.unknown()).optional(),
});

const batchSchema = z.object({
  id: z.string().uuid().optional(),
  visit_id: z.string().uuid().optional(),
  scene: z.string().max(32).optional(),
  active_s: z.number().int().min(0).max(86400).optional(),
  hidden_s: z.number().int().min(0).max(86400).optional(),
  events: z.array(eventItemSchema).max(100).optional(),
  t: z.string().max(2048).optional(),
});

async function requireJwt(
  authHeader: string | undefined,
  env: Env,
  fallbackToken?: string
): Promise<SessionClaims | null> {
  if (!env.JWT_SECRET || env.JWT_SECRET === 'CHANGE_ME') return null;
  const token = extractBearer(authHeader) || fallbackToken || null;
  if (!token) return null;
  return verifySessionJwt(token, env.JWT_SECRET);
}

function filterValidEvents(
  visitId: string,
  items: z.infer<typeof eventItemSchema>[] | undefined
) {
  if (!items || items.length === 0) return [];
  const rows: Array<{
    visit_id: string;
    client_id: string;
    ts: string;
    scene: string | null;
    type: string;
    data: Record<string, unknown>;
  }> = [];

  for (const item of items) {
    if (!VALID_EVENT_CODES.has(item.ty)) continue;
    const data = item.d ?? {};
    if (JSON.stringify(data).length > MAX_EVENT_DATA_BYTES) continue;
    const tsIso = Number.isNaN(Date.parse(item.ts))
      ? new Date().toISOString()
      : new Date(item.ts).toISOString();
    rows.push({
      visit_id: visitId,
      client_id: item.cid,
      ts: tsIso,
      scene: item.sc ?? null,
      type: item.ty,
      data,
    });
  }
  return rows;
}

async function triggerMilestoneEmails(
  env: Env,
  supabase: SupabaseClient,
  visitId: string,
  visitNumber: number,
  rows: Array<{ type: string; ts: string }>
): Promise<void> {
  const enabled = new Set(
    (env.EMAIL_MILESTONES || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );

  for (const row of rows) {
    if (row.type === 'fr') {
      await queueAndSendEmail(env, supabase, buildFinaleEmail(visitId, visitNumber, row.ts));
    }
    const milestoneMap: Record<string, string> = {
      v1: 'video_started',
      v4: 'video_completed',
      bo: 'cake_blown',
      ld: 'letter_completed',
    };
    const m = milestoneMap[row.type];
    if (m && enabled.has(m)) {
      await queueAndSendEmail(env, supabase, buildMilestoneEmail(visitId, visitNumber, m, row.ts));
    }
  }
}

export async function closeVisitAtomically(
  _env: Env,
  supabase: SupabaseClient,
  visitId: string,
  endedAtIso: string,
  endReason: 'beacon' | 'cron' | 'timeout'
): Promise<boolean> {
  try {
    const { data: existing } = await supabase
      .from('visits')
      .select('id, started_at, summary_sent')
      .eq('id', visitId)
      .maybeSingle();

    if (!existing || existing.summary_sent) return false;

    const durationSeconds = Math.max(
      0,
      Math.round((Date.parse(endedAtIso) - Date.parse(existing.started_at)) / 1000)
    );

    const { data: claimed } = await supabase
      .from('visits')
      .update({
        summary_sent: true,
        ended_at: endedAtIso,
        duration_seconds: durationSeconds,
        end_reason: endReason,
      })
      .eq('id', visitId)
      .eq('summary_sent', false)
      .select(
        'id, visit_number, started_at, ended_at, duration_seconds, active_seconds, hidden_seconds, furthest_scene, device_type, browser, screen, language, timezone, end_reason'
      );

    if (!claimed || claimed.length === 0) return false;

    // Only visit-start emails are enabled (no visit-summary emails)
    void buildVisitSummaryEmail;
    return true;
  } catch {
    return false;
  }
}

export async function runCronTasks(env: Env): Promise<{
  closed: number;
  retried: number;
  digestSent: boolean;
}> {
  const supabase = getSupabase(env);
  if (!supabase) return { closed: 0, retried: 0, digestSent: false };

  let closed = 0;
  try {
    const cutoffIso = new Date(Date.now() - RESUME_WINDOW_MS).toISOString();
    const { data: stale } = await supabase
      .from('visits')
      .select('id, last_seen_at')
      .eq('summary_sent', false)
      .eq('is_demo', false)
      .lt('last_seen_at', cutoffIso)
      .limit(50);

    for (const row of stale ?? []) {
      const ok = await closeVisitAtomically(env, supabase, row.id, row.last_seen_at, 'cron');
      if (ok) closed++;
    }
  } catch {
    // continue to retries
  }

  const retried = await retryOutboxEmails(env, supabase);

  // Optional daily digest at 9 PM IST (15:30 UTC)
  let digestSent = false;
  if (env.DAILY_DIGEST === 'true') {
    const now = new Date();
    const utcHour = now.getUTCHours();
    const utcMin = now.getUTCMinutes();
    if (utcHour === 15 && utcMin >= 30 && utcMin < 40) {
      try {
        const istDateKey = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
        }).format(now);
        const dayStartIso = new Date(`${istDateKey}T00:00:00+05:30`).toISOString();
        const { data: todays } = await supabase
          .from('visits')
          .select('visit_number, started_at, duration_seconds, furthest_scene')
          .eq('is_demo', false)
          .gte('started_at', dayStartIso)
          .order('visit_number', { ascending: true });

        if (todays && todays.length > 0) {
          const lines = todays.map(
            (v) =>
              `• Visit #${v.visit_number}: ${formatIST(v.started_at, 'time')} IST · ${formatDuration(
                v.duration_seconds ?? 0
              )} · reached ${getSceneLabel(v.furthest_scene)}`
          );
          const textBody = `Daily digest for ${formatIST(now, 'date')}:\n\n${lines.join('\n')}`;
          const html = `<div style="font-family:Inter,Arial,sans-serif;color:#3B2A2A;padding:20px;background:#FFF9F5;border-radius:16px;"><h3>🌙 Daily Digest — ${formatIST(now, 'date')}</h3><ul>${todays
            .map(
              (v) =>
                `<li>Visit #${v.visit_number}: ${formatIST(v.started_at, 'time')} IST · ${formatDuration(
                  v.duration_seconds ?? 0
                )} · ${getSceneLabel(v.furthest_scene)}</li>`
            )
            .join('')}</ul></div>`;

          digestSent = await queueAndSendEmail(env, supabase, {
            kind: 'daily_digest',
            subject: `🌙 Siri's daily digest — ${formatIST(now, 'date')}`,
            html,
            textBody,
            dedupeKey: `digest:${istDateKey}`,
          });
        }
      } catch {
        // ignore digest errors
      }
    }
  }

  return { closed, retried, digestSent };
}

export function registerTrackingRoutes(app: Hono<{ Bindings: Env }>): void {
  // POST /api/a — start or resume a visit
  app.post('/api/a', async (c) => {
    const claims = await requireJwt(c.req.header('authorization'), c.env);
    if (!claims) return c.body(null, 401);
    if (claims.role === 'owner') return c.body(null, 204);

    let rawBody: unknown = {};
    try {
      const txt = await c.req.text();
      if (txt.length > MAX_BODY_BYTES) return c.body(null, 204);
      rawBody = txt ? JSON.parse(txt) : {};
    } catch {
      rawBody = {};
    }

    const parsed = startSchema.safeParse(rawBody);
    const body = parsed.success ? parsed.data : {};
    const nowIso = new Date().toISOString();
    const supabase = getSupabase(c.env);

    // Fail-open if DB is unconfigured/unavailable
    if (!supabase) {
      const tempId = body.id || body.visit_id || crypto.randomUUID();
      return c.json({ id: tempId, server_time: nowIso }, 200, { 'cache-control': 'no-store' });
    }

    try {
      const existingId = body.id || body.visit_id;
      if (existingId) {
        const { data: existing } = await supabase
          .from('visits')
          .select('id, last_seen_at, ended_at, summary_sent, resume_count')
          .eq('id', existingId)
          .maybeSingle();

        if (
          existing &&
          !existing.ended_at &&
          !existing.summary_sent &&
          Date.now() - Date.parse(existing.last_seen_at) <= RESUME_WINDOW_MS
        ) {
          await supabase
            .from('visits')
            .update({
              last_seen_at: nowIso,
              resume_count: (existing.resume_count ?? 0) + 1,
            })
            .eq('id', existing.id);

          return c.json({ id: existing.id, server_time: nowIso }, 200, {
            'cache-control': 'no-store',
          });
        }
      }

      const { count } = await supabase
        .from('visits')
        .select('id', { count: 'exact', head: true })
        .eq('is_demo', false);

      const visitNumber = (count ?? 0) + 1;
      const { data: inserted } = await supabase
        .from('visits')
        .insert({
          visit_number: visitNumber,
          started_at: nowIso,
          last_seen_at: nowIso,
          furthest_scene: 'intro',
          user_agent: c.req.header('user-agent') || null,
          screen: body.screen ?? null,
          viewport: body.viewport ?? null,
          language: body.language ?? null,
          timezone: body.timezone ?? null,
          device_type: body.device_type ?? null,
          browser: body.browser ?? null,
          is_demo: false,
        })
        .select('id')
        .single();

      const newId = inserted?.id ?? crypto.randomUUID();

      c.executionCtx.waitUntil(
        queueAndSendEmail(c.env, supabase, buildOpenedEmail(newId, visitNumber, nowIso))
      );

      return c.json({ id: newId, server_time: nowIso }, 200, { 'cache-control': 'no-store' });
    } catch {
      return c.json({ id: crypto.randomUUID(), server_time: nowIso }, 200, {
        'cache-control': 'no-store',
      });
    }
  });

  // POST /api/b — 15s heartbeat + batched idempotent events
  app.post('/api/b', async (c) => {
    const claims = await requireJwt(c.req.header('authorization'), c.env);
    if (!claims) return c.body(null, 401);
    if (claims.role === 'owner') return c.body(null, 204);

    let rawText = '';
    try {
      rawText = await c.req.text();
    } catch {
      return c.body(null, 204);
    }
    if (!rawText || rawText.length > MAX_BODY_BYTES) return c.body(null, 204);

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      return c.body(null, 204);
    }

    const parsed = batchSchema.safeParse(rawJson);
    if (!parsed.success) return c.body(null, 204);

    const data = parsed.data;
    const visitId = data.id || data.visit_id;
    const supabase = getSupabase(c.env);
    if (!visitId || !supabase) return c.body(null, 204);

    try {
      const { data: visit } = await supabase
        .from('visits')
        .select('id, visit_number, ended_at, summary_sent, active_seconds, hidden_seconds, furthest_scene')
        .eq('id', visitId)
        .maybeSingle();

      if (!visit) return c.body(null, 204);
      if (visit.ended_at || visit.summary_sent) {
        return c.json({ ended: true }, 200, { 'cache-control': 'no-store' });
      }

      const nextActive = Math.max(visit.active_seconds ?? 0, data.active_s ?? 0);
      const nextHidden = Math.max(visit.hidden_seconds ?? 0, data.hidden_s ?? 0);
      const nextFurthest = pickFurthestScene(visit.furthest_scene, data.scene);

      await supabase
        .from('visits')
        .update({
          last_seen_at: new Date().toISOString(),
          active_seconds: nextActive,
          hidden_seconds: nextHidden,
          furthest_scene: nextFurthest,
        })
        .eq('id', visitId);

      const rows = filterValidEvents(visitId, data.events);
      if (rows.length > 0) {
        await supabase
          .from('events')
          .upsert(rows, { onConflict: 'visit_id,client_id', ignoreDuplicates: true });
        void triggerMilestoneEmails;
      }
    } catch {
      // Fail-open: never surface errors to client
    }

    return c.body(null, 204);
  });

  // POST /api/c — sendBeacon close (accepts text/plain to avoid CORS preflight)
  app.post('/api/c', async (c) => {
    let rawText = '';
    try {
      rawText = await c.req.text();
    } catch {
      return c.body(null, 204);
    }
    if (!rawText || rawText.length > MAX_BODY_BYTES) return c.body(null, 204);

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      return c.body(null, 204);
    }

    const parsed = batchSchema.safeParse(rawJson);
    const data = parsed.success ? parsed.data : null;

    const claims = await requireJwt(c.req.header('authorization'), c.env, data?.t);
    if (!claims) return c.body(null, 401);
    if (claims.role === 'owner' || !data) return c.body(null, 204);

    const visitId = data.id || data.visit_id;
    const supabase = getSupabase(c.env);
    if (!visitId || !supabase) return c.body(null, 204);

    c.executionCtx.waitUntil(
      (async () => {
        try {
          const { data: visit } = await supabase
            .from('visits')
            .select('id, active_seconds, hidden_seconds, furthest_scene, summary_sent')
            .eq('id', visitId)
            .maybeSingle();

          if (!visit) return;

          const nextActive = Math.max(visit.active_seconds ?? 0, data.active_s ?? 0);
          const nextHidden = Math.max(visit.hidden_seconds ?? 0, data.hidden_s ?? 0);
          const nextFurthest = pickFurthestScene(visit.furthest_scene, data.scene);

          await supabase
            .from('visits')
            .update({
              last_seen_at: new Date().toISOString(),
              active_seconds: nextActive,
              hidden_seconds: nextHidden,
              furthest_scene: nextFurthest,
            })
            .eq('id', visitId);

          const rows = filterValidEvents(visitId, data.events);
          if (rows.length > 0) {
            await supabase
              .from('events')
              .upsert(rows, { onConflict: 'visit_id,client_id', ignoreDuplicates: true });
          }

          await closeVisitAtomically(c.env, supabase, visitId, new Date().toISOString(), 'beacon');
        } catch {
          // silent
        }
      })()
    );

    return c.body(null, 204);
  });

  // GET /api/cron/close-visits — manual cron run protected by Authorization: Bearer CRON_SECRET
  app.get('/api/cron/close-visits', async (c) => {
    const token = extractBearer(c.req.header('authorization'));
    if (!c.env.CRON_SECRET || c.env.CRON_SECRET === 'CHANGE_ME' || token !== c.env.CRON_SECRET) {
      return c.body(null, 404);
    }
    const result = await runCronTasks(c.env);
    return c.json({ ok: true, ...result }, 200, { 'cache-control': 'no-store' });
  });
}
