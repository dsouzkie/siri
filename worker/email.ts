import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from './types';
import { formatDuration, formatIST, getOrdinal, getSceneLabel } from './helpers';

export interface OutboxEmail {
  kind: string;
  subject: string;
  html: string;
  textBody: string;
  dedupeKey: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMmSs(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function sendViaResend(
  env: Env,
  subject: string,
  html: string,
  textBody: string
): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY;
  const to = env.OWNER_EMAIL;
  const from = env.FROM_EMAIL || 'For Siri <onboarding@resend.dev>';

  if (!apiKey || !to || apiKey === 'CHANGE_ME' || to.includes('CHANGE_ME')) {
    return false;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html,
        text: textBody,
      }),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function queueAndSendEmail(
  env: Env,
  supabase: SupabaseClient | null,
  mail: OutboxEmail
): Promise<boolean> {
  // Strictly send visit-start ("opened") emails only
  if (mail.kind !== 'opened') return false;

  if (!supabase) {
    return sendViaResend(env, mail.subject, mail.html, mail.textBody);
  }

  try {
    const { data: inserted, error } = await supabase
      .from('email_outbox')
      .upsert(
        {
          kind: mail.kind,
          subject: mail.subject,
          html: mail.html,
          text_body: mail.textBody,
          dedupe_key: mail.dedupeKey,
          status: 'pending',
          attempts: 0,
        },
        { onConflict: 'dedupe_key', ignoreDuplicates: true }
      )
      .select('id');

    // Duplicate dedupe_key -> already queued/sent
    if (error || !inserted || inserted.length === 0) {
      return false;
    }

    const rowId = inserted[0].id;
    const sent = await sendViaResend(env, mail.subject, mail.html, mail.textBody);

    await supabase
      .from('email_outbox')
      .update({
        status: sent ? 'sent' : 'failed',
        attempts: 1,
        sent_at: sent ? new Date().toISOString() : null,
      })
      .eq('id', rowId);

    return sent;
  } catch {
    return false;
  }
}

export async function retryOutboxEmails(
  env: Env,
  supabase: SupabaseClient | null
): Promise<number> {
  if (!supabase) return 0;
  try {
    const { data: rows } = await supabase
      .from('email_outbox')
      .select('id, subject, html, text_body, attempts')
      .eq('kind', 'opened')
      .in('status', ['pending', 'failed'])
      .lt('attempts', 5)
      .order('created_at', { ascending: true })
      .limit(20);

    if (!rows || rows.length === 0) return 0;

    let sentCount = 0;
    for (const row of rows) {
      const ok = await sendViaResend(env, row.subject, row.html, row.text_body);
      await supabase
        .from('email_outbox')
        .update({
          status: ok ? 'sent' : 'failed',
          attempts: (row.attempts ?? 0) + 1,
          sent_at: ok ? new Date().toISOString() : null,
        })
        .eq('id', row.id);
      if (ok) sentCount++;
    }
    return sentCount;
  } catch {
    return 0;
  }
}

export function buildOpenedEmail(visitId: string, visitNumber: number, startedAtIso: string): OutboxEmail {
  const timeStr = formatIST(startedAtIso, 'time');
  const dateStr = formatIST(startedAtIso, 'date');
  const ordinal = getOrdinal(visitNumber);
  const textBody = `Siri just logged in at ${timeStr} IST on ${dateStr} (${ordinal} visit).`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;color:#3B2A2A;max-width:560px;margin:0 auto;padding:20px;background:#FFF9F5;border-radius:16px;">
      <h2 style="margin:0 0 8px;">💛 Siri just logged in — ${ordinal} visit</h2>
      <p style="margin:0;line-height:1.6;">${escapeHtml(textBody)}</p>
    </div>
  `;
  return {
    kind: 'opened',
    subject: `💛 Siri just logged in at ${timeStr} IST (${ordinal} visit)`,
    html,
    textBody,
    dedupeKey: `opened:${visitId}`,
  };
}

export function buildFinaleEmail(visitId: string, visitNumber: number, atIso: string): OutboxEmail {
  const textBody = `Siri reached the finale on visit #${visitNumber} at ${formatIST(atIso, 'datetime')}.`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;color:#3B2A2A;max-width:560px;margin:0 auto;padding:20px;background:#FFF9F5;border-radius:16px;">
      <h2 style="margin:0 0 8px;">Siri reached the finale 🎉</h2>
      <p style="margin:0;line-height:1.6;">${escapeHtml(textBody)}</p>
    </div>
  `;
  return {
    kind: 'finale',
    subject: 'Siri reached the finale 🎉',
    html,
    textBody,
    dedupeKey: `finale:${visitId}`,
  };
}

export function buildMilestoneEmail(
  visitId: string,
  visitNumber: number,
  milestone: string,
  atIso: string
): OutboxEmail {
  const titles: Record<string, string> = {
    video_started: '🎬 Siri started watching your video',
    video_completed: '💛 Siri finished watching your video',
    cake_blown: '🎂 Siri blew out the candles',
    letter_completed: '✉️ Siri finished reading your letter',
  };
  const subject = titles[milestone] || `Milestone: ${milestone}`;
  const textBody = `${subject} (visit #${visitNumber} at ${formatIST(atIso, 'time')} IST).`;
  const html = `
    <div style="font-family:Inter,Arial,sans-serif;color:#3B2A2A;max-width:560px;margin:0 auto;padding:20px;background:#FFF9F5;border-radius:16px;">
      <h3 style="margin:0 0 6px;">${escapeHtml(subject)}</h3>
      <p style="margin:0;color:#6F5A5A;font-size:14px;">Visit #${visitNumber} · ${formatIST(atIso, 'datetime')}</p>
    </div>
  `;
  return {
    kind: `milestone:${milestone}`,
    subject,
    html,
    textBody,
    dedupeKey: `milestone:${milestone}:${visitId}`,
  };
}

export async function buildVisitSummaryEmail(
  supabase: SupabaseClient,
  visit: {
    id: string;
    visit_number: number;
    started_at: string;
    ended_at: string;
    duration_seconds: number;
    active_seconds?: number;
    hidden_seconds?: number;
    furthest_scene: string;
    device_type?: string | null;
    browser?: string | null;
    screen?: string | null;
    language?: string | null;
    timezone?: string | null;
    end_reason?: string | null;
  }
): Promise<OutboxEmail> {
  const [eventsRes, wishesRes, couponsRes, gamesRes] = await Promise.all([
    supabase
      .from('events')
      .select('ts, scene, type, data')
      .eq('visit_id', visit.id)
      .order('ts', { ascending: true })
      .limit(1000),
    supabase.from('wishes').select('text').eq('visit_id', visit.id),
    supabase.from('coupon_redemptions').select('coupon_id').eq('visit_id', visit.id),
    supabase.from('game_results').select('score').eq('visit_id', visit.id),
  ]);

  const events = eventsRes.data ?? [];
  const wishesCount = wishesRes.data?.length ?? 0;
  const coupons = (couponsRes.data ?? []).map((c) => c.coupon_id);
  const gameScores = (gamesRes.data ?? []).map((g) => g.score);

  // 3. Scene timeline aggregation
  const sceneMap = new Map<string, { enteredAt: string; ms: number; exitVia: string }>();
  for (const ev of events) {
    if (!ev.scene) continue;
    const entry = sceneMap.get(ev.scene) ?? { enteredAt: ev.ts, ms: 0, exitVia: '—' };
    if (ev.type === 'sa') {
      const ms = Number((ev.data as Record<string, unknown>)?.ms ?? 0);
      if (Number.isFinite(ms)) entry.ms += ms;
    }
    if (ev.type === 'sx') {
      const via = String((ev.data as Record<string, unknown>)?.via ?? '—');
      entry.exitVia = via;
    }
    sceneMap.set(ev.scene, entry);
  }

  // 4. Video metrics + per-second heatmap
  let vPlays = 0;
  let vPauses = 0;
  let vRewinds = 0;
  let vFwd = 0;
  let vCompleted = false;
  let vFullscreen = false;
  let vDuration = 0;
  const secCounts = new Map<number, number>();
  for (const ev of events) {
    const d = (ev.data ?? {}) as Record<string, unknown>;
    if (ev.type === 'v1') vPlays++;
    if (ev.type === 'v2') vPauses++;
    if (ev.type === 'v3') {
      if (d.dir === 'back') vRewinds++;
      if (d.dir === 'fwd') vFwd++;
    }
    if (ev.type === 'v4') vCompleted = true;
    if (ev.type === 'v6' && d.on) vFullscreen = true;
    if (typeof d.dur === 'number' && d.dur > vDuration) vDuration = d.dur;
    if (ev.type === 'vw' && Array.isArray(d.r)) {
      for (const rng of d.r as unknown[]) {
        if (Array.isArray(rng) && rng.length === 2) {
          const start = Math.max(0, Math.floor(Number(rng[0])));
          const end = Math.max(start, Math.floor(Number(rng[1])));
          for (let s = start; s <= end && s - start < 7200; s++) {
            secCounts.set(s, (secCounts.get(s) ?? 0) + 1);
          }
        }
      }
    }
  }
  const uniqueWatched = secCounts.size;
  let totalWatched = 0;
  let topSec = -1;
  let topCount = 0;
  for (const [s, cnt] of secCounts.entries()) {
    totalWatched += cnt;
    if (cnt > topCount) {
      topCount = cnt;
      topSec = s;
    }
  }
  const pctWatched = vDuration > 0 ? Math.min(100, Math.round((uniqueWatched / vDuration) * 100)) : 0;

  // 5. Letter
  const letterDone = events.some((e) => e.type === 'ld');
  const letterSkipEv = events.find((e) => e.type === 'le');
  const letterPauses = events.filter((e) => e.type === 'lz').length;
  const letterReplays = events.filter((e) => e.type === 'lr').length;
  const letterSpeeds = events.filter((e) => e.type === 'ls').length;
  const letterStatus = letterDone
    ? 'Completed'
    : letterSkipEv
      ? `Skipped at ${String((letterSkipEv.data as Record<string, unknown>)?.pct ?? '?')}%`
      : 'Not finished';

  // 6. Cake
  const blowOutEv = events.find((e) => e.type === 'bo');
  const blowAttempts = events.filter((e) => e.type === 'ba').length;
  const cakeCut = events.some((e) => e.type === 'cc');
  const cakeMode = String((blowOutEv?.data as Record<string, unknown>)?.mode ?? '—');
  const cakeSec = Number((blowOutEv?.data as Record<string, unknown>)?.sec ?? 0);

  // 7. Jokes, Photos, Balloons
  const jokesRevealed = events
    .filter((e) => e.type === 'jr')
    .map((e) => String((e.data as Record<string, unknown>)?.id ?? ''));
  const photosOpened = events
    .filter((e) => e.type === 'to')
    .map((e) => String((e.data as Record<string, unknown>)?.title ?? `#${String((e.data as Record<string, unknown>)?.idx ?? '')}`));
  const balloonsPopped = events.filter((e) => e.type === 'bp').length;

  const durationText = formatDuration(visit.duration_seconds);
  const endedLabel = visit.end_reason === 'beacon' ? 'tab closed' : 'timed out';
  const subject = `Siri's visit #${visit.visit_number}: ${durationText}`;

  const sceneRowsText = [...sceneMap.entries()]
    .map(([sc, info]) => {
      const mark = sc === visit.furthest_scene ? ' ★' : '';
      return `  - ${getSceneLabel(sc)}${mark}: entered ${formatIST(info.enteredAt, 'time')} IST, ${formatDuration(info.ms / 1000)}, left via ${info.exitVia}`;
    })
    .join('\n');

  const textBody = [
    `1. Opened ${formatIST(visit.started_at, 'time')} IST · Left ${formatIST(visit.ended_at, 'time')} IST · Stayed ${durationText} (active ${formatDuration(visit.active_seconds ?? 0)}, away ${formatDuration(visit.hidden_seconds ?? 0)}) · Ended by ${endedLabel}`,
    `2. Device: ${visit.device_type || '—'}, ${visit.browser || '—'}, ${visit.screen || '—'}, ${visit.language || '—'}, ${visit.timezone || '—'}`,
    `3. Scene timeline (furthest: ${getSceneLabel(visit.furthest_scene)}):\n${sceneRowsText || '  (none)'}`,
    `4. Video: ${vPlays} plays, ${vPauses} pauses, ${vRewinds} rewinds, ${vFwd} forward skips, ${pctWatched}% watched, total ${formatDuration(totalWatched)}, completed: ${vCompleted ? 'yes' : 'no'}, fullscreen: ${vFullscreen ? 'yes' : 'no'}, most-replayed: ${topSec >= 0 ? formatMmSs(topSec) : '—'}`,
    `5. Letter: ${letterStatus}, pauses: ${letterPauses}, replays: ${letterReplays}, speed changes: ${letterSpeeds}`,
    `6. Cake: mode ${cakeMode}, attempts ${blowAttempts}, time to blow ${cakeSec ? `${cakeSec}s` : '—'}, cut: ${cakeCut ? 'yes' : 'no'}`,
    `7. Jokes revealed: ${jokesRevealed.length} (${jokesRevealed.join(', ') || 'none'}) | Photos opened: ${photosOpened.length} (${photosOpened.join(', ') || 'none'}) | Balloons popped: ${balloonsPopped}`,
    `8. Wishes: ${wishesCount} | Coupons redeemed: ${coupons.join(', ') || 'none'} | Game scores: ${gameScores.join(', ') || 'none'}`,
  ].join('\n\n');

  const sceneRowsHtml = [...sceneMap.entries()]
    .map(([sc, info]) => {
      const highlight = sc === visit.furthest_scene ? 'background:#FFF1EA;font-weight:600;' : '';
      return `<tr style="${highlight}"><td style="padding:6px 8px;border-bottom:1px solid #F2DDD7;">${escapeHtml(getSceneLabel(sc))}${sc === visit.furthest_scene ? ' ★' : ''}</td><td style="padding:6px 8px;border-bottom:1px solid #F2DDD7;">${formatIST(info.enteredAt, 'time')} IST</td><td style="padding:6px 8px;border-bottom:1px solid #F2DDD7;">${formatDuration(info.ms / 1000)}</td><td style="padding:6px 8px;border-bottom:1px solid #F2DDD7;">${escapeHtml(info.exitVia)}</td></tr>`;
    })
    .join('');

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;color:#3B2A2A;max-width:640px;margin:0 auto;padding:24px;background:#FFF9F5;border-radius:16px;">
      <h2 style="margin:0 0 12px;">💛 ${escapeHtml(subject)}</h2>
      <p style="margin:0 0 12px;font-size:14px;">
        Opened <b>${formatIST(visit.started_at, 'time')} IST</b> · Left <b>${formatIST(visit.ended_at, 'time')} IST</b> ·
        Stayed <b>${durationText}</b> (active ${formatDuration(visit.active_seconds ?? 0)}, away ${formatDuration(visit.hidden_seconds ?? 0)}) ·
        Ended by <b>${endedLabel}</b>
      </p>
      <p style="margin:0 0 16px;font-size:13px;color:#6F5A5A;">
        Device: ${escapeHtml(visit.device_type || '—')} · ${escapeHtml(visit.browser || '—')} · ${escapeHtml(visit.screen || '—')} · ${escapeHtml(visit.language || '—')} · ${escapeHtml(visit.timezone || '—')}
      </p>
      <h3 style="margin:16px 0 8px;font-size:15px;">Scene Timeline</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px;background:#fff;border-radius:8px;overflow:hidden;">
        <thead><tr style="text-align:left;background:#FDECE5;"><th style="padding:6px 8px;">Scene</th><th style="padding:6px 8px;">Entered</th><th style="padding:6px 8px;">Time</th><th style="padding:6px 8px;">Left via</th></tr></thead>
        <tbody>${sceneRowsHtml || '<tr><td colspan="4" style="padding:8px;">No scenes recorded</td></tr>'}</tbody>
      </table>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:16px;background:#fff;border-radius:8px;">
        <tr><td style="padding:8px;border-bottom:1px solid #F2DDD7;width:120px;"><b>Video</b></td><td style="padding:8px;border-bottom:1px solid #F2DDD7;">${vPlays} plays, ${vPauses} pauses, ${vRewinds} rewinds, ${vFwd} fwd skips · ${pctWatched}% watched (${formatDuration(totalWatched)}) · completed: ${vCompleted ? 'yes' : 'no'} · fullscreen: ${vFullscreen ? 'yes' : 'no'} · most-replayed: ${topSec >= 0 ? formatMmSs(topSec) : '—'}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #F2DDD7;"><b>Letter</b></td><td style="padding:8px;border-bottom:1px solid #F2DDD7;">${escapeHtml(letterStatus)} · pauses: ${letterPauses} · replays: ${letterReplays} · speed changes: ${letterSpeeds}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #F2DDD7;"><b>Cake</b></td><td style="padding:8px;border-bottom:1px solid #F2DDD7;">${escapeHtml(cakeMode)} · attempts: ${blowAttempts} · time: ${cakeSec ? `${cakeSec}s` : '—'} · cut: ${cakeCut ? 'yes' : 'no'}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #F2DDD7;"><b>Interactions</b></td><td style="padding:8px;border-bottom:1px solid #F2DDD7;">Jokes: ${jokesRevealed.length} · Photos: ${photosOpened.length} · Balloons: ${balloonsPopped}</td></tr>
        <tr><td style="padding:8px;"><b>Highlights</b></td><td style="padding:8px;">Wishes: ${wishesCount} · Coupons: ${escapeHtml(coupons.join(', ') || 'none')} · Game: ${escapeHtml(gameScores.join(', ') || 'none')}</td></tr>
      </table>
    </div>
  `;

  return {
    kind: 'summary',
    subject,
    html,
    textBody,
    dedupeKey: `summary:${visit.id}`,
  };
}
