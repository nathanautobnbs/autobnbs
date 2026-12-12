-- Reports (dashboard > Reports, components/dashboard/reports).
--
-- Run after accounts.sql, cleaning_reliability.sql and sync_health.sql.
-- Safe to run more than once.
--
-- Everything here is read and written by the server only (lib/reports,
-- with the secret key): the dashboard asks /api/reports, which checks the
-- signed-in host. So no grants or policies for hosts.

-- The optional "Average nightly rate" on a property, used only to show an
-- *estimated* income in its reports. Null: no estimate.
alter table public.properties
  add column if not exists average_nightly_rate numeric(10, 2)
  check (average_nightly_rate is null or (average_nightly_rate > 0 and average_nightly_rate <= 100000));

-- Counts the reports need that nothing else records per property: each
-- photo enhanced (Auto or AI) in the Image Refinery. Not a foreign key to
-- the property, so a month's count outlives a deleted property until the
-- report is saved.
create table if not exists public.report_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null,
  kind text not null check (kind in ('photo_enhanced')),
  created_at timestamptz not null default now()
);

create index if not exists report_events_user_idx on public.report_events (user_id, created_at);

alter table public.report_events enable row level security;
revoke all on public.report_events from anon, authenticated;

-- One saved report per host and month (New Zealand calendar months,
-- '2026-10'), written once on the 1st by /api/cron/reports and never
-- changed: `report` is lib/reports/types.ts SavedReport.
create table if not exists public.monthly_reports (
  user_id uuid not null references auth.users (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  report jsonb not null,
  created_at timestamptz not null default now(),
  emailed_at timestamptz,
  primary key (user_id, month)
);

alter table public.monthly_reports enable row level security;
revoke all on public.monthly_reports from anon, authenticated;
