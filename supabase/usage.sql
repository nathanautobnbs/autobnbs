-- Monthly usage limits for Host Tools, counted and enforced by the server.
--
-- Run after accounts.sql. Safe to run more than once.
--
-- Hosts can read their own counts (the dashboard shows what's left) but
-- can't change them: only the server, with the secret key, calls the
-- functions below, from the API routes that do the work. Months are New
-- Zealand calendar months ('2026-10'), worked out by the server.

-- ---------------------------------------------------------------------------
-- Counters
-- ---------------------------------------------------------------------------

-- One row per host, month and metric. `used` is in whole units:
--   walkthrough  one per walkthrough video
--   ai_enhance   one per Image Refinery AI enhance
--   listing      one per Listing Optimiser section (a full optimisation
--                is five sections, so its limit is stored as 5 × the plan's)
--   emails       one per cleaning job or chat email to a cleaner
create table if not exists public.usage_counters (
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  metric text not null check (metric in ('walkthrough', 'ai_enhance', 'listing', 'emails')),
  used integer not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, month, metric)
);

alter table public.usage_counters enable row level security;
revoke all on table public.usage_counters from anon, authenticated;
grant select on table public.usage_counters to authenticated;

drop policy if exists "Users read their own usage" on public.usage_counters;
create policy "Users read their own usage" on public.usage_counters
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Takes `p_amount` units if they fit under `p_limit`, in one statement, so
-- two requests at once can't both squeeze past the limit. Returns the new
-- total, or null if it didn't fit (nothing is taken then).
create or replace function public.take_usage(
  p_user_id uuid, p_month text, p_metric text, p_amount integer, p_limit integer
)
returns integer
language sql
security definer
set search_path = ''
as $$
  insert into public.usage_counters as u (user_id, month, metric, used)
  select p_user_id, p_month, p_metric, p_amount
  where p_amount > 0 and p_amount <= p_limit
  on conflict (user_id, month, metric) do update
    set used = u.used + excluded.used, updated_at = now()
    where u.used + excluded.used <= p_limit
  returning used;
$$;

-- Gives units back when the work they were taken for failed.
create or replace function public.refund_usage(p_user_id uuid, p_month text, p_metric text, p_amount integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.usage_counters
  set used = greatest(0, used - greatest(0, p_amount)), updated_at = now()
  where user_id = p_user_id and month = p_month and metric = p_metric;
$$;

revoke execute on function public.take_usage(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.refund_usage(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.take_usage(uuid, text, text, integer, integer) to service_role;
grant execute on function public.refund_usage(uuid, text, text, integer) to service_role;

-- Walkthrough videos counted before this file (accounts.sql's
-- walkthrough_usage table, which is no longer written to).
insert into public.usage_counters (user_id, month, metric, used)
select user_id, month, 'walkthrough', used from public.walkthrough_usage where used > 0
on conflict (user_id, month, metric) do update
  set used = greatest(public.usage_counters.used, excluded.used);

-- ---------------------------------------------------------------------------
-- Walkthrough videos
-- ---------------------------------------------------------------------------

-- Every video started, with who started it and which month it was counted
-- in. The status routes use it to check a video belongs to the host asking,
-- and to give the count back (once) if the video fails.
create table if not exists public.walkthrough_jobs (
  task_id text primary key check (char_length(task_id) between 1 and 200),
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists walkthrough_jobs_user_id_idx on public.walkthrough_jobs (user_id);

alter table public.walkthrough_jobs enable row level security;
revoke all on table public.walkthrough_jobs from anon, authenticated;
grant select on table public.walkthrough_jobs to authenticated;

drop policy if exists "Users read their own walkthrough jobs" on public.walkthrough_jobs;
create policy "Users read their own walkthrough jobs" on public.walkthrough_jobs
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Records how a video finished. Only the first call for a job does
-- anything, so a failed video is refunded exactly once however many times
-- its status is checked. Returns true if this call refunded it.
create or replace function public.finish_walkthrough_job(p_task_id text, p_user_id uuid, p_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  job_month text;
begin
  if p_status not in ('succeeded', 'failed') then
    raise exception 'finish_walkthrough_job: bad status %', p_status;
  end if;

  update public.walkthrough_jobs
  set status = p_status, finished_at = now()
  where task_id = p_task_id and user_id = p_user_id and status = 'running'
  returning month into job_month;

  if job_month is not null and p_status = 'failed' then
    perform public.refund_usage(p_user_id, job_month, 'walkthrough', 1);
    return true;
  end if;
  return false;
end;
$$;

revoke execute on function public.finish_walkthrough_job(text, uuid, text) from public, anon, authenticated;
grant execute on function public.finish_walkthrough_job(text, uuid, text) to service_role;
