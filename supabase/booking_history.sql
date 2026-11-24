-- Booking history: every booking the calendar sync has ever seen, so
-- reports still count a stay after Airbnb drops it from the iCal feed.
--
-- Run after accounts.sql, cleaning_reliability.sql, sync_health.sql and
-- security.sql. Safe to run more than once.
--
-- `bookings` is the calendar as it is now (replaced on every sync).
-- `booking_history` keeps one row per booking (property + iCal UID):
--   listed     in the calendar at the last sync
--   cancelled  left the calendar before its check-in date
--   completed  left the calendar on or after its check-in date (Airbnb
--              drops stays once they're over), so it still counts
-- Hosts can read their own rows; only the server writes them, inside
-- replace_bookings_for (the hourly sync and "Sync now"). Kept until the
-- account is deleted (not tied to the property, so a month's stays stay
-- counted if a property is removed).

create table if not exists public.booking_history (
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null,
  uid text not null check (char_length(uid) between 1 and 1000),
  kind text not null check (kind in ('reserved', 'blocked')),
  start_date date not null,
  end_date date not null,
  status text not null default 'listed' check (status in ('listed', 'cancelled', 'completed')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  gone_at timestamptz,
  primary key (user_id, property_id, uid)
);

create index if not exists booking_history_dates_idx on public.booking_history (user_id, start_date, end_date);

alter table public.booking_history enable row level security;
revoke all on public.booking_history from anon, authenticated;
grant select on public.booking_history to authenticated;

drop policy if exists "Hosts read their own booking history" on public.booking_history;
create policy "Hosts read their own booking history" on public.booking_history
  for select to authenticated using ((select auth.uid()) = user_id);

-- As security.sql does for every table: a host with two-step verification
-- on must have entered their code.
drop policy if exists "Require two-step verification when on" on public.booking_history;
create policy "Require two-step verification when on" on public.booking_history
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- Start the history from the calendars as they are now.
insert into public.booking_history (user_id, property_id, uid, kind, start_date, end_date)
select distinct on (b.user_id, b.property_id, b.uid) b.user_id, b.property_id, b.uid, b.kind, b.start_date, b.end_date
from public.bookings b
order by b.user_id, b.property_id, b.uid, b.id desc
on conflict (user_id, property_id, uid) do nothing;

-- The server's sync (was in cleaning_reliability.sql): swaps the property's
-- cached bookings for the fresh calendar, and updates its history, in one
-- transaction. "Today" is the property's own date.
create or replace function public.replace_bookings_for(p_user_id uuid, p_property_id uuid, p_bookings jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
begin
  select (now() at time zone coalesce(p.time_zone, 'Pacific/Auckland'))::date into v_today
  from public.properties p
  where p.id = p_property_id and p.user_id = p_user_id;
  if not found then
    return;
  end if;

  delete from public.bookings where property_id = p_property_id and user_id = p_user_id;
  insert into public.bookings (user_id, property_id, uid, start_date, end_date, kind)
  select p_user_id, p_property_id, b ->> 'uid', (b ->> 'start')::date, (b ->> 'end')::date, b ->> 'kind'
  from jsonb_array_elements(p_bookings) as b;

  -- In the calendar now: listed, with its latest dates.
  insert into public.booking_history (user_id, property_id, uid, kind, start_date, end_date)
  select distinct on (b ->> 'uid') p_user_id, p_property_id, b ->> 'uid', b ->> 'kind', (b ->> 'start')::date, (b ->> 'end')::date
  from jsonb_array_elements(p_bookings) as b
  on conflict (user_id, property_id, uid) do update
    set kind = excluded.kind,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        status = 'listed',
        last_seen_at = now(),
        gone_at = null;

  -- Gone from the calendar: cancelled if it hadn't started yet, otherwise
  -- a completed stay.
  update public.booking_history h
  set status = case when h.start_date > v_today then 'cancelled' else 'completed' end,
      gone_at = now()
  where h.user_id = p_user_id
    and h.property_id = p_property_id
    and h.status = 'listed'
    and not exists (select 1 from jsonb_array_elements(p_bookings) as b where b ->> 'uid' = h.uid);
end;
$$;

revoke execute on function public.replace_bookings_for(uuid, uuid, jsonb) from public, anon, authenticated;
