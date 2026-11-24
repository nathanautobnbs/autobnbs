-- Cleaning Scheduler reliability: every clean stored server-side, so the
-- hourly cron (/api/cron/cleaning) can sync calendars, keep jobs up to date,
-- email cleaners and alert hosts without the dashboard being open.
--
-- Run after accounts.sql, billing.sql and payment_reminders.sql. Safe to run
-- more than once. If you ever re-run accounts.sql, run this again after it
-- (it replaces owns_job()).
--
-- What it adds:
--   * Per-property cleaning settings on properties.
--   * cleaning_jobs: one row per clean (from an Airbnb booking or added by
--     the host), with its time overrides, cleaner, and sent/confirmed state.
--     Existing cached bookings, manual jobs and sent/done state are copied
--     in, keeping each job's id, so links already emailed keep working.
--   * cleaning_notices: each email sent (so none goes twice) and the host's
--     dashboard notices (cancelled, moved, double booking...).
--
-- Hosts can read their own rows. Changes go through the server (the API
-- routes check the host owns the property), except marking a job done and
-- dismissing a notice, which hosts can do directly.

-- ---------------------------------------------------------------------------
-- Property cleaning settings
-- ---------------------------------------------------------------------------

alter table public.properties
  add column if not exists checkout_time text not null default '10:00',
  add column if not exists checkin_time text not null default '15:00',
  add column if not exists clean_duration_minutes integer not null default 180,
  add column if not exists backup_cleaner_id uuid,
  add column if not exists booking_mode text not null default 'manual',
  add column if not exists confirm_within_hours integer not null default 12,
  add column if not exists last_sync_error text,
  add column if not exists last_sync_attempt_at timestamptz;

alter table public.properties drop constraint if exists properties_checkout_time_check;
alter table public.properties add constraint properties_checkout_time_check check (checkout_time ~ '^([01]\d|2[0-3]):[0-5]\d$');
alter table public.properties drop constraint if exists properties_checkin_time_check;
alter table public.properties add constraint properties_checkin_time_check check (checkin_time ~ '^([01]\d|2[0-3]):[0-5]\d$');
alter table public.properties drop constraint if exists properties_clean_duration_check;
alter table public.properties add constraint properties_clean_duration_check check (clean_duration_minutes between 15 and 1440);
alter table public.properties drop constraint if exists properties_booking_mode_check;
alter table public.properties add constraint properties_booking_mode_check check (booking_mode in ('manual', 'automatic'));
alter table public.properties drop constraint if exists properties_confirm_within_check;
alter table public.properties add constraint properties_confirm_within_check check (confirm_within_hours between 1 and 168);

-- The backup cleaner must be one of the same host's cleaners; deleting the
-- cleaner clears it.
alter table public.properties drop constraint if exists properties_backup_cleaner_fkey;
alter table public.properties add constraint properties_backup_cleaner_fkey
  foreign key (user_id, backup_cleaner_id) references public.cleaners (user_id, id) on delete set null (backup_cleaner_id);

-- ---------------------------------------------------------------------------
-- Cleaning jobs
-- ---------------------------------------------------------------------------

create table if not exists public.cleaning_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null,
  -- The id in cleaner links, responses and messages: "<propertyId>:<date>"
  -- for a clean from a booking (the date it was first created for: it
  -- stays the same if the booking moves), "manual:<uuid>" for one the host
  -- added.
  job_key text not null check (job_key ~ '^[\w:-]{1,120}$'),
  source text not null check (source in ('ical', 'manual')),
  -- The Airbnb booking (iCal UID) whose checkout this clean follows.
  booking_uid text check (char_length(booking_uid) <= 1000),
  date date not null,
  -- Host overrides. Null: the property's checkout time / clean duration.
  start_time text check (start_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  duration_minutes integer check (duration_minutes between 15 and 1440),
  -- Null on a booking clean: the property's default cleaner.
  cleaner_id uuid,
  note text not null default '' check (char_length(note) <= 1000),
  -- The next guest check-in after this clean, kept up to date by syncs.
  next_check_in date,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  cancelled_reason text check (cancelled_reason in ('booking_cancelled', 'host', 'merged')),
  cancelled_at timestamptz,
  -- Created within 48 hours of the clean (a last-minute booking).
  urgent boolean not null default false,
  done boolean not null default false,
  -- What was last emailed to the cleaner, to spot changes they need to hear about.
  sent_at timestamptz,
  sent_cleaner_id uuid,
  sent_date date,
  sent_start_time text,
  confirm_status text check (confirm_status in ('sent', 'confirmed', 'declined', 'no_response')),
  responded_at timestamptz,
  reminder_sent_at timestamptz,
  chat_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_key),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade,
  foreign key (user_id, cleaner_id) references public.cleaners (user_id, id) on delete set null (cleaner_id),
  foreign key (user_id, sent_cleaner_id) references public.cleaners (user_id, id) on delete set null (sent_cleaner_id)
);

