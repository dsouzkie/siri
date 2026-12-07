# For Siri 💛

A handcrafted, interactive single-page birthday website for Siri (8 December), hosted on **Cloudflare Workers with Static Assets**, backed by **Supabase Postgres**, **Resend**, and **Cloudflare R2**.

---

## 1. Editing Content (No Code Changes Needed)

Everything you need to personalize lives in `/content` and `/public`:

- **General settings, scene order, 21st-birthday toggles, star map, video & music**: edit [content/config.json](content/config.json)
  - `features.*`: toggle any 21st-birthday feature (`gateLevel21`, `introAgeFlip`, `balloons21`, `cakeNumberCandles`, `timelineAgeCounter`, `twentyOneList`, `goldenCoupon21`, `starMap21Caption`, `gameGolden21Balloon`, `finale21Fireworks`, `finaleAchievementToast`).
  - `starmap`: update `date`, `latitude`, `longitude`, `locationLabel`, and `caption`.
  - `video`: set `mode: "direct"` + `src: "https://media.yourdomain.com/video.mp4"` (Cloudflare R2 custom domain) OR `mode: "youtube"` + `youtubeId: "YOUR_UNLISTED_ID"`.
  - `audio.bgMusic`: replace `/public/audio/ambient-loop.mp3` with your soft instrumental track.
- **Handwritten Letter**: edit [content/letter.md](content/letter.md). Insert `[sparkle]` at emotional lines for floating sparkles.
- **Photo Timeline**: drop photos into `/public/photos/` and edit [content/timeline.json](content/timeline.json) (`date`, `title`, `caption`, `image`, optional `age`).
- **Inside Jokes**: edit [content/jokes.json](content/jokes.json) (supports 8–21 scratch cards).
- **Birthday Coupons**: edit [content/coupons.json](content/coupons.json) (`special: true` enables the golden 21st foil style).
- **Balloon Messages**: edit [content/balloon-messages.json](content/balloon-messages.json) (21 short notes).
- **21 Things I Love About You**: edit [content/twentyone.json](content/twentyone.json).
- **Passwords**: never store passwords in the repo. Generate PBKDF2-SHA256 hashes with:
  ```bash
  npm run hash-password
  ```
  and store only the hashes in Cloudflare secrets (`SIRI_PASSWORD_HASH`, `OWNER_PASSWORD_HASH`) or local `.dev.vars`.

---

## 2. Step-by-Step Deployment Guide (GitHub → Cloudflare)

### A. Supabase Setup
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run [supabase/schema.sql](supabase/schema.sql), then run [supabase/tracking.sql](supabase/tracking.sql). Both scripts are idempotent (safe to run twice).
3. Copy **Project URL** (`SUPABASE_URL`) and **service_role key** (`SUPABASE_SERVICE_KEY`) from **Project Settings → API**. Never expose the service key in client code.

### B. Resend Email Setup
1. Create an account at [resend.com](https://resend.com).
2. Add and verify your sending domain (DNS TXT/DKIM records), or use Resend's sandbox sender for initial testing.
3. Create an API key (`RESEND_API_KEY`) and decide `FROM_EMAIL` (e.g. `For Siri <hello@yourdomain.com>`) and `OWNER_EMAIL`.

### C. Cloudflare R2 Video Hosting (Custom Domain + Range Requests)
1. In Cloudflare Dashboard → **R2** → Create a bucket (e.g. `siri-media`) and upload your `.mp4` video.
2. In the bucket's **Settings → Custom Domains**, connect a custom subdomain (e.g. `media.yourdomain.com`) — **do not use `r2.dev`** in production.
3. Verify HTTP Range requests work (so seeking/scrubbing works smoothly in Safari & Chrome):
   ```bash
   curl -I -H "Range: bytes=0-1023" https://media.yourdomain.com/birthday-message.mp4
   ```
   Confirm the response is `206 Partial Content` with `Accept-Ranges: bytes`.
4. Put the video URL into `content/config.json` → `video.src`.

### D. Deploy Worker + Static Assets on Cloudflare
1. Push this repo to a private GitHub repository.
2. In Cloudflare Dashboard → **Workers & Pages → Create → Workers → Connect to Git**, select the repo:
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
3. Set all required secrets via Wrangler CLI (or in Cloudflare Worker Settings → Variables and Secrets):
   ```bash
   npx wrangler secret put SIRI_PASSWORD_HASH
   npx wrangler secret put OWNER_PASSWORD_HASH
   npx wrangler secret put JWT_SECRET
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_KEY
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put OWNER_EMAIL
   npx wrangler secret put FROM_EMAIL
   npx wrangler secret put CRON_SECRET
   ```
4. Confirm **Triggers → Cron Triggers** shows `*/5 * * * *` (defined in `wrangler.jsonc`). This closes stale visits, retries failed emails in `email_outbox`, and sends the optional 9 PM IST (`15:30 UTC`) daily digest when `DAILY_DIGEST="true"`.
5. *(Optional)* Attach a custom domain under **Worker Settings → Domains & Routes**.

### E. Cloudflare Stealth Checklist
In your Cloudflare zone settings for the domain, **disable** all script-injecting features:
- [ ] **Cloudflare Web Analytics** → Disabled
- [ ] **Speed → Optimization → Rocket Loader** → Disabled
- [ ] **Zaraz** → Disabled
- [ ] **Scrape Shield → Email Address Obfuscation** → Disabled

Verify the live HTML contains no injected Cloudflare scripts:
```bash
curl -s https://yourdomain.com | grep -iE "cloudflareinsights|rocket-loader|zaraz|email-decode"
```
*(Should return no output.)*

---

## 3. How to Read the Owner Dashboard (`/admin`)

1. Log in on the main site using your **owner password** (owner sessions never create visit rows, events, or emails).
2. Navigate manually to `/admin` (unlinked everywhere; returns a plain `404` for anyone who is not logged in as owner).
3. **Top bar**: shows a pulsing green **Live now** dot if Siri was active in the last 40 seconds along with her current scene; auto-refreshes every 30s.
4. **Overview cards**: total visits, total time, average visit length, furthest scene ever, wishes, coupons redeemed, best game score, and video completion %.
5. **Visits table**: click any row to inspect her per-scene active time chart, **Video Watch Coverage Heatmap** (brighter bars = most rewatched moments) + pauses + seek table (`from → to`), and chronological plain-English activity feed.
6. **Funnel / Wishes / Coupons / Game tabs**: view drop-off across scenes 1–11, most-skipped scenes, full wish texts, coupon redemptions, and game scores, plus one-click CSV export.
7. **Preview with demo data**:
   ```bash
   npx tsx scripts/seed-demo.ts
   npx tsx scripts/clear-demo.ts
   ```

---

## 4. How to Add a New Tracked Event in 3 Steps

1. **Add a short neutral code** in [src/lib/codes.ts](src/lib/codes.ts) (e.g. `MY_EVENT: 'mx'`). It is automatically added to `VALID_EVENT_CODES` on the Worker.
2. **Call `track()`** inside your scene:
   ```ts
   track(EC.MY_EVENT, { detail: 'value' }, 'sceneKey');
   ```
3. **Add one `case` line** to `decodeEvent()` in [src/components/PanelView.tsx](src/components/PanelView.tsx) so it renders in plain English in `/admin`.
