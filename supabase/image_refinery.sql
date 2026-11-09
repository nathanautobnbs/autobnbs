-- Image Refinery: the photo accuracy acknowledgement, and originals that
-- can never be overwritten.
--
-- Run after property_profiles.sql. Safe to run more than once. If you ever
-- re-run property_profiles.sql, run this again after it (it replaces the
-- "Hosts replace their own photos" storage policy).

-- ---------------------------------------------------------------------------
-- "Edited photos must accurately show the property": ticked once
-- ---------------------------------------------------------------------------

-- When the host acknowledged it, like terms_accepted_at. Null until then;
-- the Image Refinery's enhance routes refuse to run without it.
alter table public.profiles
  add column if not exists photo_accuracy_accepted_at timestamptz;

comment on column public.profiles.photo_accuracy_accepted_at is
  'When the host ticked the Image Refinery notice: edited photos must accurately show the property.';

-- Records it, timed by the database. Only the server (secret key) calls
-- it, from /api/images/accept for the signed-in host; the first time counts.
create or replace function public.accept_photo_accuracy(p_user_id uuid)
returns timestamptz
language sql
security definer
set search_path = ''
as $$
  update public.profiles
  set photo_accuracy_accepted_at = coalesce(photo_accuracy_accepted_at, now())
  where id = p_user_id
  returning photo_accuracy_accepted_at;
$$;

revoke execute on function public.accept_photo_accuracy(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Originals are never overwritten
-- ---------------------------------------------------------------------------

-- A photo's files are <user>/<property>/photos/<photo>/original | auto | ai.
-- The original is uploaded once (an insert); only the edited versions can
-- be replaced (a redone enhance). Deleting a photo still removes all three.
drop policy if exists "Hosts replace their own photos" on storage.objects;
create policy "Hosts replace their own photos" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'property-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and storage.filename(name) in ('auto', 'ai')
  )
  with check (
    bucket_id = 'property-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and (storage.foldername(name))[3] = 'photos'
    and storage.filename(name) in ('auto', 'ai')
    and exists (
      select 1 from public.property_photos p
      where p.user_id = (select auth.uid())
        -- objects.name: inside this subquery a bare "name" would be the
        -- photo row's own name column.
        and p.property_id::text = (storage.foldername(objects.name))[2]
        and p.id::text = (storage.foldername(objects.name))[4]
    )
  );
