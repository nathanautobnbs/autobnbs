-- Newsletter issues (/admin/newsletter, dashboard > Newsletter, /newsletter).
--
-- Run after accounts.sql and security.sql. Safe to run more than once.
--
-- Everything here is read and written by the server only, with the secret
-- key (lib/newsletter): admins write issues through /api/admin/newsletter,
-- hosts read published ones through /api/newsletter, and /newsletter is
-- rendered on the server. So no grants or policies for hosts.

create table if not exists public.newsletter_issues (
  id uuid primary key default gen_random_uuid(),
  -- The issue's address on /newsletter (#slug) and in the dashboard.
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  title text not null check (char_length(title) between 1 and 200),
  summary text not null default '' check (char_length(summary) <= 600),
  -- Markdown subset (lib/newsletter/markdown.ts).
  body text not null default '' check (char_length(body) <= 100000),
  status text not null default 'draft' check (status in ('draft', 'published')),
  -- When it went out (kept if it's unpublished, so publishing it again
  -- never emails anyone twice).
  published_at timestamptz,
  first_published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Every current customer emailed "New issue" (lib/newsletter/publish.ts).
  customers_emailed_at timestamptz,
  -- The Resend broadcast to the Newsletter segment: claimed before it's
  -- created so it can only ever go once.
  broadcast_claimed_at timestamptz,
  broadcast_id text,
  broadcast_error text
);

create index if not exists newsletter_issues_published_idx on public.newsletter_issues (status, published_at desc);

alter table public.newsletter_issues enable row level security;
revoke all on public.newsletter_issues from anon, authenticated;

-- When the host last opened the newest issue in the dashboard: the
-- Newsletter red dot shows while a newer issue exists.
alter table public.profiles add column if not exists newsletter_read_at timestamptz;

-- Pictures in issues: a public bucket, since issues are public pages and
-- emails. Only the server uploads (admins, through /api/admin/newsletter/images).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('newsletter-images', 'newsletter-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
