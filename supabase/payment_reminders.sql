-- Billing emails for Host Tools (lib/billing/billingEmails.ts): failed
-- payments, and cancelling.
--
-- Run after billing.sql. Safe to run more than once.
--
-- When a renewal payment fails, Stripe retries it on the account's retry
-- schedule, and the subscription is past_due meanwhile. The server keeps
-- the date access ends on the profile (the dashboard banner shows it) and
-- records each email it sends, so none goes twice.

-- When access ends if the failed payment isn't sorted: Stripe's last retry
-- of payment_failed_invoice. Null when nothing's owed.
alter table public.profiles
  add column if not exists payment_failed_invoice text,
  add column if not exists payment_due_by timestamptz;

comment on column public.profiles.payment_due_by is
  'Set while a renewal payment is failing: when Stripe''s retries end and Host Tools access ends with them.';

-- One row per email sent. `ref` is the invoice (failed, final_reminder) or
-- the subscription (access_ended), or "<subscription>:<when it was cancelled>"
-- (cancel_scheduled, resumed). The row is written before the email is sent and
-- removed if sending fails, so a retried webhook or cron run can't send it twice.
create table if not exists public.billing_emails (
  ref text not null,
  kind text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (ref, kind)
);

-- The cancelling emails, added after the table was first made.
alter table public.billing_emails drop constraint if exists billing_emails_kind_check;
alter table public.billing_emails add constraint billing_emails_kind_check
  check (kind in ('payment_failed', 'final_reminder', 'access_ended', 'cancel_scheduled', 'resumed'));

create index if not exists billing_emails_user_id_idx on public.billing_emails (user_id);

-- Server only (the secret key): no policies, so hosts can't read or write it.
alter table public.billing_emails enable row level security;
revoke all on public.billing_emails from anon, authenticated;
