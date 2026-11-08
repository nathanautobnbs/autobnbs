-- Support requests sent from the dashboard ("Contact support").
--
-- Run after accounts.sql. Safe to run more than once.
--
-- The email to contact@autobnbs.com is the request itself; this table is a
-- record of each one, and what /api/support counts to rate-limit a host.
-- Only the server writes or reads it (with the secret key): no grants or
-- policies for anon or authenticated. Rows go when the account is deleted.

create table if not exists public.support_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  subject text not null check (char_length(subject) between 1 and 150),
  has_screenshot boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists support_requests_user_created_idx
  on public.support_requests (user_id, created_at desc);

alter table public.support_requests enable row level security;
revoke all on table public.support_requests from anon, authenticated;
