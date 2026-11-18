-- Launch checklist section J: security and privacy.
--
-- Run after every other file in LAUNCH_CHECKLIST.md (it adds a rule to every
-- table that has row level security). Safe to run more than once, and again
-- after adding a new table.

-- 1. Data retention (lib/retention.ts): when a host's access ended. The
--    daily cleanup deletes the account 30 days later unless they resubscribe
--    (the Stripe sync clears it then). Accounts already ended when this runs
--    get the full 30 days from now.
alter table public.profiles add column if not exists access_ended_at timestamptz;
update public.profiles set access_ended_at = now()
  where access_ended_at is null and subscription_status in ('cancelled', 'unpaid');
create index if not exists profiles_access_ended_idx on public.profiles (access_ended_at) where access_ended_at is not null;

-- 2. Two-step verification (lib/supabase/mfa.ts). A host who has turned it
--    on must have passed their code this session (aal2) to read or change
--    anything; one who hasn't turned it on is unaffected. The app checks
--    this too (middleware, lib/supabase/server.ts); this rule stops a
--    password-only session calling the database directly.
create or replace function public.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      );
$$;
revoke all on function public.mfa_satisfied() from public;
grant execute on function public.mfa_satisfied() to authenticated;

-- A restrictive policy on every table in public with row level security on
-- (it narrows the existing policies, it doesn't grant anything).
do $$
declare t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    execute format('drop policy if exists "Require two-step verification when on" on public.%I', t.relname);
    execute format(
      'create policy "Require two-step verification when on" on public.%I as restrictive for all to authenticated '
      'using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()))',
      t.relname
    );
  end loop;
end $$;

-- The same for stored photos and videos.
drop policy if exists "Require two-step verification when on" on storage.objects;
create policy "Require two-step verification when on" on storage.objects
  as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
