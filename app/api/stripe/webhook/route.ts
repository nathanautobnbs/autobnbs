import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { syncCustomer } from "@/lib/billing/stripeSync";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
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
    await syncCustomer(target.customerId, target.userId);
  } catch (err) {
    // 500 so Stripe retries the event.
    console.error(`Stripe webhook: syncing ${target.customerId} for ${event.type} (${event.id}) failed:`, err);
    return NextResponse.json({ error: "Sync failed." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
