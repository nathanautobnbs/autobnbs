-- Host accounts for Host Tools: a profile per user, and every piece of
-- dashboard data (previously in the browser's localStorage) in tables tied
-- to the user's id.
--
-- Run cleaning_responses.sql and cleaning_messages.sql first (they create
-- the two tables this file scopes to their job's owner at the end).
--
-- Every table has Row Level Security. The browser talks to these tables
-- directly with the publishable key and the signed-in user's session, so
-- the policies are what keep each host to their own rows. user_id defaults
-- to auth.uid(), so inserts don't need to send it.
--
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 100),
  email text not null default '' check (char_length(email) <= 254),
  created_at timestamptz not null default now(),
  -- Set by the server once payments exist. Users can't change it.
  subscription_status text not null default 'none'
    check (subscription_status in ('none', 'trialing', 'active', 'past_due', 'cancelled')),
  -- How many properties the plan covers. Starts at the number chosen on
  -- the sign-up form; not enforced yet. Users can't change it.
  property_limit integer not null default 1 check (property_limit between 0 and 1000)
);

-- Proof of consent: when the user agreed to the Terms of Service and
-- Privacy Policy, and which version (TERMS_VERSION in lib/legal.ts).
-- Null until they've agreed. Users can't change these; see accept_terms.
alter table public.profiles
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists terms_version text check (char_length(terms_version) <= 40);

-- The host's phone, edited on Account settings (/dashboard/account) along
-- with their name. The app copies both to host_details ("Your details" in
-- the Cleaning Scheduler) and back, so the two stay the same.
alter table public.profiles
  add column if not exists phone text not null default '' check (char_length(phone) <= 40);

alter table public.profiles enable row level security;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
-- Only the name and phone are the user's to edit.
grant update (name, phone) on table public.profiles to authenticated;

drop policy if exists "Users read their own profile" on public.profiles;
create policy "Users read their own profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "Users update their own profile" on public.profiles;
create policy "Users update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- A profile row for every new user. Email sign-ups pass name, properties
-- and terms_version (the terms they ticked to agree to) in the sign-up
-- metadata; Google sign-ins supply full_name, and their agreement is saved
-- by /auth/callback through accept_terms below.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  wanted text := meta ->> 'properties';
  terms text := meta ->> 'terms_version';
  agreed boolean := terms ~ '^[\w.-]{1,40}$';
begin
  insert into public.profiles (id, name, email, property_limit, terms_accepted_at, terms_version)
  values (
    new.id,
    left(coalesce(nullif(trim(meta ->> 'name'), ''), nullif(trim(meta ->> 'full_name'), ''), ''), 100),
    left(coalesce(new.email, ''), 254),
    case when wanted ~ '^\d{1,3}$' then least(50, greatest(1, wanted::integer)) else 1 end,
    case when agreed then now() end,
    case when agreed then terms end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep the profile's email in step when a user changes theirs.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = left(coalesce(new.email, ''), 254) where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- Trigger functions aren't meant to be called through the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_user_email_change() from public, anon, authenticated;

-- Records that a user agreed to a version of the terms, timed by the
-- database. Only the server calls it (after Google sign-up, and when the
-- dashboard asks a host to agree to changed terms), with the version it
-- has checked against lib/legal.ts.
create or replace function public.accept_terms(p_user_id uuid, p_version text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles
  set terms_accepted_at = now(), terms_version = p_version
  where id = p_user_id;
$$;

revoke execute on function public.accept_terms(uuid, text) from public, anon, authenticated;
grant execute on function public.accept_terms(uuid, text) to service_role;

-- Users who signed up before this file was run.
insert into public.profiles (id, name, email)
select u.id,
       left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'name'), ''), nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), ''), 100),
       left(coalesce(u.email, ''), 254)
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Cleaning Scheduler
-- ---------------------------------------------------------------------------

-- The host's own contact details, shown to cleaners in job emails.
create table if not exists public.host_details (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 100),
  email text not null default '' check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 60),
  updated_at timestamptz not null default now()
);

-- profiles.phone for hosts who filled in "Your details" before it existed.
update public.profiles p
set phone = left(h.phone, 40)
from public.host_details h
where h.user_id = p.id and p.phone = '' and h.phone <> '';

create table if not exists public.cleaners (
  -- Generated in the browser (crypto.randomUUID), as before.
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  email text not null default '' check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 60),
  created_at timestamptz not null default now(),
  -- Lets other tables reference a cleaner together with its owner, so a
  -- row can only ever point at the same user's cleaner.
  unique (user_id, id)
);

