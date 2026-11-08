-- Property profiles: every tool's saved work belongs to one of the host's
-- properties, and the dashboard remembers which property the host is
-- looking at.
--
-- Run after accounts.sql, usage.sql and guest_replies.sql. Safe to run
-- more than once. Everything existing is kept: listing drafts and
-- walkthrough videos made before this are moved to the account's first
-- property (the oldest one).
--
-- New here:
--   properties.area / property_type   shown in the switcher; pre-fill the Listing Optimiser
--   dashboard_preferences             the property selected in the dashboard, per user
--   property_listing_drafts           the Listing Optimiser form, per property
--   listing_versions                  each optimised listing, per property (the last 20)
--   property_photos                   Image Refinery photos, per property
--   walkthrough_jobs.property_id      which property a walkthrough video is for
--   walkthrough_jobs.video_path       where the finished video is kept
--   storage bucket "property-media"   the photos and videos themselves (private)

-- ---------------------------------------------------------------------------
-- Properties: area and type
-- ---------------------------------------------------------------------------

-- The suburb or town, shown after the name in the property switcher
-- ("Queenstown – Frankton"). Empty: the dashboard works it out from the
-- address. The type ("Apartment") pre-fills the Listing Optimiser.
alter table public.properties
  add column if not exists area text not null default '' check (char_length(area) <= 100),
  add column if not exists property_type text not null default '' check (char_length(property_type) <= 100);

-- ---------------------------------------------------------------------------
-- The selected property
-- ---------------------------------------------------------------------------

-- The property the dashboard's switcher is on (null: all properties), so
-- it's the same on every page, after a reload and on another device.
create table if not exists public.dashboard_preferences (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  selected_property_id uuid,
  updated_at timestamptz not null default now(),
  -- Deleting the property goes back to "All properties".
  foreign key (user_id, selected_property_id)
    references public.properties (user_id, id) on delete set null (selected_property_id)
);

-- ---------------------------------------------------------------------------
-- Listing Optimiser
-- ---------------------------------------------------------------------------

-- The form as the host last left it, one per property. (listing_drafts,
-- one per account, is only kept for hosts who had no property when this
-- ran; the dashboard moves theirs to the first property they open.)
create table if not exists public.property_listing_drafts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id uuid not null,
  draft jsonb not null check (octet_length(draft::text) <= 100000),
  updated_at timestamptz not null default now(),
  primary key (user_id, property_id),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade
);

-- Every optimisation: what the host entered and what came back, newest
-- first in the history. Regenerating a section updates the version on
-- screen.
create table if not exists public.listing_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id uuid not null,
  input jsonb not null check (octet_length(input::text) <= 100000),
  results jsonb not null check (octet_length(results::text) <= 200000),
  -- Which title option is the main one.
  title_choice integer not null default 0 check (title_choice between 0 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade
);

create index if not exists listing_versions_property_idx
  on public.listing_versions (user_id, property_id, created_at desc);

-- Keeps the 20 newest versions per property. Runs as the host, so RLS
-- applies to the delete too.
create or replace function public.prune_listing_versions()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.listing_versions
  where user_id = new.user_id and property_id = new.property_id
    and id not in (
      select id from public.listing_versions
      where user_id = new.user_id and property_id = new.property_id
      order by created_at desc, id desc
      limit 20
    );
  return null;
end;
$$;

drop trigger if exists prune_listing_versions on public.listing_versions;
create trigger prune_listing_versions
  after insert on public.listing_versions
  for each row execute function public.prune_listing_versions();

revoke execute on function public.prune_listing_versions() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Image Refinery
-- ---------------------------------------------------------------------------

-- One row per photo. The files are in the property-media bucket at
--   <user id>/<property id>/photos/<photo id>/original | auto | ai
-- The row comes first: the bucket only accepts a photo's files once its
-- row exists, so the 30-photo cap below also caps what can be stored.
create table if not exists public.property_photos (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  property_id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  -- The original's type, for downloading it with the right extension.
  original_type text not null check (original_type in ('image/jpeg', 'image/png', 'image/webp')),
  has_auto boolean not null default false,
  has_ai boolean not null default false,
  ai_tidied boolean not null default false,
  -- The version the host picked to download and compare.
  selected text not null default 'original' check (selected in ('original', 'auto', 'ai')),
  -- Listing order; the first photo is the cover, shown on the property's profile.
  position integer not null default 0 check (position between 0 and 1000),
  created_at timestamptz not null default now(),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade
);

create index if not exists property_photos_property_idx on public.property_photos (user_id, property_id, position);

