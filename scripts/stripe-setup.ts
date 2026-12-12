// Creates the Stripe objects Host Tools billing needs, from the prices in
// lib/billing/plans.ts:
//
//   - a "Host Tools" product
//   - one monthly NZD price with graduated tiers: unit 1 at the first-property
//     price, every unit after at the additional-property price. A
//     subscription has one item on it with quantity = number of properties,
//     so changing the plan is just a quantity change, prorated by Stripe.
//   - a 15% New Zealand GST tax rate (exclusive or inclusive to match
//     pricesIncludeGst), added to the subscription and to the one-off
//     "add properties" invoices.
//   - the founding member coupon (FOUNDING_OFFER in plans.ts): a fixed
//     amount off every month, forever, added at checkout while the offer
//     runs.
//   - a Customer Portal configuration for updating the card, seeing
//     invoices and cancelling (plan changes happen on the Billing page).
//
// Run it once per Stripe account / sandbox:  npm run stripe:setup
// It reads STRIPE_SECRET_KEY from .env.local, finds anything it made
// before instead of making duplicates, and prints the env vars to add.
// Refuses live keys unless run with --live.

import Stripe from "stripe";

type Plans = typeof import("../lib/billing/plans");

const APP = "autobnbs_host_tools";
const PRODUCT_ID = "autobnbs_host_tools";

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

