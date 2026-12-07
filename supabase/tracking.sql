-- Idempotent tracking migration for Supabase Postgres.
-- Safe to run multiple times; never drops tables or renames existing columns.
-- Run AFTER supabase/schema.sql in Supabase Dashboard -> SQL Editor.

alter table public.visits
  add column if not exists active_seconds int default 0,
  add column if not exists hidden_seconds int default 0,
  add column if not exists screen text,
  add column if not exists viewport text,
  add column if not exists language text,
  add column if not exists timezone text,
  add column if not exists device_type text,
  add column if not exists browser text,
  add column if not exists end_reason text,
  add column if not exists resume_count int default 0,
  add column if not exists is_demo boolean default false;

create table if not exists public.events (
  id bigint generated always as identity primary key,
  visit_id uuid not null references public.visits(id) on delete cascade,
  client_id uuid not null,
  ts timestamptz not null,
  scene text,
  type text not null,
  data jsonb not null default '{}',
  unique (visit_id, client_id)
);

create index if not exists events_visit_ts on public.events (visit_id, ts);
create index if not exists events_type on public.events (type);
alter table public.events enable row level security;

create table if not exists public.email_outbox (
  id bigint generated always as identity primary key,
  kind text not null,
  subject text not null,
  html text not null,
  text_body text not null,
  dedupe_key text unique,
  status text not null default 'pending',
  attempts int not null default 0,
  created_at timestamptz default now(),
  sent_at timestamptz
);

create index if not exists email_outbox_retry_idx
  on public.email_outbox (status, attempts, created_at)
  where status in ('pending', 'failed');
alter table public.email_outbox enable row level security;

create table if not exists public.rate_limits (
  key text primary key,
  count int not null default 0,
  window_start timestamptz not null
);
alter table public.rate_limits enable row level security;

-- Stable scene ordering lookup table for furthest-scene comparisons
create table if not exists public.scene_order (
  scene text primary key,
  rank int not null unique
);
alter table public.scene_order enable row level security;

insert into public.scene_order (scene, rank) values
  ('intro', 1),
  ('balloons', 2),
  ('cake', 3),
  ('timeline', 4),
  ('jokes', 5),
  ('letter', 6),
  ('video', 7),
  ('wishes', 8),
  ('starmap', 9),
  ('coupons', 10),
  ('finale', 11)
on conflict (scene) do update set rank = excluded.rank;

-- Derived view: per-scene active seconds and entry count per visit
create or replace view public.scene_stats as
select
  e.visit_id,
  e.scene,
  coalesce(
    round(
      sum(
        case
          when e.type = 'sa' and (e.data->>'ms') ~ '^[0-9]+(\.[0-9]+)?$'
            then (e.data->>'ms')::numeric
          else 0
        end
      ) / 1000.0
    )::int,
    0
  ) as active_seconds,
  count(*) filter (where e.type = 'se')::int as entries
from public.events e
where e.scene is not null
group by e.visit_id, e.scene;

-- Derived view: per-visit video engagement summary
create or replace view public.video_stats as
select
  e.visit_id,
  count(*) filter (where e.type = 'v1')::int as plays,
  count(*) filter (where e.type = 'v2')::int as pauses,
  count(*) filter (where e.type = 'v3' and e.data->>'dir' = 'back')::int as rewinds,
  count(*) filter (where e.type = 'v3' and e.data->>'dir' = 'fwd')::int as forward_seeks,
  coalesce(
    max(
      case
        when (e.data->>'pos') ~ '^[0-9]+(\.[0-9]+)?$'
          then (e.data->>'pos')::numeric
        when (e.data->>'to') ~ '^[0-9]+(\.[0-9]+)?$'
          then (e.data->>'to')::numeric
        else 0
      end
    )::int,
    0
  ) as max_position,
  coalesce(
    sum(
      case
        when e.type = 'vw' and jsonb_typeof(e.data->'r') = 'array' then (
          select coalesce(
            sum(
              greatest(0, ((rng->>1)::numeric - (rng->>0)::numeric + 1))
            ),
            0
          )
          from jsonb_array_elements(e.data->'r') as rng
          where jsonb_typeof(rng) = 'array' and jsonb_array_length(rng) = 2
        )
        else 0
      end
    )::int,
    0
  ) as total_watched_seconds,
  count(*) filter (where e.type = 'v4')::int as completions
from public.events e
where e.type in ('v1', 'v2', 'v3', 'v4', 'vw')
group by e.visit_id;

-- Derived view: one row per visit with joined counts
create or replace view public.visit_overview as
select
  v.id,
  v.visit_number,
  v.started_at,
  v.last_seen_at,
  v.ended_at,
  v.duration_seconds,
  v.active_seconds,
  v.hidden_seconds,
  v.furthest_scene,
  coalesce(so.rank, 1) as furthest_rank,
  v.device_type,
  v.browser,
  v.screen,
  v.end_reason,
  v.resume_count,
  v.is_demo,
  v.summary_sent,
  coalesce(w.wish_count, 0)::int as wishes_count,
  coalesce(c.coupon_count, 0)::int as coupons_count,
  g.best_score as best_game_score
from public.visits v
left join public.scene_order so on so.scene = v.furthest_scene
left join (
  select visit_id, count(*) as wish_count
  from public.wishes
  group by visit_id
) w on w.visit_id = v.id
left join (
  select visit_id, count(*) as coupon_count
  from public.coupon_redemptions
  group by visit_id
) c on c.visit_id = v.id
left join (
  select visit_id, max(score) as best_score
  from public.game_results
  group by visit_id
) g on g.visit_id = v.id;
