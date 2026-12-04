export interface Env {
  ASSETS: Fetcher;
  SIRI_PASSWORD_HASH?: string;
  OWNER_PASSWORD_HASH?: string;
  JWT_SECRET?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_KEY?: string;
  APPS_SCRIPT_WEBHOOK_URL?: string;
  APPS_SCRIPT_SECRET?: string;
  OWNER_EMAIL?: string;
  ENABLE_DATE_LOCK?: string;
  UNLOCK_AT_IST?: string;
  CRON_SECRET?: string;
}

export type RoleCode = 's' | 'o';

export interface SessionClaims {
  r: RoleCode;
  v?: string;
  vn?: number;
}

export const SCENE_ORDER = [
  'intro',
  'balloons',
  'cake',
  'timeline',
  'jokes',
  'letter',
  'video',
  'wishes',
  'starmap',
  'coupons',
  'finale',
] as const;

export const SCENE_LABELS: Record<string, string> = {
  intro: 'Opening',
  balloons: 'Pop the Balloons',
  cake: 'Cake & Candles',
  timeline: 'Our Story',
  jokes: 'Inside Jokes',
  letter: 'A Letter for You',
  video: 'From the Heart',
  wishes: 'Wish Jar',
  starmap: 'Our Night Sky',
  coupons: 'Birthday Coupons',
  finale: 'Happy Birthday',
};
