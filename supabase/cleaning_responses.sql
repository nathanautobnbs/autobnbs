-- Cleaner responses to cleaning job emails ("Confirm I'll be there" /
-- "I can't make it"). Written and read only by the Next.js server using
-- the secret key, which runs as service_role and bypasses RLS. RLS is on
-- with no policies, and the public roles' table grants are revoked, so the
-- publishable/anon key can't read or write this table at all.
--
-- accounts.sql then lets signed-in hosts read the rows for their own jobs
-- (and, for messages, send and mark them read). Running this file again
-- removes that access, so run accounts.sql again after it.
--
-- Safe to run more than once.

create table if not exists public.cleaning_responses (
  id bigint generated always as identity primary key,
  -- The dashboard's job id: "<propertyId>:<checkout date>" for iCal jobs,
  -- "manual:<uuid>" for manual ones.
  job_id text not null check (char_length(job_id) between 1 and 120),
  action text not null check (action in ('confirm', 'decline')),
  -- Optional note on a confirm, or the reason on a decline. '' when blank.
  message text not null default '' check (char_length(message) <= 500),
  cleaner_name text not null check (char_length(cleaner_name) between 1 and 100),
  responded_at timestamptz not null default now()
);

-- The dashboard asks for the latest response per job.
create index if not exists cleaning_responses_job_id_responded_at_idx
  on public.cleaning_responses (job_id, responded_at desc);

alter table public.cleaning_responses enable row level security;

-- Deliberately no policies. Belt and braces: remove the default grants too.
revoke all on table public.cleaning_responses from anon, authenticated;