-- Never two live cleans for the same property on the same day.
create unique index if not exists cleaning_jobs_one_per_day
  on public.cleaning_jobs (property_id, date) where status = 'scheduled';
create index if not exists cleaning_jobs_user_date_idx on public.cleaning_jobs (user_id, date);
create index if not exists cleaning_jobs_booking_idx on public.cleaning_jobs (property_id, booking_uid);

alter table public.cleaning_jobs enable row level security;
revoke all on public.cleaning_jobs from anon, authenticated;
grant select on public.cleaning_jobs to authenticated;
grant update (done, chat_at) on public.cleaning_jobs to authenticated;

drop policy if exists "Hosts read their cleaning jobs" on public.cleaning_jobs;
create policy "Hosts read their cleaning jobs" on public.cleaning_jobs
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Hosts mark their cleaning jobs done" on public.cleaning_jobs;
create policy "Hosts mark their cleaning jobs done" on public.cleaning_jobs
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Notices: emails sent (once each) and the host's dashboard notices
-- ---------------------------------------------------------------------------

create table if not exists public.cleaning_notices (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  job_id uuid references public.cleaning_jobs (id) on delete cascade,
  property_id uuid,
  -- e.g. job_sent, reminder, cancelled, moved, declined, no_response,
  -- unconfirmed_24h, unassigned_48h, urgent, double_booking, sync_failed.
  kind text not null check (kind ~ '^[a-z_0-9]{1,40}$'),
  -- Makes each one unique: the same kind can happen again for a new reason
  -- (a second move to another date, a new booking pair overlapping).
  ref text not null check (char_length(ref) <= 300),
  audience text not null check (audience in ('host', 'cleaner')),
  message text not null default '' check (char_length(message) <= 1000),
  -- Shown on the host's dashboard until dismissed.
  show_on_dashboard boolean not null default false,
  emailed_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, kind, ref),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade
);

create index if not exists cleaning_notices_dashboard_idx
  on public.cleaning_notices (user_id, created_at desc) where show_on_dashboard and dismissed_at is null;

alter table public.cleaning_notices enable row level security;
revoke all on public.cleaning_notices from anon, authenticated;
grant select on public.cleaning_notices to authenticated;
grant update (dismissed_at) on public.cleaning_notices to authenticated;

drop policy if exists "Hosts read their cleaning notices" on public.cleaning_notices;
create policy "Hosts read their cleaning notices" on public.cleaning_notices
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Hosts dismiss their cleaning notices" on public.cleaning_notices;
create policy "Hosts dismiss their cleaning notices" on public.cleaning_notices
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Job ownership (responses and chat messages): cleaning_jobs too
-- ---------------------------------------------------------------------------

create or replace function public.owns_job(p_job_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cleaning_jobs
    where job_key = p_job_id and user_id = (select auth.uid())
  ) or case
    when p_job_id ~* '^manual:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      exists (
        select 1 from public.manual_jobs
        where id = substr(p_job_id, 8)::uuid and user_id = (select auth.uid())
      )
    when p_job_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:' then
      exists (
        select 1 from public.properties
        where id = left(p_job_id, 36)::uuid and user_id = (select auth.uid())
      )
    else false
  end;
$$;

