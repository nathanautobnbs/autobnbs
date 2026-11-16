-- Customer emails: the send log, bounces, notification settings and
-- security notices (lib/email/send.ts, lib/email/notices.ts,
-- /api/resend/webhook).
--
-- Run after accounts.sql and guest_replies.sql. Safe to run more than once.
-- Only the server (secret key) reads or writes these tables.

-- ---------------------------------------------------------------------------
-- email_log: every email sent through lib/email/send.ts
-- ---------------------------------------------------------------------------
-- An email with a ref is sent at most once per (kind, ref): the row is
-- written before sending and removed if the send fails. resend_id ties
-- Resend's delivery webhooks (bounced, marked as spam) back to the email.
-- (Cleaning and billing emails also keep their own once-only records,
-- cleaning_notices and billing_emails.)
create table if not exists public.email_log (
  id bigint generated always as identity primary key,
  -- The host the email is for or about. Null for emails to us.
  user_id uuid references auth.users (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_0-9.-]{1,60}$'),
  ref text check (char_length(ref) <= 300),
  audience text not null check (audience in ('host', 'cleaner', 'admin', 'other')),
  to_email text not null check (char_length(to_email) <= 320),
  -- Who it went to, for an email to a cleaner.
  cleaner_id uuid,
  resend_id text unique check (char_length(resend_id) <= 100),
  status text not null default 'sending'
    check (status in ('sending', 'sent', 'failed', 'bounced', 'complained')),
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now(),
  -- When Resend reported it bounced or marked as spam.
  problem_at timestamptz,
  -- Several rows can have no ref (Postgres treats nulls as different).
  unique (kind, ref)
);

create index if not exists email_log_problems_idx on public.email_log (problem_at desc) where problem_at is not null;
create index if not exists email_log_user_idx on public.email_log (user_id, created_at desc);

alter table public.email_log enable row level security;
revoke all on table public.email_log from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Notification settings
-- ---------------------------------------------------------------------------
-- The optional emails a host has turned off, e.g. {"walkthrough": false}.
-- Missing means on. Essential emails ignore it. Changed through
-- /api/account/email-settings.
alter table public.profiles
  add column if not exists email_settings jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Email address changes
-- ---------------------------------------------------------------------------
-- Each completed change, so "Your email was changed" can go to the old
-- address as well as the new one (sent by /auth/callback, or the hourly
-- cron if that didn't).
create table if not exists public.email_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  old_email text not null check (char_length(old_email) <= 320),
  new_email text not null check (char_length(new_email) <= 320),
  changed_at timestamptz not null default now(),
  notified_at timestamptz
);

create index if not exists email_changes_pending_idx on public.email_changes (changed_at) where notified_at is null;

alter table public.email_changes enable row level security;
revoke all on table public.email_changes from anon, authenticated;

-- Keeps the profile's email in step (as before), and records the change.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = left(coalesce(new.email, ''), 254) where id = new.id;
  if coalesce(old.email, '') <> '' and coalesce(new.email, '') <> '' and lower(old.email) <> lower(new.email) then
    insert into public.email_changes (user_id, old_email, new_email)
    values (new.id, left(old.email, 320), left(new.email, 320));
  end if;
  return new;
end;
$$;

revoke execute on function public.handle_user_email_change() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- AI Guest Replies: two more reasons to hand a conversation to the host
-- ---------------------------------------------------------------------------
alter table public.guest_conversations drop constraint if exists guest_conversations_flag_reason_check;
alter table public.guest_conversations add constraint guest_conversations_flag_reason_check check (
  flag_reason in ('complaint', 'damage', 'refund', 'safety', 'lockout', 'early_check_in', 'late_checkout', 'not_in_house_info')
);
