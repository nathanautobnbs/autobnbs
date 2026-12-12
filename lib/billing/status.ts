import type { ISODate } from "@/lib/cleaning/types";
import type { PlanPrices } from "./plans";

// profiles.subscription_status. The server sets it from the Stripe
// subscription; see lib/billing/stripeSync.ts for the mapping.
export type SubscriptionStatus = "none" | "trialing" | "active" | "past_due" | "unpaid" | "cancelled";

// Statuses that open the dashboard. past_due counts while Stripe retries a
// failed payment, so a declined card doesn't lock a host out straight away.
export const ENTITLED_STATUSES: readonly SubscriptionStatus[] = ["active", "trialing", "past_due"];

export function isEntitled(status: string | null | undefined): boolean {
  return ENTITLED_STATUSES.includes(status as SubscriptionStatus);
}

// The host's subscription as the Billing page shows it, read live from Stripe.
export type Subscription = {
  status: SubscriptionStatus;
  // The subscription item's quantity: how many properties the plan bills
  // for from the next billing date.
  properties: number;
  // How many properties the host can have now. Higher than `properties`
  // after a removal, until the next billing date.
  slots: number;
  // What Stripe will charge each month at this quantity, in dollars, before
  // GST and after any discount.
  monthlyTotal: number;
  // This subscription's own prices, from its Stripe price (which may be an
  // older one than plans.ts) less any amount-off discount on the first
  // property.
  prices: PlanPrices;
  // Subscribed with the founding member coupon (FOUNDING_OFFER).
  foundingMember: boolean;
  // Null once the subscription has ended.
  nextBillingDate: ISODate | null;
  // Set after the host cancels: the last day of the subscription.
  cancelAt: ISODate | null;
};