revoke execute on function public.owns_job(text) from public, anon;
grant execute on function public.owns_job(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Copy existing cleans in (only adds what's missing, so re-running is safe)
-- ---------------------------------------------------------------------------

-- Manual cleans, with their done/sent/chat state.
insert into public.cleaning_jobs (user_id, property_id, job_key, source, date, start_time, cleaner_id, note,
  done, sent_at, sent_cleaner_id, sent_date, sent_start_time, confirm_status, chat_at, created_at)
select m.user_id, m.property_id, 'manual:' || m.id, 'manual', m.date, m.time, m.cleaner_id, m.note,
  coalesce(s.done, false), s.sent_at, case when s.sent_at is not null then m.cleaner_id end,
  case when s.sent_at is not null then m.date end, case when s.sent_at is not null then m.time end,
  case when s.sent_at is not null then 'sent' end, s.chat_at, m.created_at
from public.manual_jobs m
left join public.job_statuses s on s.user_id = m.user_id and s.job_id = 'manual:' || m.id
where not exists (select 1 from public.cleaning_jobs j where j.user_id = m.user_id and j.job_key = 'manual:' || m.id)
  -- A manual clean on a day that already has one stays where it is (in
  -- manual_jobs) rather than break the one-per-day rule.
  and not exists (
    select 1 from public.cleaning_jobs j where j.property_id = m.property_id and j.date = m.date and j.status = 'scheduled'
  )
on conflict do nothing;

-- A clean after each cached guest booking's checkout. The first booking
-- per property and day wins (two checkouts the same day is a double booking).
insert into public.cleaning_jobs (user_id, property_id, job_key, source, booking_uid, date, next_check_in,
  done, sent_at, sent_cleaner_id, sent_date, confirm_status, chat_at)
select distinct on (b.property_id, b.end_date)
  b.user_id, b.property_id, b.property_id || ':' || b.end_date, 'ical', b.uid, b.end_date,
  (select min(n.start_date) from public.bookings n
    where n.property_id = b.property_id and n.kind = 'reserved' and n.start_date >= b.end_date and n.id <> b.id),
  coalesce(s.done, false), s.sent_at, case when s.sent_at is not null then p.default_cleaner_id end,
  case when s.sent_at is not null then b.end_date end, case when s.sent_at is not null then 'sent' end, s.chat_at
from public.bookings b
join public.properties p on p.id = b.property_id
left join public.job_statuses s on s.user_id = b.user_id and s.job_id = b.property_id || ':' || b.end_date
where b.kind = 'reserved'
  and not exists (select 1 from public.cleaning_jobs j where j.user_id = b.user_id and j.job_key = b.property_id || ':' || b.end_date)
  and not exists (
    select 1 from public.cleaning_jobs j where j.property_id = b.property_id and j.date = b.end_date and j.status = 'scheduled'
  )
order by b.property_id, b.end_date, b.id
on conflict do nothing;

-- Cleaners' existing answers to sent jobs.
update public.cleaning_jobs j
set confirm_status = case r.action when 'confirm' then 'confirmed' else 'declined' end,
    responded_at = r.responded_at
from (
  select distinct on (job_id) job_id, action, responded_at
  from public.cleaning_responses
  order by job_id, responded_at desc
) r
where r.job_id = j.job_key and j.confirm_status = 'sent';

-- ---------------------------------------------------------------------------
-- Server-side calendar sync
-- ---------------------------------------------------------------------------

-- (Redefined by booking_history.sql, which also keeps the booking history:
-- if this file is run again, run booking_history.sql after it.)
-- Swaps a property's cached bookings for a fresh sync in one transaction,
-- for the server (the hourly sync and "Sync now"), which has no host
-- session. Only the secret key (service_role) can call it.
create or replace function public.replace_bookings_for(p_user_id uuid, p_property_id uuid, p_bookings jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.bookings where property_id = p_property_id and user_id = p_user_id;
  insert into public.bookings (user_id, property_id, uid, start_date, end_date, kind)
  select p_user_id, p_property_id, b ->> 'uid', (b ->> 'start')::date, (b ->> 'end')::date, b ->> 'kind'
  from jsonb_array_elements(p_bookings) as b
  where exists (select 1 from public.properties where id = p_property_id and user_id = p_user_id);
$$;

revoke execute on function public.replace_bookings_for(uuid, uuid, jsonb) from public, anon, authenticated;
