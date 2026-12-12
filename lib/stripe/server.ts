// Server-only: uses STRIPE_SECRET_KEY. Never import from a client component.

import Stripe from "stripe";

export class StripeNotConfiguredError extends Error {}

// Pinned so a Stripe-side default change can't alter response shapes.
const API_VERSION = "2026-08-26.dahlia";

let client: Stripe | null = null;

// GST is required: AUTOBNBS LIMITED is GST-registered, so billing stays
// off rather than charge without it or issue invoices without the number.
export function isStripeConfigured(): boolean {
  return (
    !!process.env.STRIPE_SECRET_KEY &&
    !!process.env.STRIPE_HOST_TOOLS_PRICE_ID &&
    !!process.env.STRIPE_GST_TAX_RATE_ID &&
    !!process.env.GST_NUMBER?.trim()
  );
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

// The 15% New Zealand GST tax rate from scripts/stripe-setup.ts, applied to
// the subscription item and to the one-off "add properties" invoice items.
export function gstTaxRateIds(): string[] {
  const id = process.env.STRIPE_GST_TAX_RATE_ID;
  if (!id) throw new StripeNotConfiguredError("STRIPE_GST_TAX_RATE_ID is missing.");
  return [id];
}

// Every invoice shows AutoBNBs' GST number, as a custom field on the
// Stripe customer (Stripe copies the customer's custom fields onto each of
// their invoices, including the first one from Checkout).
export const GST_NUMBER_FIELD = "GST number";

export function gstNumberField(): { name: string; value: string } {
  const value = process.env.GST_NUMBER?.trim();
  if (!value) throw new StripeNotConfiguredError("GST_NUMBER is missing.");
  return { name: GST_NUMBER_FIELD, value: value.slice(0, 140) };
}

// The Customer Portal configuration from scripts/stripe-setup.ts (payment
// methods, invoices and cancelling, but not plan changes, which the Billing
// page handles). Without it Stripe uses the account's default portal.
export function portalConfigurationId(): string | undefined {
  return process.env.STRIPE_PORTAL_CONFIGURATION_ID || undefined;
}
