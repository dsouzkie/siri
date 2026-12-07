export interface Env {
  ASSETS: Fetcher;
  SIRI_PASSWORD_HASH?: string;
  OWNER_PASSWORD_HASH?: string;
  JWT_SECRET?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_KEY?: string;
  RESEND_API_KEY?: string;
  OWNER_EMAIL?: string;
  FROM_EMAIL?: string;
  CRON_SECRET?: string;
  ENABLE_DATE_LOCK?: string;
  UNLOCK_AT_IST?: string;
  TRACKING_ENABLED?: string;
  EMAIL_MILESTONES?: string;
  DAILY_DIGEST?: string;
}

export type Role = 'siri' | 'owner';

export interface SessionClaims {
  role: Role;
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
