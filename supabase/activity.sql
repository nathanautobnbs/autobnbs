-- The dashboard's activity feed: the bell in the header, the Activity page
-- and "Recent activity" on the Overview (components/dashboard/activity).
--
-- Run after accounts.sql. Safe to run more than once.
--
-- Rows are written by the server (lib/activity/record.ts, with the secret
-- key) at the places that already send an email or alert once, with the
-- same once-only key, and by the trigger below when a property is added or
-- removed. Hosts read their own rows and can only mark them read.

create table if not exists public.activity (
  id bigint generated always as identity primary key,
  -- The host it belongs to (the "owner").
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Not a foreign key: "Property removed" outlives the property.
  property_id uuid,
  type text not null check (type ~ '^[a-z_0-9.]{1,60}$'),
  title text not null check (char_length(title) <= 300),
  -- A dashboard path, e.g. /dashboard?section=cleaning&property=<id>.
  link text not null default '/dashboard' check (link ~ '^/' and char_length(link) <= 500),
  -- Makes each event appear once (the email's or alert's once-only key).
  key text not null check (char_length(key) <= 300),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, key)
);

create index if not exists activity_feed_idx on public.activity (user_id, created_at desc);
create index if not exists activity_unread_idx on public.activity (user_id) where read_at is null;

alter table public.activity enable row level security;
revoke all on public.activity from anon, authenticated;
grant select on public.activity to authenticated;
grant update (read_at) on public.activity to authenticated;

drop policy if exists "Hosts read their activity" on public.activity;
create policy "Hosts read their activity" on public.activity
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Hosts mark their activity read" on public.activity;
create policy "Hosts mark their activity read" on public.activity
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Property added / removed. Properties are created and deleted from the
-- browser, so the database records it.
create or replace function public.record_property_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.activity (user_id, property_id, type, title, link, key)
    values (new.user_id, new.id, 'property.added', left('Property added: ' || coalesce(nullif(new.name, ''), 'New property'), 300),
            '/dashboard/properties/' || new.id, 'property.added:' || new.id)
    on conflict (user_id, key) do nothing;
    return new;
  end if;
  -- A property removed by deleting the whole account has no one to tell.
  if exists (select 1 from auth.users where id = old.user_id) then
    insert into public.activity (user_id, property_id, type, title, link, key)
    values (old.user_id, old.id, 'property.removed', left('Property removed: ' || coalesce(nullif(old.name, ''), 'A property'), 300),
            '/dashboard?section=properties', 'property.removed:' || old.id)
    on conflict (user_id, key) do nothing;
  end if;
  return old;
end;
$$;

revoke execute on function public.record_property_activity() from public, anon, authenticated;

drop trigger if exists on_property_activity on public.properties;
create trigger on_property_activity
  after insert or delete on public.properties
  for each row execute function public.record_property_activity();
