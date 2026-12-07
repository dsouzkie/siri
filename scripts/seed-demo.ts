/**
 * Seeds a demo visit (tagged is_demo = true) with a complete event set so you can preview
 * every panel of /admin before Siri opens the site.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... npx tsx scripts/seed-demo.ts
 *   (or reads .dev.vars automatically if present)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadDevVars() {
  const fp = path.resolve(process.cwd(), '.dev.vars');
  if (!fs.existsSync(fp)) return;
  for (const line of fs.readFileSync(fp, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

loadDevVars();

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_KEY;
if (!url || !key || url.includes('CHANGE_ME')) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY in .dev.vars or environment.');
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

const startMs = Date.now() - 12 * 60_000;
const at = (offsetSec: number) => new Date(startMs + offsetSec * 1000).toISOString();

const { data: visit, error } = await supabase
  .from('visits')
  .insert({
    visit_number: 999,
    started_at: at(0),
    last_seen_at: at(680),
    ended_at: at(680),
    duration_seconds: 680,
    active_seconds: 640,
    hidden_seconds: 12,
    furthest_scene: 'finale',
    screen: '1512x982',
    viewport: '1440x860',
    language: 'en-IN',
    timezone: 'Asia/Kolkata',
    device_type: 'desktop',
    browser: 'Chrome',
    end_reason: 'beacon',
    summary_sent: true,
    is_demo: true,
  })
  .select('id')
  .single();

if (error || !visit) {
  console.error('Failed to insert demo visit:', error);
  process.exit(1);
}

const events = [
  { ts: at(0), scene: 'intro', type: 'so', data: {} },
  { ts: at(2), scene: 'intro', type: 'se', data: { from: 'gate' } },
  { ts: at(5), scene: 'intro', type: 'au', data: {} },
  { ts: at(25), scene: 'intro', type: 'sa', data: { ms: 25000 } },
  { ts: at(25), scene: 'intro', type: 'sx', data: { to: 'balloons', via: 'continue' } },
  { ts: at(26), scene: 'balloons', type: 'se', data: { from: 'intro' } },
  { ts: at(30), scene: 'balloons', type: 'bp', data: { i: 1, msgId: 0, n: 1 } },
  { ts: at(34), scene: 'balloons', type: 'bp', data: { i: 2, msgId: 1, n: 2 } },
  { ts: at(39), scene: 'balloons', type: 'bp', data: { i: 3, msgId: 2, n: 3 } },
  { ts: at(44), scene: 'balloons', type: 'bp', data: { i: 4, msgId: 3, n: 4 } },
  { ts: at(48), scene: 'balloons', type: 'bp', data: { i: 5, msgId: 4, n: 5 } },
  { ts: at(48), scene: 'balloons', type: 'b5', data: { sec: 22 } },
  { ts: at(65), scene: 'balloons', type: 'sa', data: { ms: 39000 } },
  { ts: at(66), scene: 'cake', type: 'se', data: { from: 'balloons' } },
  { ts: at(70), scene: 'cake', type: 'mp', data: { status: 'granted' } },
  { ts: at(72), scene: 'cake', type: 'bm', data: { mode: 'mic' } },
  { ts: at(78), scene: 'cake', type: 'bo', data: { sec: 12, mode: 'mic' } },
  { ts: at(90), scene: 'cake', type: 'cc', data: { sec: 24 } },
  { ts: at(105), scene: 'cake', type: 'sa', data: { ms: 39000 } },
  { ts: at(110), scene: 'timeline', type: 'se', data: { from: 'cake' } },
  { ts: at(130), scene: 'timeline', type: 'to', data: { idx: 1, title: 'Coffee & chaos' } },
  { ts: at(142), scene: 'timeline', type: 'tc', data: { idx: 1, dwell: 12 } },
  { ts: at(180), scene: 'timeline', type: 'sa', data: { ms: 70000 } },
  { ts: at(185), scene: 'jokes', type: 'se', data: { from: 'timeline' } },
  { ts: at(195), scene: 'jokes', type: 'jr', data: { id: 'joke-1', sec_on_card: 6, order: 1 } },
  { ts: at(210), scene: 'jokes', type: 'jr', data: { id: 'joke-3', sec_on_card: 5, order: 2 } },
  { ts: at(235), scene: 'jokes', type: 'sa', data: { ms: 50000 } },
  { ts: at(240), scene: 'letter', type: 'se', data: { from: 'jokes' } },
  { ts: at(285), scene: 'letter', type: 'lz', data: { pct: 45 } },
  { ts: at(295), scene: 'letter', type: 'lp', data: { pct: 45 } },
  { ts: at(345), scene: 'letter', type: 'ld', data: { total_sec: 105 } },
  { ts: at(350), scene: 'letter', type: 'sa', data: { ms: 110000 } },
  { ts: at(355), scene: 'video', type: 'se', data: { from: 'letter' } },
  { ts: at(360), scene: 'video', type: 'v1', data: { pos: 0, dur: 90 } },
  { ts: at(395), scene: 'video', type: 'v2', data: { pos: 35 } },
  { ts: at(400), scene: 'video', type: 'v3', data: { from: 35, to: 20, dir: 'back' } },
  { ts: at(420), scene: 'video', type: 'v3', data: { from: 40, to: 22, dir: 'back' } },
  { ts: at(445), scene: 'video', type: 'v3', data: { from: 47, to: 25, dir: 'back' } },
  { ts: at(470), scene: 'video', type: 'vw', data: { r: [[0, 35], [20, 40], [22, 90]], dur: 90 } },
  { ts: at(490), scene: 'video', type: 'v4', data: { dur: 90 } },
  { ts: at(495), scene: 'video', type: 'v1', data: { pos: 0, dur: 90, replay: true } },
  { ts: at(540), scene: 'video', type: 'vw', data: { r: [[0, 45]], dur: 90 } },
  { ts: at(545), scene: 'video', type: 'sa', data: { ms: 190000 } },
  { ts: at(550), scene: 'wishes', type: 'se', data: { from: 'video' } },
  { ts: at(570), scene: 'wishes', type: 'ws', data: { count: 1, length: 42 } },
  { ts: at(585), scene: 'wishes', type: 'sa', data: { ms: 35000 } },
  { ts: at(590), scene: 'starmap', type: 'se', data: { from: 'wishes' } },
  { ts: at(602), scene: 'starmap', type: 'gh', data: { name: 'Orion' } },
  { ts: at(615), scene: 'starmap', type: 'sa', data: { ms: 25000 } },
  { ts: at(620), scene: 'coupons', type: 'se', data: { from: 'starmap' } },
  { ts: at(632), scene: 'coupons', type: 'cr', data: { id: 'coffee-on-me' } },
  { ts: at(645), scene: 'coupons', type: 'sa', data: { ms: 25000 } },
  { ts: at(650), scene: 'finale', type: 'se', data: { from: 'coupons' } },
  { ts: at(651), scene: 'finale', type: 'fr', data: {} },
  { ts: at(675), scene: 'finale', type: 'sa', data: { ms: 25000 } },
  { ts: at(680), scene: 'finale', type: 'sc', data: {} },
].map((ev) => ({
  visit_id: visit.id,
  client_id: crypto.randomUUID(),
  ...ev,
}));

await supabase.from('events').insert(events);
await supabase.from('wishes').insert({
  visit_id: visit.id,
  text: '[DEMO] Wishing for an unforgettable 21st year full of peace and travel!',
});
await supabase.from('game_results').insert({
  visit_id: visit.id,
  score: 42,
});

console.log('Seeded demo visit:', visit.id);
