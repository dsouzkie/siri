/**
 * Deletes ONLY demo rows (visits where is_demo = true; events cascade automatically).
 * Safe to run anytime — never touches real visits.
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

const { data: demoVisits } = await supabase.from('visits').select('id').eq('is_demo', true);
const ids = (demoVisits ?? []).map((v) => v.id);

if (ids.length === 0) {
  console.log('No demo visits found.');
  process.exit(0);
}

await supabase.from('wishes').delete().in('visit_id', ids);
await supabase.from('game_results').delete().in('visit_id', ids);
await supabase.from('coupon_redemptions').delete().in('visit_id', ids);
await supabase.from('visits').delete().in('id', ids);

console.log(`Cleared ${ids.length} demo visit(s).`);
