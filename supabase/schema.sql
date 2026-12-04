-- Supabase Postgres schema for Siri's Birthday
-- Run this once in Supabase Dashboard -> SQL Editor

create extension if not exists "pgcrypto";

create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  visit_number int not null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds int,
  furthest_scene text not null default 'intro',
  user_agent text,
  section_stats jsonb not null default '{}'::jsonb,
  video_plays int not null default 0,
  video_seconds int not null default 0,
  game_sessions jsonb not null default '[]'::jsonb,
  last_activity_email_at timestamptz,
  finale_notified boolean not null default false,
  summary_sent boolean not null default false
);

create index if not exists idx_visits_open_stale
  on public.visits (summary_sent, last_seen_at)
  where summary_sent = false;

create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid references public.visits(id) on delete set null,
  text text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_wishes_visit_id on public.wishes (visit_id);

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id text not null unique,
  visit_id uuid references public.visits(id) on delete set null,
  redeemed_at timestamptz not null default now()
);

create table if not exists public.game_results (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid references public.visits(id) on delete set null,
  score int not null,
  duration_seconds int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_game_results_visit_id on public.game_results (visit_id);

-- Chronological event log: every interaction with exact timestamp (pauses, rewinds, photos, replays, etc.)
create table if not exists public.visit_events (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid references public.visits(id) on delete cascade,
  event_type text not null,
  section text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_visit_events_visit_time
  on public.visit_events (visit_id, created_at asc);

-- Enable Row Level Security on every table.
-- No public/anon policies are created, so all access is denied except through
-- the Cloudflare Worker using SUPABASE_SERVICE_KEY.
alter table public.visits enable row level security;
alter table public.wishes enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.game_results enable row level security;
alter table public.visit_events enable row level security;
