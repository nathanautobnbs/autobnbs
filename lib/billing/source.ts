import type { Subscription } from "./status";

export type { Subscription, SubscriptionStatus } from "./status";

// Everything the Billing page reads or changes about the subscription goes
// through here. The routes behind it hold the Stripe secret key.
export interface BillingSource {
  // Null if the host has never subscribed.
  getSubscription(): Promise<Subscription | null>;
  // Changes the subscription quantity, with proration.
  updateProperties(properties: number): Promise<Subscription>;
  // Stripe Customer Portal URLs to send the host to.
  paymentMethodUrl(): Promise<string>;
  cancelUrl(): Promise<string>;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || `Something went wrong (${res.status}). Please try again.`);
  return json as T;
}

export const stripeBillingSource: BillingSource = {
  async getSubscription() {
    return (await call<{ subscription: Subscription | null }>("/api/billing/subscription")).subscription;
  },

  async updateProperties(properties) {
    const { subscription } = await call<{ subscription: Subscription }>("/api/billing/subscription", {
      method: "POST",
      body: JSON.stringify({ properties }),
    });
    return subscription;
  },

  async paymentMethodUrl() {
    return (await call<{ url: string }>("/api/billing/portal", { method: "POST", body: JSON.stringify({ action: "payment_method" }) })).url;
  },

  async cancelUrl() {
    return (await call<{ url: string }>("/api/billing/portal", { method: "POST", body: JSON.stringify({ action: "cancel" }) })).url;
  },
};

export const billingSource: BillingSource = stripeBillingSource;

// Starts Stripe Checkout for a new subscription; returns where to go.
export async function startCheckout(properties: number): Promise<string> {
  return (await call<{ url: string }>("/api/billing/checkout", { method: "POST", body: JSON.stringify({ properties }) })).url;
}
