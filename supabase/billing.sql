-- Stripe billing for Host Tools: the Stripe ids and plan details on each
-- profile, and the property limit, enforced by the database.
--
-- Run after accounts.sql. Safe to run more than once.
--
-- The server keeps these columns in step with Stripe (the webhook at
-- /api/stripe/webhook, plus the checkout and Billing page routes). Users
-- can read their own profile but can't change any of them.

alter table public.profiles
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  -- When the current billing period ends (the next billing date).
  add column if not exists current_period_end timestamptz,
  -- Set when the host has cancelled: the subscription ends on this date.
  add column if not exists cancel_at timestamptz;

create unique index if not exists profiles_stripe_customer_id_key on public.profiles (stripe_customer_id);

-- 'unpaid': Stripe gave up retrying a failed payment but kept the
-- subscription (depends on the Billing settings). No dashboard access.
alter table public.profiles drop constraint if exists profiles_subscription_status_check;
alter table public.profiles add constraint profiles_subscription_status_check
  check (subscription_status in ('none', 'trialing', 'active', 'past_due', 'unpaid', 'cancelled'));

comment on column public.profiles.property_limit is
  'How many properties the plan covers: the Stripe subscription quantity. Before the host subscribes, the number they picked at sign-up.';

-- ---------------------------------------------------------------------------
-- Property limit
-- ---------------------------------------------------------------------------

-- A new property needs a subscription that's in good standing (past_due
-- still counts while Stripe retries the payment) and room on the plan.
-- The dashboard checks this too; this is what makes it stick, since the
-- browser writes to the properties table directly.
create or replace function public.enforce_property_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  plan record;
  used integer;
begin
  -- Saving an existing property is an upsert, which fires insert triggers
  -- too. It isn't a new property, so it doesn't count.
  if exists (select 1 from public.properties where id = new.id and user_id = new.user_id) then
    return new;
  end if;

  -- One property add at a time per host, so two at once can't both fit
  -- into the last slot.
  perform pg_advisory_xact_lock(hashtextextended('properties:' || new.user_id::text, 0));

  select subscription_status, property_limit into plan from public.profiles where id = new.user_id;
  if plan is null or plan.subscription_status not in ('active', 'trialing', 'past_due') then
    raise exception 'A Host Tools subscription is needed to add properties.'
      using errcode = 'P0001', hint = 'subscription_required';
  end if;

  select count(*) into used from public.properties where user_id = new.user_id;
  if used >= plan.property_limit then
    raise exception 'Your plan covers % %.', plan.property_limit,
      case when plan.property_limit = 1 then 'property' else 'properties' end
      using errcode = 'P0001', hint = 'property_limit_reached';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_property_limit on public.properties;
create trigger enforce_property_limit
  before insert on public.properties
  for each row execute function public.enforce_property_limit();

revoke execute on function public.enforce_property_limit() from public, anon, authenticated;
