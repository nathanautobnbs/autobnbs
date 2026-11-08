import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { ADD_PROPERTIES_ACTION, applyAddition } from "@/lib/billing/planChanges";
import { sendPaymentEmails } from "@/lib/billing/paymentReminders";
import { loadProfile, syncCustomer } from "@/lib/billing/stripeSync";
import { siteUrl } from "@/lib/cleaning/http";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { updateLinksForSubscription } from "@/lib/guest-replies/hospitable/unlink";
import { stripe } from "@/lib/stripe/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Stripe webhook: keeps each host's profile (subscription_status,
// property_limit and the plan dates) in step with their subscription.
//
// Public on purpose (Stripe has no login); the signature check is what
// proves a request came from Stripe. Each handled event just triggers a
// sync of that customer from Stripe, so duplicates and out-of-order
// deliveries are harmless.
//
// Events to send here (Stripe Dashboard > Developers > Webhooks, or
// `stripe listen` locally): checkout.session.completed,
// checkout.session.async_payment_succeeded, customer.subscription.created,
// customer.subscription.updated, customer.subscription.deleted,
// customer.subscription.paused, customer.subscription.resumed,
// invoice.paid and invoice.payment_failed.

const customerId = (customer: string | { id: string } | null): string | null =>
  typeof customer === "string" ? customer : (customer?.id ?? null);

function customerFor(event: Stripe.Event): { customerId: string | null; userId?: string | null } | null {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      if (session.mode !== "subscription") return null;
      return { customerId: customerId(session.customer), userId: session.client_reference_id };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return { customerId: customerId(event.data.object.customer) };
    case "invoice.paid":
    case "invoice.payment_failed":
      return { customerId: customerId(event.data.object.customer) };
    default:
      return null;
  }
}

// A paid "add properties" invoice raises the subscription's quantity. The
// Billing page route does this straight after payment; this covers that
// request failing or timing out after the charge went through.
async function finishAddedProperties(event: Stripe.Event): Promise<void> {
  if (event.type !== "invoice.paid") return;
  const meta = event.data.object.metadata;
  if (meta?.host_tools_action !== ADD_PROPERTIES_ACTION || !meta.subscription) return;
  const from = Number(meta.from_quantity);
  const to = Number(meta.to_quantity);
  if (!Number.isInteger(from) || !Number.isInteger(to) || to <= from) return;
  try {
    await applyAddition(meta.subscription, from, to);
  } catch (err) {
    // A different quantity now (e.g. changed again since): leave it, but say so.
    console.error(`Stripe webhook: couldn't apply paid property addition on ${event.data.object.id}:`, err);
  }
}

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_SECRET_KEY || !isSupabaseConfigured()) {
    // 503 so Stripe retries once it's configured.
    console.error("Stripe webhook: STRIPE_WEBHOOK_SECRET, STRIPE_SECRET_KEY or the Supabase keys are missing.");
    return NextResponse.json({ error: "Webhook not configured." }, { status: 503 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature." }, { status: 400 });

  let event: Stripe.Event;
  try {
    // The raw body, exactly as sent: the signature is over these bytes.
    event = stripe().webhooks.constructEvent(await req.text(), signature, secret);
  } catch (err) {
    console.error("Stripe webhook: signature check failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  const target = customerFor(event);
  if (!target?.customerId) return NextResponse.json({ received: true });

  try {
    await finishAddedProperties(event);
    const synced = await syncCustomer(target.customerId, target.userId);
    // A subscription that's ended stops AI Guest Replies and asks the
    // admins to leave the co-host role (lib/guest-replies/hospitable/unlink.ts).
    // Failures are logged, not retried: billing must keep syncing even if
    // guest replies aren't set up, and /admin/hospitable lists every
    // property whose owner isn't subscribed regardless.
    const profile = synced && (await loadProfile(synced.userId));
    if (profile) {
      await updateLinksForSubscription(profile, profile.subscription_status).catch((err) =>
        console.error(`Stripe webhook: updating Hospitable links for ${profile.id} failed:`, err)
      );
      // "Your payment didn't go through" and "your access has ended"
      // (lib/billing/paymentReminders.ts). A failure throws, so the 500
      // below has Stripe retry the event; each email goes at most once.
      await sendPaymentEmails(profile, synced, siteUrl(req));
    }
  } catch (err) {
    // 500 so Stripe retries the event.
    console.error(`Stripe webhook: syncing ${target.customerId} for ${event.type} (${event.id}) failed:`, err);
    return NextResponse.json({ error: "Sync failed." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
