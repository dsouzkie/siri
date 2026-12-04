export type AccessMode = 's' | 'o';

export interface StoredAccess {
  t: string;
  m: AccessMode;
}

export interface SectionMetric {
  views: number;
  replays: number;
  seconds: number;
}

export interface GameRunMetric {
  started_at: string;
  duration_seconds: number;
  score: number | null;
}

export interface QueuedAction {
  type: string;
  section?: string;
  detail?: Record<string, unknown>;
  at: string;
}

export interface SyncSnapshot {
  s: string;
  sections: Record<string, SectionMetric>;
  videoPlays: number;
  videoSeconds: number;
  gameSessions: GameRunMetric[];
  events?: QueuedAction[];
}

const STORAGE_KEY = 'siri_access_v1';
const SCENE_KEY = 'siri_scene_v1';

let memoryAccess: StoredAccess | null = null;

export function getAccess(): StoredAccess | null {
  if (memoryAccess) return memoryAccess;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAccess;
    if (parsed && typeof parsed.t === 'string' && (parsed.m === 's' || parsed.m === 'o')) {
      memoryAccess = parsed;
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function setAccess(access: StoredAccess): void {
  memoryAccess = access;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(access));
  } catch {
    // ignore storage errors
  }
}

export function clearAccess(): void {
  memoryAccess = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getSavedScene(): string | null {
  try {
    return sessionStorage.getItem(SCENE_KEY);
  } catch {
    return null;
  }
}

export function setSavedScene(scene: string): void {
  try {
    sessionStorage.setItem(SCENE_KEY, scene);
  } catch {
    // ignore
  }
}

export interface LoginResult {
  ok: boolean;
  m?: AccessMode;
  t?: string;
  locked?: boolean;
  unlockAt?: string;
  message?: string;
}

export async function openGate(key: string): Promise<LoginResult> {
  try {
    const res = await fetch('/api/open', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const data = (await res.json()) as LoginResult;
    if (data.ok && data.t && data.m) {
      setAccess({ t: data.t, m: data.m });
    }
    return data;
  } catch {
    return { ok: false, message: "That didn't work, try again." };
  }
}

function authHeaders(): HeadersInit {
  const access = getAccess();
  return {
    'content-type': 'application/json',
    ...(access?.t ? { authorization: `Bearer ${access.t}` } : {}),
  };
}

export function sendPulse(snapshot: SyncSnapshot): void {
  const access = getAccess();
  if (!access || access.m !== 's') return;
  fetch('/api/p', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(snapshot),
    keepalive: true,
  }).catch(() => {});
}

export function sendIdleFlush(snapshot: SyncSnapshot): void {
  const access = getAccess();
  if (!access || access.m !== 's') return;
  fetch('/api/a', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(snapshot),
    keepalive: true,
  }).catch(() => {});
}

export function sendCloseBeacon(snapshot: SyncSnapshot): void {
  const access = getAccess();
  if (!access || access.m !== 's') return;
  const payload = JSON.stringify({ ...snapshot, t: access.t });
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/x', blob);
      return;
    }
  } catch {
    // fallback below
  }
  fetch('/api/x', {
    method: 'POST',
    headers: authHeaders(),
    body: payload,
    keepalive: true,
  }).catch(() => {});
}

export async function submitWish(text: string): Promise<boolean> {
  try {
    const res = await fetch('/api/w', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ text }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchRedeemedCoupons(): Promise<string[]> {
  try {
    const res = await fetch('/api/c', {
      method: 'GET',
      headers: authHeaders(),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { redeemed?: string[] };
    return Array.isArray(data.redeemed) ? data.redeemed : [];
  } catch {
    return [];
  }
}

export async function redeemCouponApi(
  id: string,
  title: string
): Promise<{ ok: boolean; alreadyRedeemed?: boolean }> {
  try {
    const res = await fetch('/api/c', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ id, title }),
    });
    const data = (await res.json()) as { ok?: boolean; alreadyRedeemed?: boolean };
    return { ok: Boolean(data.ok), alreadyRedeemed: Boolean(data.alreadyRedeemed) };
  } catch {
    return { ok: false };
  }
}

export function submitGameScore(score: number, durationSeconds: number): void {
  fetch('/api/g', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ score, durationSeconds }),
    keepalive: true,
  }).catch(() => {});
}

export function notifyFinale(): void {
  const access = getAccess();
  if (!access || access.m !== 's') return;
  fetch('/api/e', {
    method: 'POST',
    headers: authHeaders(),
    keepalive: true,
  }).catch(() => {});
}

export interface OwnerDashboardData {
  configured: boolean;
  visits: Array<{
    id: string;
    visit_number: number;
    started_at: string;
    last_seen_at: string;
    ended_at: string | null;
    duration_seconds: number | null;
    furthest_scene: string;
    section_stats?: Record<string, SectionMetric>;
    video_plays?: number;
    video_seconds?: number;
    game_sessions?: GameRunMetric[];
    summary_sent: boolean;
  }>;
  wishes: Array<{
    id: string;
    visit_id: string | null;
    text: string;
    created_at: string;
  }>;
  coupons: Array<{
    id: string;
    coupon_id: string;
    visit_id: string | null;
    redeemed_at: string;
  }>;
  games: Array<{
    id: string;
    visit_id: string | null;
    score: number;
    duration_seconds?: number;
    created_at: string;
  }>;
  events: Array<{
    id: string;
    visit_id: string | null;
    event_type: string;
    section: string | null;
    detail: Record<string, unknown>;
    created_at: string;
  }>;
}

export async function fetchOwnerData(): Promise<OwnerDashboardData | null> {
  try {
    const res = await fetch('/api/o', {
      method: 'GET',
      headers: authHeaders(),
    });
    if (!res.ok) return null;
    return (await res.json()) as OwnerDashboardData;
  } catch {
    return null;
  }
}
