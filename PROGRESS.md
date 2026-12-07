# PROGRESS.md

## Phase Status

- [x] **Phase 0**: Read-only audit complete. Baseline tagged `pre-merge`, working on branch `merge-plan`.
- [x] **Phase 1**: Foundation, Cloudflare Worker (Hono), PBKDF2-SHA256 auth, hashed-IP rate limiting, idempotent `supabase/tracking.sql`, `.dev.vars.example`, Gate UI with Level 21 touch.
- [x] **Phase 2**: Tracking backbone (`/api/a`, `/api/b`, `/api/c`, `email_outbox` + Resend, cron, `src/lib/t.ts`, `src/lib/codes.ts`).
- [x] **Phase 3**: Scene framework, ErrorBoundaries, audio manager (Howler + Web Audio SFX + auto-ducking), transitions, loading screen, unlocked-scene menu.
- [x] **Phase 4**: All 11 scenes, Balloon Pop mini game, `/api/w`, `/api/k`, `/api/g`, and all Section 12 21st-birthday additions.
- [x] **Phase 5**: Owner-only lazy `/admin` dashboard (`PanelView` + Recharts + live dot + video heatmap + funnel + CSV/JSON export) + `/api/admin/*` + `scripts/seed-demo.ts` & `scripts/clear-demo.ts`.
- [x] **Phase 6**: Polish, stealth bundle grep, live Worker QA, full `README.md` & Cloudflare/Supabase/Resend/R2 deployment guide.

## Key Decisions

- **Hosting**: Single Cloudflare Worker with Static Assets (`wrangler.jsonc`), Hono router, native `*/5 * * * *` Cron Trigger.
- **Auth**: PBKDF2-SHA256 via `crypto.subtle` (100,000 iterations, random 16-byte salt, constant-time compare + dummy check) + `jose` HS256 12h JWT.
- **Rate Limiting**: 5 wrong attempts/min keyed by daily-salted SHA-256 of `CF-Connecting-IP` in `rate_limits` (with in-isolate fallback when DB is unavailable).
- **Emails**: Resend via `fetch` inside `ctx.waitUntil()`, backed by `email_outbox` with `dedupe_key` and 5-attempt cron retries.
- **Admin Isolation**: Lazy-loaded `PanelView` chunk + Recharts never loaded for Siri; `/api/admin/*` returns plain empty `404` for non-owners.

## Known Issues

- Placeholder photos, audio loop, and video path are active until replaced in `/public` and `/content/config.json`.
- Run `supabase/schema.sql` and `supabase/tracking.sql` in your Supabase SQL Editor and add `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `RESEND_API_KEY`, `OWNER_EMAIL`, and `FROM_EMAIL` to `.dev.vars` / Cloudflare secrets to enable live DB persistence and email delivery.
