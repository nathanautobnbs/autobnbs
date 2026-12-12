// Server-only: changing how many properties a subscription covers.
//
// No proration either way:
//
// - Adding: each added property is charged in full now (the plan's
//   additional-property price) on a one-off invoice, paid straight away.
//   Only once that's paid does the subscription's quantity go up, so the
//   extra slots unlock then. Renewals bill the new quantity in full.
// - Removing: the quantity goes down now, so the next renewal bills the
//   lower amount, with no refund for the current period. The slots already
//   paid for stay until the next billing date (heldSlots in stripeSync.ts).
//
// The price comes from lib/billing/plans.ts, the same numbers the Stripe
// price was created from (scripts/stripe-setup.ts). Both the one-off
// invoice and the subscription item carry the GST tax rate; setting it on
// every quantity change also adds GST to subscriptions started before it
// existed.

import Stripe from "stripe";
import { HOST_TOOLS_PLAN } from "@/lib/billing/plans";
import { gstTaxRateIds, stripe } from "@/lib/stripe/server";
import { heldSlots, propertySlots } from "./stripeSync";

// invoice.metadata.host_tools_action on the one-off invoices made here, so
// the webhook can finish the change if this request didn't.
export const ADD_PROPERTIES_ACTION = "add_properties";

export class PlanChangePaymentError extends Error {}

const plural = (n: number) => `${n} ${n === 1 ? "property" : "properties"}`;

// What adding properties costs now, in cents: slots the host already has
// (kept after a removal, until the next billing date) are free to take back.
export function additionCharge(sub: Stripe.Subscription, properties: number): { units: number; amount: number } {
  const units = Math.max(0, properties - propertySlots(sub));
  return { units, amount: units * Math.round(HOST_TOOLS_PLAN.additionalPropertyPrice * 100) };
}

// Raises the quantity with no proration. Only goes from `from` to `to`, so
// running it twice (here and from the webhook) changes it once.
export async function applyAddition(subscriptionId: string, from: number, to: number): Promise<Stripe.Subscription> {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const item = sub.items.data[0];
  const quantity = item.quantity ?? 1;
  if (quantity >= to) return sub;
  if (quantity !== from) {
    throw new Error(`Subscription ${sub.id} is at ${quantity}, expected ${from} before adding up to ${to}.`);
  }
  const held = heldSlots(sub);
  return stripe().subscriptions.update(sub.id, {
    items: [{ id: item.id, quantity: to, tax_rates: gstTaxRateIds() }],
    proration_behavior: "none",
    // Back up to (or past) the kept slots: nothing is held any more.
    ...(held && to >= held.quantity ? { metadata: { held_quantity: "", held_until: "" } } : {}),
  });
}

// Charges for the added properties on a one-off invoice and pays it now
// with the subscription's card. Throws PlanChangePaymentError (with a
// message for the host) if the payment doesn't go through; the invoice is
// voided then, so it isn't retried or charged later.
async function chargeForAddition(
  sub: Stripe.Subscription,
  userId: string,
  units: number,
  amount: number,
  to: number
): Promise<void> {
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const paymentMethod =
    typeof sub.default_payment_method === "string" ? sub.default_payment_method : sub.default_payment_method?.id;
  const metadata = {
    host_tools_action: ADD_PROPERTIES_ACTION,
    user_id: userId,
    subscription: sub.id,
    from_quantity: String(sub.items.data[0].quantity ?? 1),
    to_quantity: String(to),
  };

  const invoice = await stripe().invoices.create({
    customer,
    collection_method: "charge_automatically",
    auto_advance: false,
    // Only the item below, not anything else waiting for the next bill.
    pending_invoice_items_behavior: "exclude",
    currency: HOST_TOOLS_PLAN.currency.toLowerCase(),
    description: `Adding ${plural(units)} to your ${HOST_TOOLS_PLAN.name} plan`,
    default_payment_method: paymentMethod,
    metadata,
  });
  await stripe().invoiceItems.create({
    customer,
    invoice: invoice.id,
    currency: HOST_TOOLS_PLAN.currency.toLowerCase(),
    amount,
    tax_rates: gstTaxRateIds(),
    description: `${units} × additional property (${HOST_TOOLS_PLAN.currency} ${HOST_TOOLS_PLAN.additionalPropertyPrice} each), ${HOST_TOOLS_PLAN.name}`,
    metadata,
  });
  await stripe().invoices.finalizeInvoice(invoice.id, { auto_advance: false });

  let paid: Stripe.Invoice | null = null;
  let declined: string | null = null;
  try {
    paid = await stripe().invoices.pay(invoice.id, paymentMethod ? { payment_method: paymentMethod } : {});
  } catch (err) {
    // A decline ("Your card was declined.") is written for the customer.
    if (!(err instanceof Stripe.errors.StripeCardError)) {
      await stripe().invoices.voidInvoice(invoice.id).catch(() => {});
      throw err;
    }
    declined = err.message;
  }
  if (paid?.status === "paid") return;

  await stripe().invoices.voidInvoice(invoice.id).catch((err) => console.error(`Voiding ${invoice.id} failed:`, err));
  throw new PlanChangePaymentError(
    `${declined ?? "The payment didn't go through."} You haven't been charged and your plan hasn't changed. Update your payment method and try again.`
  );
}

// Adds properties: charge first, then raise the quantity.
export async function addProperties(sub: Stripe.Subscription, userId: string, properties: number): Promise<Stripe.Subscription> {
  const from = sub.items.data[0].quantity ?? 1;
  const { units, amount } = additionCharge(sub, properties);
  if (units > 0) await chargeForAddition(sub, userId, units, amount, properties);
  return applyAddition(sub.id, from, properties);
}

// Removes properties: bills the lower quantity from the next billing date,
// keeping the current slots until then.
export async function removeProperties(sub: Stripe.Subscription, properties: number): Promise<Stripe.Subscription> {
  const item = sub.items.data[0];
  return stripe().subscriptions.update(sub.id, {
    items: [{ id: item.id, quantity: properties, tax_rates: gstTaxRateIds() }],
    proration_behavior: "none",
    metadata: {
      held_quantity: String(propertySlots(sub)),
      held_until: String(heldSlots(sub)?.until ?? item.current_period_end),
    },
  });
}
