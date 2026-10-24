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
  firstPropertyPrice: 170,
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

// Founding members offer: 30% off the first property, for as long as the
// subscription lasts (extra properties stay full price). It's the Stripe
// coupon below, a fixed amount off each month that scripts/stripe-setup.ts
// creates from these numbers, and /api/billing/checkout adds it to every
// new subscription until FOUNDING_OFFER_ENDS_AT. /pricing and /subscribe
// show a banner with a countdown until then.
export const FOUNDING_OFFER = {
  couponId: "FOUNDING30",
  name: "Founding member",
  percentOffFirstProperty: 30,
} as const;

// When the founding member offer ends, as an ISO date-time with the New
// Zealand offset, e.g. "2026-11-08T23:59:59+13:00". null: no offer.
export const FOUNDING_OFFER_ENDS_AT: string | null = null;

// How the offer is described everywhere it's shown.
export const FOUNDING_OFFER_TAGLINE = `${FOUNDING_OFFER.percentOffFirstProperty}% off your first property for life`;

// The coupon's amount off each month, in dollars: $51 off $170.
export const FOUNDING_DISCOUNT =
  Math.round(HOST_TOOLS_PLAN.firstPropertyPrice * FOUNDING_OFFER.percentOffFirstProperty) / 100;

export function foundingOfferEndsAt(): number | null {
  const ends = FOUNDING_OFFER_ENDS_AT ? Date.parse(FOUNDING_OFFER_ENDS_AT) : NaN;
  return Number.isFinite(ends) ? ends : null;
}

export function isFoundingOfferActive(now = Date.now()): boolean {
  const ends = foundingOfferEndsAt();
  return ends !== null && now < ends;
}

// "Sunday 8 November, 11:59 pm" in New Zealand time.
export function formatOfferEnd(ends: number): string {
  return new Intl.DateTimeFormat("en-NZ", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Pacific/Auckland",
  }).format(new Date(ends));
}

// When new sign-ups start paying the standard price: the second after the
// offer ends. Just the date ("Monday, 9 November") when that's midnight in
// New Zealand, otherwise with the time.
export function formatStandardPriceStart(ends: number): string {
  const start = new Date(Math.floor(ends / 1000) * 1000 + 1000);
  const time = new Intl.DateTimeFormat("en-NZ", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Pacific/Auckland",
  }).format(start);
  const date = { weekday: "long", day: "numeric", month: "long", timeZone: "Pacific/Auckland" } as const;
  if (time === "00:00") return new Intl.DateTimeFormat("en-NZ", date).format(start);
  return new Intl.DateTimeFormat("en-NZ", { ...date, hour: "numeric", minute: "2-digit" }).format(start);
}

// What the host pays per property: the plan's prices, or a subscription's
// own (an older price, or with the founding member discount taken off the
// first property).
export type PlanPrices = { first: number; additional: number };

export const LIST_PRICES: PlanPrices = {
  first: HOST_TOOLS_PLAN.firstPropertyPrice,
  additional: HOST_TOOLS_PLAN.additionalPropertyPrice,
};

export const FOUNDING_PRICES: PlanPrices = { ...LIST_PRICES, first: LIST_PRICES.first - FOUNDING_DISCOUNT };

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

export function monthlyTotal(properties: number, prices: PlanPrices = LIST_PRICES): number {
  const n = clampProperties(properties);
  return prices.first + (n - 1) * prices.additional;
}

// Whole dollars show without cents: "$170", "$1,240".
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

// e.g. "$50 + GST". Prices are shown without the GST worked out; Stripe's
// invoices show the GST itself.
export function priceWithGst(amount: number): string {
  return `${formatPrice(amount)} ${gstLabel()}`;
}

// e.g. "$170 + 2 × $50 = $270", or just "$170" for one property.
export function priceBreakdown(properties: number, prices: PlanPrices = LIST_PRICES): string {
  const n = clampProperties(properties);
  const first = formatPrice(prices.first);
  if (n === 1) return first;
  const extra = n - 1;
  return `${first} + ${extra} × ${formatPrice(prices.additional)} = ${formatPrice(monthlyTotal(n, prices))}`;
}

// priceBreakdown() with the GST label: "$170 + 2 × $50 = $270 + GST", or
// "$170 + GST" for one property. Never the GST-inclusive total.
export function priceBreakdownWithGst(properties: number, prices: PlanPrices = LIST_PRICES): string {
  return `${priceBreakdown(properties, prices)} ${gstLabel()}`;
}
