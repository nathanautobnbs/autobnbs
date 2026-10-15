import type { ISODate } from "@/lib/cleaning/types";
import { clampProperties } from "./plans";
import { firstOfNextMonth } from "./usage";

export type SubscriptionStatus = "active" | "past_due" | "cancelled";

export type Subscription = {
  status: SubscriptionStatus;
  // The Stripe subscription item's quantity.
  properties: number;
  nextBillingDate: ISODate;
};

// Everything the Billing page reads or changes about the subscription goes
// through here. A Stripe version would call our own API routes (which hold
// the secret key): load the customer's subscription, update the item's
// quantity, and create Billing Portal sessions for payment details and
// cancelling. Swap `billingSource` below; no component changes needed.
export interface BillingSource {
  // True once real billing is wired up. The page uses it to say that plan
  // changes and the account buttons don't do anything yet.
  readonly live: boolean;
  getSubscription(): Promise<Subscription>;
  updateProperties(properties: number): Promise<Subscription>;
  // A Stripe Billing Portal URL to send the host to, or null if billing
  // isn't connected yet.
  paymentMethodUrl(): Promise<string | null>;
  cancelUrl(): Promise<string | null>;
}

// In memory only, so it resets on reload.
let dummy: Subscription | null = null;

function current(): Subscription {
  dummy ??= { status: "active", properties: 3, nextBillingDate: firstOfNextMonth() };
  return dummy;
}

export const dummyBillingSource: BillingSource = {
  live: false,

  async getSubscription() {
    return { ...current() };
  },

  async updateProperties(properties) {
    dummy = { ...current(), properties: clampProperties(properties) };
    return { ...dummy };
  },

  async paymentMethodUrl() {
    return null;
  },

  async cancelUrl() {
    return null;
  },
};

export const billingSource: BillingSource = dummyBillingSource;
