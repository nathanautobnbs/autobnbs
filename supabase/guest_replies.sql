-- AI Guest Replies on Hospitable: which Hospitable property belongs to
-- which host, and the guest conversations synced from it.
--
-- Run after accounts.sql. Safe to run more than once.
--
-- Only the server writes these tables (with the secret key): the admin
-- page links properties, and the Hospitable webhook and sync store
-- conversations and the AI's work. Hosts read their own rows with their
-- session, so RLS keeps each host to their own properties' guests.

-- ---------------------------------------------------------------------------
-- Links: a Hospitable property to the host's Cleaning Scheduler property
-- ---------------------------------------------------------------------------

create table if not exists public.hospitable_links (
  hospitable_property_id text primary key check (char_length(hospitable_property_id) between 1 and 100),
  -- The name in Hospitable when it was linked, for the admin page.
  hospitable_name text not null default '' check (char_length(hospitable_name) <= 300),
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null,
  linked_at timestamptz not null default now(),
  -- One Hospitable property per scheduler property.
  unique (user_id, property_id),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade
);

-- Set by the Stripe webhook when the owner's subscription ends: the AI
-- stops answering for the property, and /admin/hospitable lists it under
-- "To unlink" until we've left the co-host role on Airbnb and unlinked it.
-- Cleared again if they resubscribe first.
alter table public.hospitable_links
  add column if not exists needs_unlink_at timestamptz;

-- ---------------------------------------------------------------------------
-- Conversations: one per Hospitable reservation
-- ---------------------------------------------------------------------------

create table if not exists public.guest_conversations (
  -- The Hospitable reservation id.
  id text primary key check (char_length(id) between 1 and 100),
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null,
  hospitable_property_id text not null,
  guest_name text not null default '' check (char_length(guest_name) <= 200),
  check_in date,
  check_out date,
  last_message_at timestamptz,
  -- Guest messages after this are unread.
  last_read_at timestamptz,
  -- The newest guest message the AI has dealt with. Moving it forward is
  -- how the webhook and a sync running at once agree on who replies.
  handled_through timestamptz,
  flag_reason text check (
    flag_reason in ('complaint', 'damage', 'refund', 'early_check_in', 'late_checkout', 'not_in_house_info')
  ),
  flag_summary text check (char_length(flag_summary) <= 300),
  -- An "Approve first" reply waiting for the host.
  draft_text text check (char_length(draft_text) <= 5000),
  draft_created_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (user_id, property_id) references public.properties (user_id, id) on delete cascade
);

create index if not exists guest_conversations_user_idx on public.guest_conversations (user_id, last_message_at desc);

create table if not exists public.guest_messages (
  -- Hospitable's "<platform>:<platform_id>" for synced messages, or
  -- "sent:<sent_reference_id>" for ones sent from here.
  id text primary key check (char_length(id) between 1 and 200),
  conversation_id text not null references public.guest_conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sender text not null check (sender in ('guest', 'host', 'ai')),
  body text not null check (char_length(body) <= 20000),
  sent_at timestamptz not null,
  -- Hospitable's id for a message sent through its API, so the copy that
  -- comes back in a sync isn't stored twice.
  sent_reference_id text,
  -- Written while HOSPITABLE_SEND_MESSAGES is off: never sent to the guest.
  test_mode boolean not null default false
);

create index if not exists guest_messages_conversation_idx on public.guest_messages (conversation_id, sent_at);
create index if not exists guest_messages_user_sender_idx on public.guest_messages (user_id, sender, sent_at);
create unique index if not exists guest_messages_sent_reference_key
  on public.guest_messages (sent_reference_id) where sent_reference_id is not null;

-- Guest questions the AI couldn't answer from the house info.
create table if not exists public.guest_unanswered (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null,
  conversation_id text not null references public.guest_conversations (id) on delete cascade,
  guest_name text not null default '' check (char_length(guest_name) <= 200),
  question text not null check (char_length(question) between 1 and 1000),
  asked_at timestamptz not null default now(),
  dismissed_at timestamptz
);

create index if not exists guest_unanswered_user_idx on public.guest_unanswered (user_id, asked_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security: hosts read their own rows; only the server writes.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['hospitable_links', 'guest_conversations', 'guest_messages', 'guest_unanswered']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
    execute format('drop policy if exists "Users read their own rows" on public.%I', t);
    execute format(
      'create policy "Users read their own rows" on public.%I for select to authenticated '
      'using (user_id = (select auth.uid()))',
      t
    );
  end loop;
end;
$$;