create table if not exists public.properties (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  ical_url text not null default '' check (char_length(ical_url) <= 2000),
  address text not null default '' check (char_length(address) <= 200),
  -- For the cleaner, e.g. the lockbox code. Sent in job emails.
  notes text not null default '' check (char_length(notes) <= 1000),
  default_cleaner_id uuid,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, id),
  -- Deleting the cleaner clears it as the default (only that column).
  foreign key (user_id, default_cleaner_id)
    references public.cleaners (user_id, id) on delete set null (default_cleaner_id)
);

-- The cached iCal bookings for each property, replaced on every sync.
create table if not exists public.bookings (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id uuid not null,
  uid text not null check (char_length(uid) between 1 and 1000),
  start_date date not null,
  end_date date not null,
  kind text not null check (kind in ('reserved', 'blocked')),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade
);

create index if not exists bookings_property_id_idx on public.bookings (property_id);

-- Cleans the host schedules by hand (e.g. a deep clean).
create table if not exists public.manual_jobs (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id uuid not null,
  date date not null,
  time text check (time ~ '^\d{2}:\d{2}$'),
  cleaner_id uuid,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade,
  foreign key (user_id, cleaner_id) references public.cleaners (user_id, id) on delete set null (cleaner_id)
);

create index if not exists manual_jobs_property_id_idx on public.manual_jobs (property_id);

-- Done / sent / chatted state per job. Job ids are the dashboard's:
-- "<propertyId>:<checkout date>" for iCal jobs, "manual:<uuid>" for manual
-- ones. The app removes a property's or manual job's statuses when it
-- deletes them.
create table if not exists public.job_statuses (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  job_id text not null check (job_id ~ '^[\w:-]{1,120}$'),
  done boolean not null default false,
  sent_at timestamptz,
  chat_at timestamptz,
  primary key (user_id, job_id)
);

-- Swaps a property's cached bookings for a fresh sync in one transaction.
-- Runs as the caller, so RLS applies to both statements.
create or replace function public.replace_bookings(p_property_id uuid, p_bookings jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.bookings where property_id = p_property_id;
  insert into public.bookings (property_id, uid, start_date, end_date, kind)
  select p_property_id, b ->> 'uid', (b ->> 'start')::date, (b ->> 'end')::date, b ->> 'kind'
  from jsonb_array_elements(p_bookings) as b;
$$;

revoke execute on function public.replace_bookings(uuid, jsonb) from public, anon;
grant execute on function public.replace_bookings(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- AI Guest Replies
-- ---------------------------------------------------------------------------

-- Keyed by the property id as text, because the inbox also covers its
-- sample properties when the host hasn't added any of their own.
create table if not exists public.house_info (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id text not null check (char_length(property_id) between 1 and 120),
  wifi_name text not null default '' check (char_length(wifi_name) <= 500),
  wifi_password text not null default '' check (char_length(wifi_password) <= 500),
  check_in_time text not null default '' check (char_length(check_in_time) <= 5),
  check_in_steps text not null default '' check (char_length(check_in_steps) <= 10000),
  check_out_time text not null default '' check (char_length(check_out_time) <= 5),
  check_out_steps text not null default '' check (char_length(check_out_steps) <= 10000),
  parking text not null default '' check (char_length(parking) <= 10000),
  house_rules text not null default '' check (char_length(house_rules) <= 10000),
  appliances text not null default '' check (char_length(appliances) <= 10000),
  rubbish text not null default '' check (char_length(rubbish) <= 10000),
  emergency_contacts text not null default '' check (char_length(emergency_contacts) <= 10000),
  local_tips text not null default '' check (char_length(local_tips) <= 10000),
  other_notes text not null default '' check (char_length(other_notes) <= 10000),
  updated_at timestamptz,
  primary key (user_id, property_id)
);

create table if not exists public.ai_settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id text not null check (char_length(property_id) between 1 and 120),
  auto_reply boolean not null default true,
  approve_first boolean not null default false,
  tone text not null default 'friendly' check (tone in ('friendly', 'professional')),
  quiet_hours_enabled boolean not null default false,
  quiet_hours_from text not null default '22:00' check (quiet_hours_from ~ '^\d{2}:\d{2}$'),
  quiet_hours_to text not null default '07:00' check (quiet_hours_to ~ '^\d{2}:\d{2}$'),
  primary key (user_id, property_id)
);

-- ---------------------------------------------------------------------------
-- Walkthrough Builder usage
-- ---------------------------------------------------------------------------

-- Videos made per calendar month ("2026-10"), for the whole account.
-- Users can read their own rows but never write them: the server counts a
-- video (and enforces the monthly cap) in /api/walkthrough/generate, using
-- the two functions below, which only the secret key can call.
create table if not exists public.walkthrough_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  used integer not null default 0 check (used >= 0),
  primary key (user_id, month)
);

