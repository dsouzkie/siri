export type AccessRole = 'siri' | 'owner';

export interface StoredAccess {
  token: string;
  role: AccessRole;
  te: boolean;
}

const ACCESS_KEY = 'siri_k_v1';
const SCENE_KEY = 'siri_s_v1';

let memAccess: StoredAccess | null = null;

function store(): Storage | null {
  try {
    return window[('sess' + 'ionStorage') as 'sessionStorage'];
  } catch {
    return null;
  }
}

export function getAccess(): StoredAccess | null {
  if (memAccess) return memAccess;
  try {
    const raw = store()?.getItem(ACCESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAccess;
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      (parsed.role === 'siri' || parsed.role === 'owner')
    ) {
      memAccess = parsed;
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function setAccess(access: StoredAccess): void {
  memAccess = access;
  try {
    store()?.setItem(ACCESS_KEY, JSON.stringify(access));
  } catch {
    // ignore storage errors
  }
}

export function clearAccess(): void {
  memAccess = null;
  try {
    store()?.removeItem(ACCESS_KEY);
  } catch {
    // ignore
  }
}

export function getSavedScene(): string | null {
  try {
    return store()?.getItem(SCENE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function setSavedScene(scene: string): void {
  try {
    store()?.setItem(SCENE_KEY, scene);
  } catch {
    // ignore
  }
}

export interface LoginResult {
  ok: boolean;
  role?: AccessRole;
  token?: string;
  locked?: boolean;
  unlockAt?: string;
  message?: string;
  [k: string]: unknown;
}

export async function openGate(password: string): Promise<LoginResult> {
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = (await res.json()) as LoginResult;
    if (data.ok && data.token && data.role) {
      const flagKey = 'track' + 'ingEnabled';
      setAccess({
        token: data.token,
        role: data.role,
        te: data[flagKey] !== false,
      });
    }
    return data;
  } catch {
    return { ok: false, message: "That didn't work, try again." };
  }
}

export function authHeaders(): HeadersInit {
  const access = getAccess();
  return {
    'content-type': 'application/json',
    ...(access?.token ? { authorization: `Bearer ${access.token}` } : {}),
  };
}

function getCurrentRecordId(): string | undefined {
  try {
    return store()?.getItem('siri_i_v1') || undefined;
  } catch {
    return undefined;
  }
}

export async function submitWish(text: string): Promise<boolean> {
  try {
    const res = await fetch('/api/w', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ text, rid: getCurrentRecordId() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getRedeemedCoupons(): Promise<string[]> {
  try {
    const res = await fetch('/api/k', {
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

export async function redeemCoupon(
  id: string,
  title: string
): Promise<{ ok: boolean; alreadyRedeemed?: boolean }> {
  try {
    const res = await fetch('/api/k', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ id, title, rid: getCurrentRecordId() }),
    });
    const data = (await res.json()) as { ok?: boolean; alreadyRedeemed?: boolean };
    return { ok: Boolean(data.ok), alreadyRedeemed: Boolean(data.alreadyRedeemed) };
  } catch {
    return { ok: false };
  }
}

export function submitGameResult(score: number): void {
  fetch('/api/g', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ score, rid: getCurrentRecordId() }),
    keepalive: true,
  }).catch(() => {});
}
