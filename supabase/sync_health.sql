-- Launch checklist section I: integrations and data.
--
-- Run after cleaning_reliability.sql and guest_replies.sql. Safe to run
-- more than once.

-- 1. Each property's time zone (IANA name). Clean times, "today" and the
--    sync's past/future cut-off use it. Everything is in New Zealand for now.
alter table public.properties
  add column if not exists time_zone text not null default 'Pacific/Auckland';

-- 2. Calendar sync health. Failures in a row since the last good sync, and
--    when the host was told it's failing (cleared when a sync works again).
alter table public.properties
  add column if not exists sync_fail_count integer not null default 0,
  add column if not exists sync_alerted_at timestamptz;

-- Every calendar sync, per property, for 30 days (the hourly cron deletes
-- older rows). Written by the server with the secret key; hosts can read
-- their own.
create table if not exists public.calendar_syncs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  synced_at timestamptz not null default now(),
  ok boolean not null,
  -- link_invalid (bad, reset or removed link), unreachable (the calendar's
  -- site didn't answer), not_calendar (the link isn't a calendar), empty
  -- (came back empty, cleans kept), other.
  error_type text check (error_type in ('link_invalid', 'unreachable', 'not_calendar', 'empty', 'other')),
  error text check (char_length(error) <= 500),
  bookings integer
);

create index if not exists calendar_syncs_property_idx on public.calendar_syncs (property_id, synced_at desc);
create index if not exists calendar_syncs_age_idx on public.calendar_syncs (synced_at);

alter table public.calendar_syncs enable row level security;
revoke all on public.calendar_syncs from anon, authenticated;
grant select on public.calendar_syncs to authenticated;

drop policy if exists "Hosts read their calendar syncs" on public.calendar_syncs;
create policy "Hosts read their calendar syncs" on public.calendar_syncs
  for select to authenticated using (user_id = (select auth.uid()));

-- 3. Why a Hospitable link is waiting to be unlinked: 'ended' (the
--    subscription ended; cleared if they resubscribe) or 'host' (the host
--    pressed Disconnect; only cleared when it's linked again).
alter table public.hospitable_links
  add column if not exists needs_unlink_reason text check (needs_unlink_reason in ('ended', 'host'));
update public.hospitable_links set needs_unlink_reason = 'ended'
  where needs_unlink_at is not null and needs_unlink_reason is null;
