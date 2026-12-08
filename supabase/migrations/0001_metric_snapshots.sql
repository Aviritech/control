-- aviri-control's own Supabase project. Run once in the SQL editor.
-- One row per project per UTC day, written by /api/cron/snapshot.

create table if not exists public.metric_snapshots (
  project        text        not null,
  day            date        not null,
  status         text        not null check (status in ('ok', 'unconfigured', 'error')),
  error          text,
  total_users    integer,
  new_users_30d  integer,
  tenants        integer,
  active_tenants integer,
  money_30d      numeric(20, 2),
  money_all_time numeric(20, 2),
  kpis           jsonb,
  captured_at    timestamptz not null default now(),
  primary key (project, day)
);

create index if not exists metric_snapshots_day_idx on public.metric_snapshots (day);

-- RLS on with no policies: only the service role (server-side) can read or write.
alter table public.metric_snapshots enable row level security;
