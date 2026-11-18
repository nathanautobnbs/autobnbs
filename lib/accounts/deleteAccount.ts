// Server-only: deleting a host's account (Account settings > Delete my
// account), as the Privacy Policy promises.
//
// Deleting the auth user cascades to the profile and every table keyed to
// the user (supabase/*.sql: on delete cascade). Two tables aren't keyed to
// a user: cleaner responses and chat messages hang off job ids, so they're
// deleted here first, and so are the account's photos and videos in
// storage. Billing records stay in Stripe (seven years, for tax:
// Privacy Policy §10); the Stripe customer isn't deleted.

import type Stripe from "stripe";
import { loadProfile, syncCustomer } from "@/lib/billing/stripeSync";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { notifyAdminsOfDeletedAccount } from "@/lib/guest-replies/hospitable/unlink";
import { isStripeConfigured } from "@/lib/stripe/server";
import { deleteAuthUser } from "@/lib/supabase/admin";
import { deleteMediaFolder } from "@/lib/supabase/storage";

// Subscriptions that can still charge the host.
const CHARGEABLE: Stripe.Subscription.Status[] = ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"];
const ENTITLED_OR_OWING = ["active", "trialing", "past_due", "unpaid"];

export class SubscriptionStillActiveError extends Error {
  constructor() {
    super("Cancel your subscription in Billing first.");
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Whether the host has a subscription that will bill again: one that's
// running and not set to end. A cancelled one that runs to the end of the
// period is fine. Checked live in Stripe, falling back to the profile.
export async function hasRenewingSubscription(userId: string): Promise<boolean> {
  const profile = await loadProfile(userId);
  if (!profile) return false;
  if (profile.stripe_customer_id && isStripeConfigured()) {
    const synced = await syncCustomer(profile.stripe_customer_id, userId);
    const sub = synced?.subscription;
    return !!sub && CHARGEABLE.includes(sub.status) && !sub.cancel_at_period_end && !sub.cancel_at;
  }
  if (!ENTITLED_OR_OWING.includes(profile.subscription_status)) return false;
  const rows = (await (
    await supabaseRest(`profiles?id=eq.${userId}&select=cancel_at`, { method: "GET" })
  ).json()) as { cancel_at: string | null }[];
  return !rows[0]?.cancel_at;
}

async function jobKeys(userId: string): Promise<string[]> {
  const res = await supabaseRest(`cleaning_jobs?user_id=eq.${userId}&select=job_key`, { method: "GET" }).catch(() => null);
  if (!res) return [];
  return ((await res.json()) as { job_key: string }[]).map((r) => r.job_key).filter((k) => /^[\w:-]{1,120}$/.test(k));
}

async function ids(table: "properties" | "manual_jobs", userId: string): Promise<string[]> {
  const res = await supabaseRest(`${table}?user_id=eq.${userId}&select=id`, { method: "GET" });
  return ((await res.json()) as { id: string }[]).map((r) => r.id).filter((id) => UUID_RE.test(id));
}

// Cleaner responses and chat messages for every job on the host's
// properties ("<propertyId>:<date>") and manual jobs ("manual:<id>").
async function deleteCleanerRecords(userId: string): Promise<void> {
  const [propertyIds, manualIds, keys] = await Promise.all([ids("properties", userId), ids("manual_jobs", userId), jobKeys(userId)]);
  const filters = Array.from(
    new Set([
      ...propertyIds.map((id) => `job_id.like.${id}:*`),
      ...manualIds.map((id) => `job_id.eq.manual:${id}`),
      ...keys.filter((k) => k.startsWith("manual:")).map((k) => `job_id.eq.${k}`),
    ])
  );
  for (let i = 0; i < filters.length; i += 40) {
    const or = encodeURIComponent(`(${filters.slice(i, i + 40).join(",")})`);
    for (const table of ["cleaning_messages", "cleaning_responses"]) {
      await supabaseRest(`${table}?or=${or}`, { method: "DELETE" });
    }
  }
}

export async function deleteAccount(user: { id: string; email: string | null }): Promise<void> {
  if (!UUID_RE.test(user.id)) throw new Error("Invalid user id.");
  if (await hasRenewingSubscription(user.id)) throw new SubscriptionStillActiveError();

  const profile = await loadProfile(user.id);
  // Before anything is deleted, so a failed email stops it here.
  await notifyAdminsOfDeletedAccount({ id: user.id, name: profile?.name ?? "", email: profile?.email || user.email || "" });
  await deleteCleanerRecords(user.id);
  // Saved photos and walkthrough videos are files, not rows, so they don't
  // cascade. Before the login goes, so a failure can be retried.
  await deleteMediaFolder(user.id).catch((err) => {
    // No bucket yet (supabase/property_profiles.sql not run): nothing to delete.
    if (!/bucket not found|404/i.test(String(err))) throw err;
  });
  await deleteAuthUser(user.id);
}
