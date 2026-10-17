// Server-only: uses STRIPE_SECRET_KEY. Never import from a client component.

import Stripe from "stripe";

export class StripeNotConfiguredError extends Error {}

// Pinned so a Stripe-side default change can't alter response shapes.
const API_VERSION = "2026-08-26.dahlia";

let client: Stripe | null = null;

export function isStripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_HOST_TOOLS_PRICE_ID;
}

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new StripeNotConfiguredError("STRIPE_SECRET_KEY is missing.");
  client ??= new Stripe(key, {
    apiVersion: API_VERSION,
    maxNetworkRetries: 2,
    appInfo: { name: "AutoBNBs Host Tools" },
  });
  return client;
}

// The Host Tools price (graduated tiers, quantity = properties), created
// by scripts/stripe-setup.ts.
export function hostToolsPriceId(): string {
  const id = process.env.STRIPE_HOST_TOOLS_PRICE_ID;
  if (!id) throw new StripeNotConfiguredError("STRIPE_HOST_TOOLS_PRICE_ID is missing.");
  return id;
}

// The Customer Portal configuration from scripts/stripe-setup.ts (payment
// methods, invoices and cancelling, but not plan changes, which the Billing
// page handles). Without it Stripe uses the account's default portal.
export function portalConfigurationId(): string | undefined {
  return process.env.STRIPE_PORTAL_CONFIGURATION_ID || undefined;
}
