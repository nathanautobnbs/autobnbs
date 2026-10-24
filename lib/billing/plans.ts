// Every Host Tools price lives here. The dashboard Billing page, the
// Walkthrough Builder cap and the public /pricing calculator all read from
// this file, so a price change is a one-line edit.
//
// Stripe: one subscription item with quantity = number of properties, on a
// price using graduated tiered pricing (tier 1: up to 1 unit at
// firstPropertyPrice; tier 2: every unit after at additionalPropertyPrice).
// That makes Stripe's invoice match monthlyTotal() below. scripts/
// stripe-setup.ts creates that price from these numbers; its id goes in
// STRIPE_HOST_TOOLS_PRICE_ID. Stripe prices can't be edited, so after
// changing a price here, run the script again and update that variable
// (existing subscribers stay on the old price until moved).
export const HOST_TOOLS_PLAN = {
  name: "Host Tools",
  currency: "NZD",
  interval: "month",
  firstPropertyPrice: 120,
  additionalPropertyPrice: 50,
  // Monthly usage limits, per account (not per property). They reset on
  // the 1st, New Zealand time, and are enforced by the API routes (see
  // lib/billing/usageLimits.ts and supabase/usage.sql).
  walkthroughVideosPerMonth: 3,
  aiEnhancesPerMonth: 100,
  // A full optimisation is all five sections; regenerating one section
  // counts as a fifth of one.
  listingOptimisationsPerMonth: 50,
  // Cleaning job emails plus chat emails to cleaners.
  cleaningEmailsPerMonth: 300,
  // New Zealand GST. AUTOBNBS LIMITED is GST-registered: Stripe adds it to
  // every invoice through the tax rate scripts/stripe-setup.ts creates
  // (STRIPE_GST_TAX_RATE_ID), and invoices show GST_NUMBER.
  gstRate: 0.15,
  // false: the prices above exclude GST and show as "+ GST"; true: they
  // include it and show as "incl. GST".
  pricesIncludeGst: false,
  minProperties: 1,
  maxProperties: 50,
} as const;

export const INCLUDED_TOOLS: { name: string; detail: string }[] = [
  {
    name: "Cleaning Scheduler",
    detail: `Cleaners booked around every check-out, up to ${HOST_TOOLS_PLAN.cleaningEmailsPerMonth} cleaner emails a month`,
  },
  {
    name: "Listing Optimiser",
    detail: `Sharper titles, descriptions and amenities, ${HOST_TOOLS_PLAN.listingOptimisationsPerMonth} optimisations a month`,
  },
  {
    name: "Image Refinery",
    detail: `Enhanced, well-ordered listing photos, ${HOST_TOOLS_PLAN.aiEnhancesPerMonth} AI enhances a month`,
  },
  {
    name: "Walkthrough Builder",
    detail: `${HOST_TOOLS_PLAN.walkthroughVideosPerMonth} AI walkthrough videos a month`,
  },
  { name: "Event Finder", detail: "Local events that drive demand" },
  { name: "AI Guest Replies", detail: "AI answers guest questions from your house info" },
];

export function clampProperties(count: number): number {
  if (!Number.isFinite(count)) return HOST_TOOLS_PLAN.minProperties;
  return Math.min(HOST_TOOLS_PLAN.maxProperties, Math.max(HOST_TOOLS_PLAN.minProperties, Math.round(count)));
}

export function monthlyTotal(properties: number): number {
  const n = clampProperties(properties);
  return HOST_TOOLS_PLAN.firstPropertyPrice + (n - 1) * HOST_TOOLS_PLAN.additionalPropertyPrice;
}

// Whole dollars show without cents: "$120", "$1,240".
export function formatPrice(amount: number): string {
  return new Intl.NumberFormat("en-NZ", {
    style: "currency",
    currency: HOST_TOOLS_PLAN.currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function gstLabel(): string {
  return HOST_TOOLS_PLAN.pricesIncludeGst ? "incl. GST" : "+ GST";
}

// What the host pays for a price from this file, GST included, to the
// cent (Stripe works the GST out the same way, on each invoice line).
export function withGst(amount: number): number {
  if (HOST_TOOLS_PLAN.pricesIncludeGst) return amount;
  return Math.round(amount * (1 + HOST_TOOLS_PLAN.gstRate) * 100) / 100;
}

// e.g. "$120 + GST = $138".
export function gstTotal(amount: number): string {
  if (HOST_TOOLS_PLAN.pricesIncludeGst) return `${formatPrice(amount)} incl. GST`;
  return `${formatPrice(amount)} + GST = ${formatPrice(withGst(amount))}`;
}

// e.g. "$120 + 2 × $50 = $220", or just "$120" for one property.
export function priceBreakdown(properties: number): string {
  const n = clampProperties(properties);
  const first = formatPrice(HOST_TOOLS_PLAN.firstPropertyPrice);
  if (n === 1) return first;
  const extra = n - 1;
  return `${first} + ${extra} × ${formatPrice(HOST_TOOLS_PLAN.additionalPropertyPrice)} = ${formatPrice(monthlyTotal(n))}`;
}

// priceBreakdown() with the GST-inclusive total: "$120 + 2 × $50 = $220 +
// GST = $253", or "$120 + GST = $138" for one property.
export function priceBreakdownWithGst(properties: number): string {
  const breakdown = priceBreakdown(properties);
  if (HOST_TOOLS_PLAN.pricesIncludeGst) return `${breakdown} incl. GST`;
  return `${breakdown} + GST = ${formatPrice(withGst(monthlyTotal(properties)))}`;
}
