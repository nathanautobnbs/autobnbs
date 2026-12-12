// Server-only: the numbers on the admin overview (/admin). Profiles and
// properties from Supabase, subscriptions and prices from Stripe, put
// together and cached for a few minutes so the page loads quickly.

import type Stripe from "stripe";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { stripe } from "@/lib/stripe/server";
import { describeSubscription, pickSubscription } from "./stripeSync";

export type AdminStatus = "active" | "past_due" | "cancelling" | "cancelled" | "none";

export type AdminCustomer = {
  userId: string;
  name: string;
  email: string;
  status: AdminStatus;
  // Stripe marked it unpaid after its retries (shown as past due).
  unpaid: boolean;
  // Properties added in Host Tools, and how many the plan pays for.
  properties: number;
  slots: number | null;
  // What the plan charges each month at its quantity, after the founding
  // discount, before GST. Null once it's ended.
  monthly: number | null;
  founding: boolean;
  signedUpAt: string;
  // New Zealand dates (YYYY-MM-DD).
  nextBillingDate: string | null;
  endsOn: string | null;
  // When access ends if a failed payment isn't sorted (ISO).
  paymentDueBy: string | null;
  stripeUrl: string | null;
};

export type AdminOverview = {
  generatedAt: string;
  summary: {
    activeSubscribers: number;
    totalProperties: number;
    paidSlots: number;
    mrr: number;
    foundingMembers: number;
    pastDue: number;
    cancelling: number;
  };
  customers: AdminCustomer[];
};

type ProfileRow = {
  id: string;
  name: string;
  email: string;
  created_at: string;
  subscription_status: string;
  stripe_customer_id: string | null;
  payment_due_by: string | null;
};

const CACHE_MS = 3 * 60 * 1000;
let cache: { at: number; data: Promise<AdminOverview> } | null = null;

// Cached for CACHE_MS; `fresh` skips the cache (the page's Refresh link).
export function adminOverview(fresh = false): Promise<AdminOverview> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const data = build();
  cache = { at: Date.now(), data };
  data.catch(() => {
    if (cache?.data === data) cache = null;
  });
  return data;
}

async function getAll<T>(path: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await supabaseRest(`${path}&limit=1000&offset=${offset}`, { method: "GET" });
    const page = (await res.json()) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

function stripeDashboardUrl(customerId: string): string {
  const test = /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? "");
  return `https://dashboard.stripe.com/${test ? "test/" : ""}customers/${customerId}`;
}

async function build(): Promise<AdminOverview> {
  const [profiles, properties, subscriptions] = await Promise.all([
    getAll<ProfileRow>(
      "profiles?select=id,name,email,created_at,subscription_status,stripe_customer_id,payment_due_by&order=created_at.desc"
    ),
    getAll<{ user_id: string }>("properties?select=user_id"),
    stripe()
      .subscriptions.list({ status: "all", limit: 100, expand: ["data.discounts.source.coupon"] })
      .autoPagingToArray({ limit: 10_000 }),
  ]);

  const propertyCount = new Map<string, number>();
  for (const p of properties) propertyCount.set(p.user_id, (propertyCount.get(p.user_id) ?? 0) + 1);

  const byCustomer = new Map<string, Stripe.Subscription[]>();
  for (const sub of subscriptions) {
    const id = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    byCustomer.set(id, [...(byCustomer.get(id) ?? []), sub]);
  }

  const customers: AdminCustomer[] = [];
  for (const p of profiles) {
    let subs = p.stripe_customer_id ? (byCustomer.get(p.stripe_customer_id) ?? []) : [];
    // Not in the full list but should have one: ask for the customer's own.
    // (Stripe leaves test clock subscriptions out of the full list.)
    if (p.stripe_customer_id && subs.length === 0 && p.subscription_status !== "none") {
      subs = (
        await stripe().subscriptions.list({
          customer: p.stripe_customer_id,
          status: "all",
          limit: 20,
          expand: ["data.discounts.source.coupon"],
        })
      ).data;
    }
    const sub = pickSubscription(subs);
    // Only hosts who've had a subscription: everyone else hasn't paid yet.
    if (!sub && p.subscription_status === "none") continue;
    const details = sub ? await describeSubscription(sub) : null;
    const live = !!sub && ["active", "trialing", "past_due", "unpaid"].includes(sub.status);
    const status: AdminStatus = !sub
      ? p.subscription_status === "cancelled"
        ? "cancelled"
        : "none"
      : sub.status === "past_due" || sub.status === "unpaid"
        ? "past_due"
        : !live
          ? "cancelled"
          : details?.cancelAt
            ? "cancelling"
            : "active";
    // Incomplete subscriptions (first payment never went through) aren't customers.
    if (sub && status === "cancelled" && ["incomplete", "incomplete_expired"].includes(sub.status)) continue;
    customers.push({
      userId: p.id,
      name: p.name,
      email: p.email,
      status,
      unpaid: sub?.status === "unpaid",
      properties: propertyCount.get(p.id) ?? 0,
      slots: live && details ? details.slots : null,
      monthly: live && details ? details.monthlyTotal : null,
      founding: !!details?.foundingMember,
      signedUpAt: p.created_at,
      nextBillingDate: live ? (details?.nextBillingDate ?? null) : null,
      endsOn: live ? (details?.cancelAt ?? null) : null,
      paymentDueBy: status === "past_due" ? p.payment_due_by : null,
      stripeUrl: p.stripe_customer_id ? stripeDashboardUrl(p.stripe_customer_id) : null,
    });
  }

  // Paying or about to: active, cancelling (until it ends) and past due.
  const live = customers.filter((c) => c.status === "active" || c.status === "cancelling" || c.status === "past_due");
  const withAccess = customers.filter((c) => c.status === "active" || c.status === "cancelling");
  return {
    generatedAt: new Date().toISOString(),
    summary: {
      activeSubscribers: withAccess.length,
      totalProperties: live.reduce((n, c) => n + c.properties, 0),
      paidSlots: live.reduce((n, c) => n + (c.slots ?? 0), 0),
      mrr: Math.round(live.reduce((n, c) => n + (c.unpaid ? 0 : (c.monthly ?? 0)), 0) * 100) / 100,
      foundingMembers: live.filter((c) => c.founding).length,
      pastDue: customers.filter((c) => c.status === "past_due").length,
      cancelling: customers.filter((c) => c.status === "cancelling").length,
    },
    customers,
  };
}
