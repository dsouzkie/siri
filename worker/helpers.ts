import { SignJWT, jwtVerify } from 'jose';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env, SessionClaims } from './types';
import { SCENE_LABELS, SCENE_ORDER } from './types';

// Valid dummy bcrypt hash used for constant-time comparison when an env var is unset
export const DUMMY_BCRYPT_HASH =
  '$2a$10$CwTycUXWue0Thq9StjUM0uJ8dA0p.4f6l6v4P1f6yM8V3E2G1h2K.';

export function getSupabase(env: Env): SupabaseClient | null {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return null;
  if (env.SUPABASE_URL.includes('CHANGE_ME') || env.SUPABASE_SERVICE_KEY === 'CHANGE_ME') {
    return null;
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function signToken(claims: SessionClaims, secret: string): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(key);
}

export async function verifyToken(token: string, secret: string): Promise<SessionClaims | null> {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key);
    if (payload.r !== 's' && payload.r !== 'o') return null;
    return {
      r: payload.r,
      v: typeof payload.v === 'string' ? payload.v : undefined,
      vn: typeof payload.vn === 'number' ? payload.vn : undefined,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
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

export function formatTimeIST(dateInput: Date | string): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(date)
    .toUpperCase();
}

export function formatDateIST(dateInput: Date | string): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} sec`;
  return `${mins} min ${secs} sec`;
}

export function pickFurthestScene(current: string | null | undefined, candidate: string | null | undefined): string {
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

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export function notFound(): Response {
  return new Response('Not Found', {
    status: 404,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}
