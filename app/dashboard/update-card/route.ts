import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { loadProfile, syncCustomer } from "@/lib/billing/stripeSync";
import { siteUrl } from "@/lib/cleaning/http";
import { isStripeConfigured, portalConfigurationId, stripe } from "@/lib/stripe/server";
import { getSignedInUser } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PATH = "/dashboard/update-card";

// The "Update your card" button in the failed payment emails
// (lib/billing/paymentReminders.ts) and the dashboard banner.
//
// /dashboard/update-card: a Stripe portal link expires within minutes, so
// the email links here instead. This makes a fresh one and opens the
// portal straight on updating the card. Logged-out hosts are sent to
// /login first, and come back here.
//
// /dashboard/update-card?done=1: where the portal returns once the card is
// saved. The portal only saves it; Stripe wouldn't charge it until its next
// scheduled retry, days away, so this pays the overdue invoice now.
export async function GET(req: NextRequest) {
  const base = siteUrl(req);
  const user = await getSignedInUser();
  if (!user) return NextResponse.redirect(`${base}/login?next=${encodeURIComponent(PATH)}`, 303);
  const billing = `${base}/dashboard?section=billing`;
  if (!isStripeConfigured()) return NextResponse.redirect(billing, 303);

  try {
    const profile = await loadProfile(user.id);
    if (!profile?.stripe_customer_id) return NextResponse.redirect(`${base}/subscribe`, 303);

    if (req.nextUrl.searchParams.get("done") === "1") {
      const paid = await payOverdueInvoice(profile.stripe_customer_id, profile.stripe_subscription_id);
      await syncCustomer(profile.stripe_customer_id, user.id);
      return NextResponse.redirect(paid === "declined" ? `${billing}&payment=declined` : billing, 303);
    }

    const session = await stripe().billingPortal.sessions.create({
      customer: profile.stripe_customer_id,
      return_url: billing,
      configuration: portalConfigurationId(),
      flow_data: {
        type: "payment_method_update",
        after_completion: { type: "redirect", redirect: { return_url: `${base}${PATH}?done=1` } },
      },
    });
    return NextResponse.redirect(session.url, 303);
  } catch (err) {
    console.error(`Updating the card for ${user.id} failed:`, err);
    return NextResponse.redirect(billing, 303);
  }
}

// Charges the subscription's unpaid renewal to the card just saved (the
// customer's default). Nothing to do if nothing's owed.
async function payOverdueInvoice(
  customerId: string,
  subscriptionId: string | null
): Promise<"paid" | "declined" | "nothing"> {
  if (!subscriptionId) return "nothing";
  const sub = await stripe().subscriptions.retrieve(subscriptionId, { expand: ["latest_invoice"] });
  const invoice = sub.latest_invoice as Stripe.Invoice | null;
  if (!["past_due", "unpaid"].includes(sub.status) || !invoice || invoice.status !== "open") return "nothing";

  const customer = await stripe().customers.retrieve(customerId);
  if (customer.deleted) return "nothing";
  const card = customer.invoice_settings?.default_payment_method;
  const cardId = typeof card === "string" ? card : card?.id;
  if (!cardId) return "nothing";
  // A subscription from Checkout has its own default card, which outranks
  // the customer's: point it at the new one too, or renewals keep using the old.
  const subCard = typeof sub.default_payment_method === "string" ? sub.default_payment_method : sub.default_payment_method?.id;
  if (subCard && subCard !== cardId) {
    await stripe().subscriptions.update(sub.id, { default_payment_method: cardId });
  }
  try {
    await stripe().invoices.pay(invoice.id, { payment_method: cardId });
    return "paid";
  } catch (err) {
    if ((err as Stripe.errors.StripeError)?.type === "StripeCardError") return "declined";
    throw err;
  }
}
