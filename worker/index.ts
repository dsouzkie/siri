import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from './types';
import { getSupabase } from './helpers';
import {
  checkRateLimit,
  getUnlockTimestampMs,
  hashClientIp,
  recordRateLimitFailure,
  signSessionJwt,
  verifyPbkdf2,
} from './auth';
import { registerTrackingRoutes, runCronTasks } from './tracking';
import { registerInteractionRoutes } from './interactions';
import { registerAdminRoutes } from './admin';

const app = new Hono<{ Bindings: Env }>();

const loginSchema = z.object({
  password: z.string().min(1).max(256),
});

// POST /api/login — PBKDF2-SHA256 constant-time verification + hashed-IP rate limit
app.post('/api/login', async (c) => {
  const env = c.env;
  const supabase = getSupabase(env);
  const ipHash = await hashClientIp(c.req.raw, env);

  if (await checkRateLimit(ipHash, supabase)) {
    return c.json(
      { ok: false, message: 'Please wait a minute and try again' },
      429,
      { 'cache-control': 'no-store' }
    );
  }

  let candidate = '';
  let validBody = false;
  try {
    const raw = await c.req.json();
    const parsed = loginSchema.safeParse(raw);
    if (parsed.success) {
      candidate = parsed.data.password;
      validBody = true;
    }
  } catch {
    validBody = false;
  }

  // Always run both PBKDF2 checks in parallel so timing stays uniform for right/wrong inputs
  const [isSiri, isOwner] = await Promise.all([
    verifyPbkdf2(candidate, env.SIRI_PASSWORD_HASH ?? ''),
    verifyPbkdf2(candidate, env.OWNER_PASSWORD_HASH ?? ''),
  ]);

  if (!validBody || (!isSiri && !isOwner)) {
    await recordRateLimitFailure(ipHash, supabase);
    if (supabase && candidate.trim()) {
      const ua = c.req.header('user-agent') || '';
      const device = /Mobi|Android.*Mobile|iPhone/i.test(ua)
        ? 'Phone'
        : /iPad|Tablet|Android(?!.*Mobile)/i.test(ua)
          ? 'Tablet'
          : 'Desktop';
      const browser = /Edg\//i.test(ua)
        ? 'Edge'
        : /Chrome\//i.test(ua)
          ? 'Chrome'
          : /Firefox\//i.test(ua)
            ? 'Firefox'
            : /Safari/i.test(ua)
              ? 'Safari'
              : 'Other';
      c.executionCtx.waitUntil(
        (async () => {
          try {
            await supabase.from('email_outbox').insert({
              kind: 'wrong_pass',
              subject: candidate.slice(0, 120),
              html: '',
              text_body: `${device} · ${browser}`,
              dedupe_key: `wrong_pass:${crypto.randomUUID()}`,
              status: 'logged',
              attempts: 0,
            });
          } catch {
            // silent
          }
        })()
      );
    }
    return c.json(
      { ok: false, message: "That didn't work, try again." },
      401,
      { 'cache-control': 'no-store' }
    );
  }

  if (!env.JWT_SECRET || env.JWT_SECRET === 'CHANGE_ME') {
    return c.json(
      { ok: false, message: "That didn't work, try again." },
      500,
      { 'cache-control': 'no-store' }
    );
  }

  const trackingEnabled = env.TRACKING_ENABLED !== 'false';

  // Owner always bypasses date lock and never initializes tracking
  if (isOwner) {
    const token = await signSessionJwt('owner', env.JWT_SECRET);
    return c.json(
      { ok: true, role: 'owner', token, trackingEnabled: false },
      200,
      { 'cache-control': 'no-store' }
    );
  }

  // Optional date lock for Siri (default false)
  if (env.ENABLE_DATE_LOCK === 'true') {
    const unlockMs = getUnlockTimestampMs(env);
    if (Date.now() < unlockMs) {
      return c.json(
        { ok: true, locked: true, unlockAt: new Date(unlockMs).toISOString() },
        200,
        { 'cache-control': 'no-store' }
      );
    }
  }

  const token = await signSessionJwt('siri', env.JWT_SECRET);
  return c.json(
    { ok: true, role: 'siri', token, trackingEnabled },
    200,
    { 'cache-control': 'no-store' }
  );
});

// Neutral tracking, interaction, admin & cron endpoints
registerTrackingRoutes(app);
registerInteractionRoutes(app);
registerAdminRoutes(app);

// Plain empty 404 for unknown /api routes (including /api/admin/* until Phase 5)
app.all('/api/*', () => new Response(null, { status: 404 }));

// Serve /video/* with full HTTP 206 Range support (required for smooth scrubbing/rewinding on mobile & desktop)
app.get('/video/*', async (c) => {
  const req = c.req.raw;
  const cache = caches.default;
  const cacheKey = new Request(c.req.url, { method: 'GET' });

  // Cloudflare's edge Cache API natively serves 206 Partial Content for Range requests on cached objects
  const cached = await cache.match(req);
  if (cached) {
    return cached;
  }

  const assetRes = await c.env.ASSETS.fetch(cacheKey);
  if (!assetRes.ok) {
    return assetRes;
  }

  const contentType = assetRes.headers.get('content-type') || 'video/mp4';
  const buf = await assetRes.arrayBuffer();
  const total = buf.byteLength;

  // Populate edge cache with the full response so subsequent Range requests are served at edge speed
  const fullHeaders = new Headers({
    'content-type': contentType,
    'content-length': String(total),
    'accept-ranges': 'bytes',
    'cache-control': 'public, max-age=604800',
  });
  c.executionCtx.waitUntil(cache.put(cacheKey, new Response(buf, { status: 200, headers: fullHeaders })));

  const rangeHeader = req.headers.get('range');
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
      if (start >= 0 && start <= end && start < total) {
        const chunk = buf.slice(start, end + 1);
        return new Response(chunk, {
          status: 206,
          headers: {
            'content-type': contentType,
            'content-range': `bytes ${start}-${end}/${total}`,
            'content-length': String(chunk.byteLength),
            'accept-ranges': 'bytes',
            'cache-control': 'public, max-age=604800',
          },
        });
      }
      return new Response(null, {
        status: 416,
        headers: { 'content-range': `bytes */${total}` },
      });
    }
  }

  return new Response(buf, { status: 200, headers: fullHeaders });
});

// Serve Vite static assets for everything else
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runCronTasks(env));
  },
};
