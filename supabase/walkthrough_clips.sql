-- Walkthrough Builder: one clip per photo, joined with a fade
-- (lib/walkthrough/jobs.ts).
--
-- Run after usage.sql and property_profiles.sql. Safe to run more than once.
--
-- A walkthrough_jobs row is now one video made of several BytePlus clips.
-- task_id holds our own id ("wt-<uuid>") for these; videos made before this
-- keep their BytePlus task id and have no clips. Only the server (secret
-- key) writes these columns.

alter table public.walkthrough_jobs
  -- One entry per photo, in the host's order: its photo's storage path, the
  -- BytePlus task making its clip, tries, state and layout-check scores.
  add column if not exists clips jsonb,
  -- Whoever is moving the job along (the background worker, a status
  -- check or the cron) holds it until then, so only one does at a time.
  add column if not exists lease_until timestamptz,
  -- When the host was emailed that it's ready (or failed). Once only.
  add column if not exists notified_at timestamptz,
  -- Why it failed, in words for the host.
  add column if not exists error text check (char_length(error) <= 500),
  -- Background music the host chose (lib/walkthrough/ffmpeg.ts), or null.
  add column if not exists music text check (music in ('calm', 'warm', 'bright'));

comment on column public.walkthrough_jobs.clips is
  'Walkthrough Builder: one clip per photo (lib/walkthrough/jobs.ts Clip). Null for videos made before clips.';

-- The worker and the cron look for unfinished videos.
create index if not exists walkthrough_jobs_running_idx on public.walkthrough_jobs (created_at) where status = 'running';
