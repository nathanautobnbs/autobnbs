-- Chat messages between a host and a cleaner about one cleaning job.
-- Written and read only by the Next.js server using the secret key, which
-- runs as service_role and bypasses RLS. RLS is on with no policies, and
-- the public roles' table grants are revoked, so the publishable/anon key
-- can't read or write this table at all.
--
-- accounts.sql then lets signed-in hosts read the rows for their own jobs
-- (and, for messages, send and mark them read). Running this file again
-- removes that access, so run accounts.sql again after it.
--
-- Safe to run more than once.

create table if not exists public.cleaning_messages (
  id bigint generated always as identity primary key,
  -- The dashboard's job id: "<propertyId>:<checkout date>" for iCal jobs,
  -- "manual:<uuid>" for manual ones.
  job_id text not null check (char_length(job_id) between 1 and 120),
  sender text not null check (sender in ('host', 'cleaner')),
  -- Display name of whoever sent it.
  name text not null check (char_length(name) between 1 and 100),
  message text not null check (char_length(message) between 1 and 2000),
  sent_at timestamptz not null default now(),
  -- When the other side read it. Only tracked for cleaner messages (set
  -- when the host opens the chat); null means unread.
  read_at timestamptz
);

-- Loading one job's thread in order.
create index if not exists cleaning_messages_job_id_sent_at_idx
  on public.cleaning_messages (job_id, sent_at);

-- Counting the host's unread messages, which the dashboard polls for.
create index if not exists cleaning_messages_unread_idx
  on public.cleaning_messages (job_id)
  where sender = 'cleaner' and read_at is null;

alter table public.cleaning_messages enable row level security;

-- Deliberately no policies. Belt and braces: remove the default grants too.
revoke all on table public.cleaning_messages from anon, authenticated;
