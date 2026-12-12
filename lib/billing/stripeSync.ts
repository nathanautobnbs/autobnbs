// Server-only: keeps each host's profile in step with Stripe.
//
// Rather than applying each webhook event's payload, everything calls
// syncCustomer(), which reads the customer's subscriptions from Stripe and
// writes the current state to the profile. Events can arrive late, twice or
// out of order, and the checkout and Billing page routes can run before
// the webhook does; reading the current state makes all of that harmless.

import type Stripe from "stripe";
import { supabaseRest } from "@/lib/cleaning/supabase";
import type { SignedInUser } from "@/lib/supabase/server";
import { GST_NUMBER_FIELD, gstNumberField, stripe } from "@/lib/stripe/server";
import { FOUNDING_OFFER } from "./plans";
import { isEntitled, type Subscription, type SubscriptionStatus } from "./status";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CUSTOMER_RE = /^cus_\w{1,250}$/;

export type Profile = {
  id: string;
  name: string;
  email: string;
  subscription_status: SubscriptionStatus;
  property_limit: number;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
};

const PROFILE_COLUMNS = "id,name,email,subscription_status,property_limit,stripe_customer_id,stripe_subscription_id";

// Reads and writes here use the secret key: these columns aren't the
// user's to change, so RLS doesn't let them.
export async function loadProfile(userId: string): Promise<Profile | null> {
  if (!UUID_RE.test(userId)) return null;
  const res = await supabaseRest(`profiles?id=eq.${userId}&select=${PROFILE_COLUMNS}`, { method: "GET" });
  const rows = (await res.json()) as Profile[];
  return rows[0] ?? null;
}

// Every host whose renewal payment is failing (for the daily reminder run).
export async function loadPastDueProfiles(): Promise<Profile[]> {
  const res = await supabaseRest(
    `profiles?subscription_status=eq.past_due&stripe_customer_id=not.is.null&select=${PROFILE_COLUMNS}&limit=1000`,
    { method: "GET" }
  );
  return (await res.json()) as Profile[];
}

// Returns how many rows changed.
async function updateProfiles(filter: string, values: Record<string, unknown>): Promise<number> {
  const res = await supabaseRest(`profiles?${filter}&select=id`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(values),
  });
  return ((await res.json()) as unknown[]).length;
}

// The host's Stripe customer, created the first time they go to pay.
export async function getOrCreateCustomer(user: SignedInUser): Promise<{ customerId: string; profile: Profile }> {
  const profile = await loadProfile(user.id);
  if (!profile) throw new Error(`No profile for user ${user.id}. Has supabase/accounts.sql been run?`);
  if (profile.stripe_customer_id) return { customerId: profile.stripe_customer_id, profile };

  // The idempotency key stops a double click making two customers.
  const customer = await stripe().customers.create(
    {
      email: profile.email || user.email || undefined,
      name: profile.name || undefined,
      metadata: { user_id: user.id },
      invoice_settings: { custom_fields: [gstNumberField()] },
    },
    { idempotencyKey: `host-tools-customer-${user.id}` }
  );
  // Only if no other request linked a customer first.
  if ((await updateProfiles(`id=eq.${user.id}&stripe_customer_id=is.null`, { stripe_customer_id: customer.id })) === 0) {
    const linked = (await loadProfile(user.id))?.stripe_customer_id;
    if (linked) return { customerId: linked, profile: { ...profile, stripe_customer_id: linked } };
  }
  return { customerId: customer.id, profile: { ...profile, stripe_customer_id: customer.id } };
}

// Puts the current GST number on a customer's invoices if it isn't there
// (customers made before it was added, or after GST_NUMBER changes). Any
// other custom fields are kept.
export async function ensureGstNumberOnInvoices(customerId: string): Promise<void> {
  const field = gstNumberField();
  const customer = await stripe().customers.retrieve(customerId);
  if (customer.deleted) return;
  const fields = customer.invoice_settings?.custom_fields ?? [];
  if (fields.some((f) => f.name === field.name && f.value === field.value)) return;
  await stripe().customers.update(customerId, {
    invoice_settings: {
      custom_fields: [...fields.filter((f) => f.name !== GST_NUMBER_FIELD).slice(0, 3), field],
    },
  });
}

