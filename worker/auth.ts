import { SignJWT, jwtVerify } from 'jose';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env, Role, SessionClaims } from './types';

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_HASH_BITS = 256;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;

// Dummy PBKDF2 hash used so right and wrong / unconfigured checks take equal time
const DUMMY_HASH =
  'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

// In-isolate fallback when Supabase is not configured yet
const memRateLimits = new Map<string, { count: number; windowStart: number }>();

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export async function verifyPbkdf2(password: string, storedHash: string): Promise<boolean> {
  const isDummy = !storedHash || storedHash === 'CHANGE_ME' || !storedHash.startsWith('pbkdf2$');
  const effective = isDummy ? DUMMY_HASH : storedHash;
  const parts = effective.split('$');
  if (parts.length !== 4) return false;

  const iterations = Math.min(PBKDF2_ITERATIONS, Math.max(1, Number(parts[1]) || PBKDF2_ITERATIONS));
  let salt: Uint8Array;
  let expected: Uint8Array;
  try {
    salt = fromBase64(parts[2]);
    expected = fromBase64(parts[3]);
  } catch {
    return false;
  }

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBuffer = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_HASH_BITS
  );

  const actual = new Uint8Array(derivedBuffer);
  const eq = timingSafeEqual(actual, expected);
  return !isDummy && eq;
}

export async function signSessionJwt(role: Role, secret: string): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({ role })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(key);
}

export async function verifySessionJwt(
  token: string,
  secret: string
): Promise<SessionClaims | null> {
  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key);
    if (payload.role !== 'siri' && payload.role !== 'owner') return null;
    return { role: payload.role };
  } catch {
    return null;
  }
}

export function extractBearer(authHeader: string | undefined | null): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

/**
 * Hashes CF-Connecting-IP with a daily rotating salt derived from JWT_SECRET + YYYY-MM-DD.
 * Raw IP addresses are never stored or logged.
 */
export async function hashClientIp(request: Request, env: Env): Promise<string> {
  const rawIp =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const day = new Date().toISOString().slice(0, 10);
  const salt = `${env.JWT_SECRET || 'fallback'}:${day}`;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${rawIp}:${salt}`)
  );
  return toHex(new Uint8Array(digest));
}

export async function checkRateLimit(
  ipHash: string,
  supabase: SupabaseClient | null
): Promise<boolean> {
  const now = Date.now();

  if (supabase) {
    try {
      const { data } = await supabase
        .from('rate_limits')
        .select('count, window_start')
        .eq('key', ipHash)
        .maybeSingle();

      if (data) {
        const winStart = Date.parse(data.window_start);
        if (!Number.isNaN(winStart) && now - winStart < RATE_LIMIT_WINDOW_MS) {
          return data.count >= RATE_LIMIT_MAX;
        }
      }
      return false;
    } catch {
      // Fall through to in-isolate limiter on DB error
    }
  }

  const entry = memRateLimits.get(ipHash);
  if (!entry || now - entry.windowStart >= RATE_LIMIT_WINDOW_MS) {
    return false;
  }
  return entry.count >= RATE_LIMIT_MAX;
}

export async function recordRateLimitFailure(
  ipHash: string,
  supabase: SupabaseClient | null
): Promise<void> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  if (supabase) {
    try {
      const { data } = await supabase
        .from('rate_limits')
        .select('count, window_start')
        .eq('key', ipHash)
        .maybeSingle();

      const inWindow =
        data &&
        !Number.isNaN(Date.parse(data.window_start)) &&
        now - Date.parse(data.window_start) < RATE_LIMIT_WINDOW_MS;

      await supabase.from('rate_limits').upsert(
        {
          key: ipHash,
          count: inWindow ? data.count + 1 : 1,
          window_start: inWindow ? data.window_start : nowIso,
        },
        { onConflict: 'key' }
      );
      return;
    } catch {
      // Fall through to in-isolate limiter
    }
  }

  const entry = memRateLimits.get(ipHash);
  if (!entry || now - entry.windowStart >= RATE_LIMIT_WINDOW_MS) {
    memRateLimits.set(ipHash, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }
}

export function getUnlockTimestampMs(env: Env): number {
  const raw = env.UNLOCK_AT_IST || '2026-12-08T00:00:00+05:30';
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? Date.parse('2026-12-08T00:00:00+05:30') : parsed;
}