-- At most 30 photos per property.
create or replace function public.enforce_photo_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('property_photos:' || new.property_id::text, 0));
  if (select count(*) from public.property_photos where property_id = new.property_id and user_id = new.user_id) >= 30 then
    raise exception 'A property can have up to 30 saved photos. Remove some to add more.'
      using hint = 'photo_limit_reached';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_photo_limit on public.property_photos;
create trigger enforce_photo_limit
  before insert on public.property_photos
  for each row execute function public.enforce_photo_limit();

revoke execute on function public.enforce_photo_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Walkthrough Builder
-- ---------------------------------------------------------------------------

-- Which property a video is for, and where the finished video is kept
-- (<user id>/<property id>/videos/<task id>.mp4). Only the server writes
-- walkthrough_jobs. BytePlus's own link expires after about a day, so the
-- server copies the video into the bucket when it finishes.
alter table public.walkthrough_jobs
  add column if not exists property_id uuid,
  add column if not exists video_path text check (char_length(video_path) <= 300);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'walkthrough_jobs_property_fkey') then
    -- Needs (user_id, id) to be unique on properties, which it is.
    alter table public.walkthrough_jobs
      add constraint walkthrough_jobs_property_fkey foreign key (user_id, property_id)
      references public.properties (user_id, id) on delete set null (property_id);
  end if;
end;
$$;

create index if not exists walkthrough_jobs_property_idx on public.walkthrough_jobs (user_id, property_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security for the new user-owned tables
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['dashboard_preferences', 'property_listing_drafts', 'listing_versions', 'property_photos']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop policy if exists "Users manage their own rows" on public.%I', t);
    execute format(
      'create policy "Users manage their own rows" on public.%I for all to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage: the private property-media bucket
-- ---------------------------------------------------------------------------

-- 50 MB per file (walkthrough videos are the biggest). Not public: every
-- file is read through a short-lived signed link, made with the owner's
-- session.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('property-media', 'property-media', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Hosts read and delete only files under their own user id.
drop policy if exists "Hosts read their own property media" on storage.objects;
create policy "Hosts read their own property media" on storage.objects
  for select to authenticated
  using (bucket_id = 'property-media' and (storage.foldername(name))[1] = (select auth.uid()::text));

drop policy if exists "Hosts delete their own property media" on storage.objects;
create policy "Hosts delete their own property media" on storage.objects
  for delete to authenticated
  using (bucket_id = 'property-media' and (storage.foldername(name))[1] = (select auth.uid()::text));

-- Hosts upload only a saved photo's own files (original, auto or ai),
-- into its own folder. Videos are uploaded by the server.
drop policy if exists "Hosts upload their own photos" on storage.objects;
create policy "Hosts upload their own photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'property-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and (storage.foldername(name))[3] = 'photos'
    and storage.filename(name) in ('original', 'auto', 'ai')
    and exists (
      select 1 from public.property_photos p
      where p.user_id = (select auth.uid())
        -- objects.name: inside this subquery a bare "name" would be the
        -- photo row's own name column.
        and p.property_id::text = (storage.foldername(objects.name))[2]
        and p.id::text = (storage.foldername(objects.name))[4]
    )
  );

-- Replacing a file (a redone AI enhance) is an update.
drop policy if exists "Hosts replace their own photos" on storage.objects;
create policy "Hosts replace their own photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'property-media' and (storage.foldername(name))[1] = (select auth.uid()::text))
  with check (
    bucket_id = 'property-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and (storage.foldername(name))[3] = 'photos'
    and storage.filename(name) in ('original', 'auto', 'ai')
    and exists (
      select 1 from public.property_photos p
      where p.user_id = (select auth.uid())
        -- objects.name: inside this subquery a bare "name" would be the
        -- photo row's own name column.
        and p.property_id::text = (storage.foldername(objects.name))[2]
        and p.id::text = (storage.foldername(objects.name))[4]
    )
  );

-- ---------------------------------------------------------------------------
-- Existing data: onto the account's first property
-- ---------------------------------------------------------------------------

-- The account's listing draft becomes its first property's draft.
insert into public.property_listing_drafts (user_id, property_id, draft, updated_at)
select d.user_id, fp.id, d.draft, d.updated_at
from public.listing_drafts d
cross join lateral (
  select p.id from public.properties p where p.user_id = d.user_id order by p.created_at, p.id limit 1
) fp
on conflict (user_id, property_id) do nothing;

delete from public.listing_drafts d
where exists (select 1 from public.properties p where p.user_id = d.user_id);

-- Walkthrough videos made before videos had a property.
update public.walkthrough_jobs j
set property_id = (
  select p.id from public.properties p where p.user_id = j.user_id order by p.created_at, p.id limit 1
)
where j.property_id is null and j.video_path is null and exists (select 1 from public.properties p where p.user_id = j.user_id);