// The user a Stripe customer belongs to. Customers made by
// getOrCreateCustomer carry the user's id in their metadata, which also
// covers a webhook that arrives before the profile was linked.
async function userForCustomer(customerId: string, hintUserId?: string | null): Promise<string | null> {
  if (!CUSTOMER_RE.test(customerId)) return null;
  const res = await supabaseRest(`profiles?stripe_customer_id=eq.${customerId}&select=id`, { method: "GET" });
  const rows = (await res.json()) as { id: string }[];
  if (rows[0]) return rows[0].id;

  const customer = await stripe().customers.retrieve(customerId);
  if (customer.deleted) return null;
  const userId = customer.metadata?.user_id || hintUserId;
  if (!userId || !UUID_RE.test(userId)) return null;
  await updateProfiles(`id=eq.${userId}&stripe_customer_id=is.null`, { stripe_customer_id: customerId });
  return (await loadProfile(userId))?.stripe_customer_id === customerId ? userId : null;
}

export function profileStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "active":
      return "active";
    case "trialing":
      return "trialing";
    case "past_due":
      return "past_due";
    case "unpaid":
      return "unpaid";
    case "canceled":
    case "paused":
      return "cancelled";
    default:
      // incomplete / incomplete_expired: the first payment never went through.
      return "none";
  }
}

const STATUS_RANK: Record<SubscriptionStatus, number> = {
  active: 5,
  trialing: 5,
  past_due: 4,
  unpaid: 3,
  cancelled: 1,
  none: 0,
};

// A customer normally has one subscription. If there are more (an old
// cancelled one, or one whose first payment failed), the live one wins,
// then the newest.
export function pickSubscription(subscriptions: Stripe.Subscription[]): Stripe.Subscription | null {
  return (
    [...subscriptions].sort(
      (a, b) => STATUS_RANK[profileStatus(b.status)] - STATUS_RANK[profileStatus(a.status)] || b.created - a.created
    )[0] ?? null
  );
}

const toIso = (unix: number) => new Date(unix * 1000).toISOString();

// Billing dates as New Zealand calendar dates.
const toNzDate = (unix: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date(unix * 1000));

// After a host removes properties, the subscription bills the lower
// quantity from the next billing date, but they keep the slots they've
// paid for until then. The subscription's metadata holds that:
// held_quantity slots until held_until (unix seconds, the period end).
// See lib/billing/planChanges.ts.
export function heldSlots(sub: Stripe.Subscription): { quantity: number; until: number } | null {
  const quantity = Number(sub.metadata?.held_quantity);
  const until = Number(sub.metadata?.held_until);
  if (!Number.isInteger(quantity) || !Number.isInteger(until) || until * 1000 <= Date.now()) return null;
  return { quantity, until };
}

// How many properties the host can have right now.
export function propertySlots(sub: Stripe.Subscription): number {
  const quantity = sub.items.data[0]?.quantity ?? 1;
  return Math.max(quantity, heldSlots(sub)?.quantity ?? 0);
}

// How many days Stripe keeps retrying a failed renewal payment before it
// gives up: the "Retry up to N times within" window in Stripe Dashboard >
// Revenue recovery > Retries. Stripe doesn't expose it through the API (an
// invoice only says when the next retry is), so it's set here to match.
// 14 is what this account uses (8 retries within 2 weeks, measured with a
// test clock on 8 November 2026).
const DAY = 86_400;
export function retryWindowDays(): number {
  const days = Number(process.env.STRIPE_RETRY_WINDOW_DAYS);
  return Number.isFinite(days) && days > 0 && days <= 60 ? days : 14;
}

