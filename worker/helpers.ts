import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from './types';
import { SCENE_LABELS, SCENE_ORDER } from './types';

export function getSupabase(env: Env): SupabaseClient | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return null;
  if (env.SUPABASE_URL.includes('CHANGE_ME') || env.SUPABASE_SERVICE_KEY === 'CHANGE_ME') {
    return null;
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function getOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatIST(
  dateInput: Date | string,
  mode: 'time' | 'date' | 'datetime' = 'time'
): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (mode === 'date') {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }
  if (mode === 'datetime') {
    return `${formatIST(date, 'time')} IST on ${formatIST(date, 'date')}`;
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  })
    .format(date)
    .toUpperCase();
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} sec`;
  return `${mins} min ${secs} sec`;
}

export function pickFurthestScene(
  current: string | null | undefined,
  candidate: string | null | undefined
): string {
  const order: readonly string[] = SCENE_ORDER;
  const curIdx = current ? order.indexOf(current) : -1;
  const candIdx = candidate ? order.indexOf(candidate) : -1;
  if (candIdx > curIdx) return order[candIdx];
  if (curIdx >= 0) return order[curIdx];
  return 'intro';
}

export function getSceneLabel(sceneKey: string | null | undefined): string {
  if (!sceneKey) return SCENE_LABELS.intro;
  return SCENE_LABELS[sceneKey] ?? sceneKey;
}