-- Takes one video from the month's allowance. Returns the new count, or
-- null if the cap was already reached.
create or replace function public.take_walkthrough_video(p_user_id uuid, p_month text, p_limit integer)
returns integer
language sql
security definer
set search_path = ''
as $$
  insert into public.walkthrough_usage as u (user_id, month, used)
  select p_user_id, p_month, 1
  where p_limit > 0
  on conflict (user_id, month) do update
    set used = u.used + 1
    where u.used < p_limit
  returning used;
$$;

-- Gives it back when the video couldn't be started after all.
create or replace function public.refund_walkthrough_video(p_user_id uuid, p_month text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.walkthrough_usage
  set used = greatest(0, used - 1)
  where user_id = p_user_id and month = p_month;
$$;

revoke execute on function public.take_walkthrough_video(uuid, text, integer) from public, anon, authenticated;
revoke execute on function public.refund_walkthrough_video(uuid, text) from public, anon, authenticated;
grant execute on function public.take_walkthrough_video(uuid, text, integer) to service_role;
grant execute on function public.refund_walkthrough_video(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Listing Optimiser
-- ---------------------------------------------------------------------------

-- The form as the host last left it.
create table if not exists public.listing_drafts (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  draft jsonb not null check (octet_length(draft::text) <= 100000),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security for the user-owned tables: each user reads and writes
-- only rows whose user_id is theirs.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'host_details', 'cleaners', 'properties', 'bookings', 'manual_jobs',
    'job_statuses', 'house_info', 'ai_settings', 'listing_drafts'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop policy if exists "Users manage their own rows" on public.%I', t);
    execute format(
      'create policy "Users manage their own rows" on public.%I for all to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end;
$$;

-- The bookings id sequence is used on insert.
grant usage on sequence public.bookings_id_seq to authenticated;

alter table public.walkthrough_usage enable row level security;
revoke all on table public.walkthrough_usage from anon, authenticated;
grant select on table public.walkthrough_usage to authenticated;
drop policy if exists "Users read their own usage" on public.walkthrough_usage;
create policy "Users read their own usage" on public.walkthrough_usage
  for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Cleaner responses and chat messages, scoped to the job's owner
-- ---------------------------------------------------------------------------

-- Whether the signed-in user owns a job: the property in an iCal job's id,
-- or the manual job, has to be theirs. Ownership is worked out from the
-- job id every time, so responses and messages (including any saved before
-- accounts existed) belong to whoever owns that property or manual job.
-- Rows for a deleted property or manual job are visible to no one.
create or replace function public.owns_job(p_job_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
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

-- Cleaners still have no login: their responses and replies are written by
-- the server with the secret key (which bypasses RLS), using the job id
-- from their signed email link. Hosts read them with their own session.

grant select on table public.cleaning_responses to authenticated;

drop policy if exists "Hosts read responses to their jobs" on public.cleaning_responses;
create policy "Hosts read responses to their jobs" on public.cleaning_responses
  for select to authenticated
  using (public.owns_job(job_id));

grant select on table public.cleaning_messages to authenticated;
grant insert (job_id, sender, name, message) on table public.cleaning_messages to authenticated;
-- Marking the cleaner's messages read is the only change a host can make.
grant update (read_at) on table public.cleaning_messages to authenticated;
grant usage on sequence public.cleaning_messages_id_seq to authenticated;

drop policy if exists "Hosts read messages on their jobs" on public.cleaning_messages;
create policy "Hosts read messages on their jobs" on public.cleaning_messages
  for select to authenticated
  using (public.owns_job(job_id));

drop policy if exists "Hosts send messages on their jobs" on public.cleaning_messages;
create policy "Hosts send messages on their jobs" on public.cleaning_messages
  for insert to authenticated
  with check (sender = 'host' and public.owns_job(job_id));

drop policy if exists "Hosts mark cleaner messages read" on public.cleaning_messages;
create policy "Hosts mark cleaner messages read" on public.cleaning_messages
  for update to authenticated
  using (sender = 'cleaner' and public.owns_job(job_id))
  with check (sender = 'cleaner' and public.owns_job(job_id));