// A renewal that hasn't been paid: the invoice, and when Stripe's last
// retry is, which is when access ends (Stripe then cancels the
// subscription, or marks it unpaid, per the account's settings).
export type FailedPayment = {
  invoiceId: string;
  // Unix seconds.
  dueBy: number;
  nextRetry: number | null;
  amountDue: number;
  currency: string;
};

export function failedPayment(sub: Stripe.Subscription): FailedPayment | null {
  if (sub.status !== "past_due") return null;
  const invoice = sub.latest_invoice;
  if (!invoice || typeof invoice === "string" || invoice.status !== "open" || invoice.attempt_count < 1) return null;
  // Stripe's window runs from the first attempt, made when the invoice is
  // finalised. A retry already scheduled later than that wins: the window
  // setting may be out of date, and the host mustn't be told a date before it.
  const firstAttempt = invoice.status_transitions?.finalized_at ?? invoice.created;
  return {
    invoiceId: invoice.id,
    dueBy: Math.max(firstAttempt + retryWindowDays() * DAY, invoice.next_payment_attempt ?? 0),
    nextRetry: invoice.next_payment_attempt,
    amountDue: invoice.amount_remaining,
    currency: invoice.currency,
  };
}

// When a cancelled-but-still-running subscription ends.
function endsAt(sub: Stripe.Subscription, item: Stripe.SubscriptionItem): number | null {
  if (sub.status === "canceled") return null;
  if (sub.cancel_at) return sub.cancel_at;
  return sub.cancel_at_period_end ? item.current_period_end : null;
}

// Reads the customer's subscriptions from Stripe and writes the current
// state to their profile. Returns the subscription it went by.
export async function syncCustomer(
  customerId: string,
  hintUserId?: string | null
): Promise<{
  userId: string;
  subscription: Stripe.Subscription | null;
  // The profile's status before this sync, to spot a subscription ending.
  previousStatus: SubscriptionStatus | null;
  payment: FailedPayment | null;
} | null> {
  const userId = await userForCustomer(customerId, hintUserId);
  if (!userId) {
    console.warn(`Stripe customer ${customerId} isn't linked to a Host Tools account; skipped.`);
    return null;
  }

  const previousStatus = (await loadProfile(userId))?.subscription_status ?? null;
  const list = await stripe().subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 20,
    expand: ["data.latest_invoice"],
  });
  const sub = pickSubscription(list.data);
  const item = sub?.items.data[0];
  const ends = sub && item ? endsAt(sub, item) : null;
  const payment = sub ? failedPayment(sub) : null;
  await updateProfiles(
    `id=eq.${userId}`,
    sub && item
      ? {
          subscription_status: profileStatus(sub.status),
          stripe_subscription_id: sub.id,
          property_limit: Math.min(1000, Math.max(0, propertySlots(sub))),
          current_period_end: sub.status === "canceled" ? null : toIso(item.current_period_end),
          cancel_at: ends ? toIso(ends) : null,
          payment_failed_invoice: payment?.invoiceId ?? null,
          payment_due_by: payment ? toIso(payment.dueBy) : null,
        }
      : {
          subscription_status: "none",
          stripe_subscription_id: null,
          current_period_end: null,
          cancel_at: null,
          payment_failed_invoice: null,
          payment_due_by: null,
        }
  );
  // When access ended (supabase/retention.sql): the account and its data
  // are deleted 30 days later unless they resubscribe (lib/retention.ts).
  const status: SubscriptionStatus = sub && item ? profileStatus(sub.status) : "none";
  if (isEntitled(status)) {
    await updateProfiles(`id=eq.${userId}&access_ended_at=not.is.null`, { access_ended_at: null });
  } else if (isEntitled(previousStatus ?? "none") || status === "cancelled" || status === "unpaid") {
    // Keeps the first time it ended, if Stripe tells us more than once.
    await updateProfiles(`id=eq.${userId}&access_ended_at=is.null`, { access_ended_at: new Date().toISOString() });
  }
  return { userId, subscription: sub, previousStatus, payment };
}