async function main() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // No .env.local: fall back to the shell's environment.
  }
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) fail("STRIPE_SECRET_KEY is missing. Add your test secret key (sk_test_…) to .env.local first.");
  if (/^(sk|rk)_live_/.test(key) && !process.argv.includes("--live")) {
    fail("That's a live-mode key. Use a test key, or run with --live if you really mean to set up live mode.");
  }

  // Node runs this file directly (type stripping), so plans.ts is loaded by
  // its real file name.
  const {
    HOST_TOOLS_PLAN: plan,
    FOUNDING_OFFER: founding,
    FOUNDING_DISCOUNT: foundingDiscount,
  } = (await import(new URL("../lib/billing/plans.ts", import.meta.url).href)) as Plans;
  const stripe = new Stripe(key, { apiVersion: "2026-08-26.dahlia" });
  const currency = plan.currency.toLowerCase();
  const first = Math.round(plan.firstPropertyPrice * 100);
  const extra = Math.round(plan.additionalPropertyPrice * 100);

  // Product
  let product: Stripe.Product;
  try {
    product = await stripe.products.retrieve(PRODUCT_ID);
    console.log(`Product: found ${product.id}`);
  } catch (err) {
    if (!(err instanceof Stripe.errors.StripeInvalidRequestError) || err.code !== "resource_missing") throw err;
    product = await stripe.products.create({
      id: PRODUCT_ID,
      name: `AutoBNBs ${plan.name}`,
      description: "Cleaning Scheduler, Listing Optimiser, Image Refinery, Walkthrough Builder, Event Finder and AI Guest Replies.",
      metadata: { app: APP },
    });
    console.log(`Product: created ${product.id}`);
  }

  // Price. The lookup key includes the amounts, so new prices in plans.ts
  // get a new Stripe price (prices can't be edited) rather than reusing
  // the old one.
  const lookupKey = `host_tools_monthly_${currency}_${first}_${extra}`;
  const existing = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  let price = existing.data[0];
  if (price) {
    console.log(`Price: found ${price.id} (${lookupKey})`);
  } else {
    price = await stripe.prices.create({
      product: product.id,
      currency,
      recurring: { interval: "month" },
      billing_scheme: "tiered",
      tiers_mode: "graduated",
      tiers: [
        { up_to: 1, unit_amount: first },
        { up_to: "inf", unit_amount: extra },
      ],
      tax_behavior: plan.pricesIncludeGst ? "inclusive" : "exclusive",
      lookup_key: lookupKey,
      nickname: `${plan.currency} ${plan.firstPropertyPrice} first property + ${plan.additionalPropertyPrice} each extra, monthly`,
      metadata: { app: APP },
    });
    console.log(`Price: created ${price.id} (${lookupKey})`);
  }

  // GST. Tax rates can't change percentage once made, so a different rate
  // in plans.ts gets a new one.
  const percentage = Math.round(plan.gstRate * 10000) / 100;
  const inclusive = plan.pricesIncludeGst;
  const taxRates = await stripe.taxRates.list({ active: true, limit: 100 });
  let gst = taxRates.data.find(
    (r) => r.metadata?.app === APP && r.percentage === percentage && r.inclusive === inclusive && r.country === "NZ"
  );
  if (gst) {
    console.log(`GST tax rate: found ${gst.id} (${percentage}%)`);
  } else {
    gst = await stripe.taxRates.create({
      display_name: "GST",
      description: `New Zealand GST ${percentage}%`,
      percentage,
      inclusive,
      country: "NZ",
      jurisdiction: "NZ",
      tax_type: "gst",
      metadata: { app: APP },
    });
    console.log(`GST tax rate: created ${gst.id} (${percentage}%)`);
  }

  // Founding member coupon. Coupons can't change amount once made, so if
  // the first-property price changes, the old coupon has to be deleted in
  // the Dashboard (subscriptions already using it keep their discount).
  const couponAmount = Math.round(foundingDiscount * 100);
  let coupon: Stripe.Coupon | null = null;
  try {
    coupon = await stripe.coupons.retrieve(founding.couponId);
  } catch (err) {
    if (!(err instanceof Stripe.errors.StripeInvalidRequestError) || err.code !== "resource_missing") throw err;
  }
  if (coupon) {
    if (coupon.amount_off !== couponAmount || coupon.currency !== currency || coupon.duration !== "forever") {
      fail(
        `Coupon ${coupon.id} exists but isn't ${plan.currency} ${foundingDiscount} off forever. Delete it in the Stripe Dashboard (Product catalogue > Coupons) and run this again.`
      );
    }
    console.log(`Coupon: found ${coupon.id} (${plan.currency} ${foundingDiscount} off forever)`);
  } else {
    coupon = await stripe.coupons.create({
      id: founding.couponId,
      // Shown on invoices. Stripe allows 40 characters, so this is the short
      // form of "30% off your first property for life".
      name: `${founding.name}: ${founding.percentOffFirstProperty}% off first property`,
      amount_off: couponAmount,
      currency,
      duration: "forever",
      applies_to: { products: [product.id] },
      metadata: { app: APP },
    });
    console.log(`Coupon: created ${coupon.id} (${plan.currency} ${foundingDiscount} off forever)`);
  }

  // Customer Portal
  const features: Stripe.BillingPortal.ConfigurationCreateParams.Features = {
    customer_update: { enabled: true, allowed_updates: ["email", "name", "address"] },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: {
      enabled: true,
      // Keeps access until the end of the period they've paid for.
      mode: "at_period_end",
      cancellation_reason: {
        enabled: true,
        options: ["too_expensive", "missing_features", "switched_service", "unused", "other"],
      },
    },
    // Done on the dashboard's Billing page instead.
    subscription_update: { enabled: false },
  };
  const businessProfile = { headline: `AutoBNBs ${plan.name}: manage your plan and payment details.` };
  const configs = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  let portal = configs.data.find((c) => c.metadata?.app === APP);
  if (portal) {
    portal = await stripe.billingPortal.configurations.update(portal.id, { features, business_profile: businessProfile });
    console.log(`Customer Portal: updated ${portal.id}`);
  } else {
    portal = await stripe.billingPortal.configurations.create({
      features,
      business_profile: businessProfile,
      metadata: { app: APP },
    });
    console.log(`Customer Portal: created ${portal.id}`);
  }

  console.log(`
Add these to .env.local (and to Vercel's environment variables):

STRIPE_HOST_TOOLS_PRICE_ID=${price.id}
STRIPE_GST_TAX_RATE_ID=${gst.id}
STRIPE_PORTAL_CONFIGURATION_ID=${portal.id}

and GST_NUMBER (AutoBNBs' GST number, shown on every invoice) if it isn't there yet.
`);
}

main().catch((err) => fail(`Stripe setup failed: ${err instanceof Error ? err.message : String(err)}`));
