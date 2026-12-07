import { Hono } from 'hono';
import { z } from 'zod';
import type { Env, SessionClaims } from './types';
import { extractBearer, verifySessionJwt } from './auth';
import { formatIST, getSupabase } from './helpers';
import { queueAndSendEmail } from './email';

const wishSchema = z.object({
  text: z.string().trim().min(1).max(500),
  rid: z.string().uuid().optional(),
  visit_id: z.string().uuid().optional(),
});

const couponSchema = z.object({
  id: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(160).optional(),
  rid: z.string().uuid().optional(),
  visit_id: z.string().uuid().optional(),
});

const gameSchema = z.object({
  score: z.number().int().min(0).max(10000),
  rid: z.string().uuid().optional(),
  visit_id: z.string().uuid().optional(),
});

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function requireJwt(authHeader: string | undefined, env: Env): Promise<SessionClaims | null> {
  if (!env.JWT_SECRET || env.JWT_SECRET === 'CHANGE_ME') return null;
  const token = extractBearer(authHeader);
  if (!token) return null;
  return verifySessionJwt(token, env.JWT_SECRET);
}

export function registerInteractionRoutes(app: Hono<{ Bindings: Env }>): void {
  // POST /api/w — Wish submission (private: DB + owner email only, never in events)
  app.post('/api/w', async (c) => {
    const claims = await requireJwt(c.req.header('authorization'), c.env);
    if (!claims) return c.json({ ok: false }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ ok: false }, 400);
    }

    const parsed = wishSchema.safeParse(raw);
    if (!parsed.success) return c.json({ ok: false }, 400);

    // Owner preview succeeds without DB writes or emails
    if (claims.role === 'owner') {
      return c.json({ ok: true }, 200);
    }

    const supabase = getSupabase(c.env);
    if (!supabase) return c.json({ ok: false }, 503);

    const { text, rid, visit_id } = parsed.data;
    const { data: inserted, error } = await supabase
      .from('wishes')
      .insert({
        visit_id: rid ?? visit_id ?? null,
        text,
      })
      .select('id, created_at')
      .single();

    if (error || !inserted) {
      return c.json({ ok: false }, 500);
    }

    // Only visit-start emails are sent; wishes are stored in Supabase for /admin
    void escapeHtml;
    void formatIST;
    void queueAndSendEmail;

    return c.json({ ok: true }, 200);
  });

  // GET /api/k — Redeemed coupon IDs
  app.get('/api/k', async (c) => {
    const claims = await requireJwt(c.req.header('authorization'), c.env);
    if (!claims) return c.json({ ok: false }, 401);

    const supabase = getSupabase(c.env);
    if (!supabase) return c.json({ redeemed: [] }, 200);

    try {
      const { data } = await supabase.from('coupon_redemptions').select('coupon_id');
      return c.json({ redeemed: (data ?? []).map((r) => r.coupon_id) }, 200, {
        'cache-control': 'no-store',
      });
    } catch {
      return c.json({ redeemed: [] }, 200);
    }
  });

  // POST /api/k — Redeem a coupon (once only)
  app.post('/api/k', async (c) => {
    const claims = await requireJwt(c.req.header('authorization'), c.env);
    if (!claims) return c.json({ ok: false }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ ok: false }, 400);
    }

    const parsed = couponSchema.safeParse(raw);
    if (!parsed.success) return c.json({ ok: false }, 400);

    const { id, title, rid, visit_id } = parsed.data;
    const displayTitle = title || id;

    if (claims.role === 'owner') {
      return c.json({ ok: true, id }, 200);
    }

    const supabase = getSupabase(c.env);
    if (!supabase) return c.json({ ok: false }, 503);

    const { error } = await supabase.from('coupon_redemptions').insert({
      coupon_id: id,
      visit_id: rid ?? visit_id ?? null,
    });

    if (error) {
      if (error.code === '23505') {
        return c.json({ ok: false, alreadyRedeemed: true }, 409);
      }
      return c.json({ ok: false }, 500);
    }

    void displayTitle;
    return c.json({ ok: true, id }, 200);
  });

  // POST /api/g — Save mini-game result
  app.post('/api/g', async (c) => {
    const claims = await requireJwt(c.req.header('authorization'), c.env);
    if (!claims) return c.json({ ok: false }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ ok: false }, 400);
    }

    const parsed = gameSchema.safeParse(raw);
    if (!parsed.success) return c.json({ ok: false }, 400);

    if (claims.role === 'owner') {
      return c.json({ ok: true }, 200);
    }

    const supabase = getSupabase(c.env);
    if (supabase) {
      try {
        await supabase.from('game_results').insert({
          visit_id: parsed.data.rid ?? parsed.data.visit_id ?? null,
          score: parsed.data.score,
        });
      } catch {
        // fail silently
      }
    }

    return c.json({ ok: true }, 200);
  });
}