// Price objects only change when a new one is made, so they're cached.
const prices = new Map<string, Promise<Stripe.Price>>();

function loadPrice(id: string): Promise<Stripe.Price> {
  let price = prices.get(id);
  if (!price) {
    price = stripe().prices.retrieve(id, { expand: ["tiers"] });
    price.catch(() => prices.delete(id));
    prices.set(id, price);
  }
  return price;
}

// What Stripe charges for `quantity` units of a price, in cents. Handles
// the graduated tiers scripts/stripe-setup.ts creates, and plain per-unit
// prices.
export function priceAmount(price: Stripe.Price, quantity: number): number {
  if (price.billing_scheme !== "tiered" || !price.tiers) return (price.unit_amount ?? 0) * quantity;
  if (price.tiers_mode === "volume") {
    const tier = price.tiers.find((t) => t.up_to === null || quantity <= t.up_to) ?? price.tiers[price.tiers.length - 1];
    return (tier.flat_amount ?? 0) + (tier.unit_amount ?? 0) * quantity;
  }
  let total = 0;
  let counted = 0;
  for (const tier of price.tiers) {
    const units = Math.min(quantity, tier.up_to ?? Infinity) - counted;
    if (units <= 0) break;
    total += (tier.flat_amount ?? 0) + (tier.unit_amount ?? 0) * units;
    counted += units;
  }
  return total;
}

// The coupons on a subscription (the founding member one, normally). The
// subscription lists only discount ids unless they're expanded.
async function subscriptionCoupons(sub: Stripe.Subscription): Promise<Stripe.Coupon[]> {
  if (!sub.discounts?.length) return [];
  const discounts = sub.discounts.every((d) => typeof d !== "string")
    ? (sub.discounts as Stripe.Discount[])
    : ((await stripe().subscriptions.retrieve(sub.id, { expand: ["discounts.source.coupon"] })).discounts as Stripe.Discount[]);
  const coupons: Stripe.Coupon[] = [];
  for (const d of discounts) {
    const c = d.source?.coupon;
    if (c) coupons.push(typeof c === "string" ? await stripe().coupons.retrieve(c) : c);
  }
  return coupons;
}

// The subscription as the Billing page shows it.
export async function describeSubscription(sub: Stripe.Subscription): Promise<Subscription> {
  const item = sub.items.data[0];
  const quantity = item.quantity ?? 1;
  const price = await loadPrice(item.price.id);
  const ends = endsAt(sub, item);
  const coupons = await subscriptionCoupons(sub);
  const gross = priceAmount(price, quantity);
  // Amount-off coupons in the price's currency (the founding member one).
  const amountOff = coupons
    .filter((c) => c.amount_off && c.currency === price.currency)
    .reduce((sum, c) => sum + (c.amount_off ?? 0), 0);
  // Percent-off coupons (none today, but one could be added in Stripe).
  const percentOff = coupons.reduce((sum, c) => sum + (c.percent_off ?? 0), 0);
  const total = Math.max(0, Math.round((gross - amountOff) * (1 - Math.min(100, percentOff) / 100)));
  const first = priceAmount(price, 1);
  return {
    status: profileStatus(sub.status),
    properties: quantity,
    slots: propertySlots(sub),
    monthlyTotal: total / 100,
    prices: {
      first: Math.max(0, first - amountOff) / 100,
      additional: (priceAmount(price, 2) - first) / 100,
    },
    foundingMember: coupons.some((c) => c.id === FOUNDING_OFFER.couponId),
    nextBillingDate: sub.status === "canceled" || ends ? null : toNzDate(item.current_period_end),
    cancelAt: ends ? toNzDate(ends) : null,
  };
}
