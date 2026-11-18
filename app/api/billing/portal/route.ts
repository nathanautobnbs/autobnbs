import { NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { billingError, billingMissing } from "@/lib/billing/http";
import { loadProfile } from "@/lib/billing/stripeSync";
import { siteUrl } from "@/lib/cleaning/http";
import { portalConfigurationId, stripe } from "@/lib/stripe/server";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// A Stripe Customer Portal link. Body: { action: "payment_method" | "cancel" }.
// Each opens the portal straight on that task; the host comes back to the
// dashboard's Billing section afterwards.
export async function POST(req: NextRequest) {
  const missing = billingMissing();
  if (missing) return missing;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`billing:portal:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 10 })) {
    return NextResponse.json({ error: "Too many requests. Please wait a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const action = body?.action === "cancel" ? "cancel" : "payment_method";

  try {
    const profile = await loadProfile(auth.user.id);
    if (!profile?.stripe_customer_id) {
      return NextResponse.json({ error: "You don't have a subscription yet." }, { status: 409 });
    }
    const returnUrl = `${siteUrl(req)}/dashboard?section=billing`;

    let flow: Stripe.BillingPortal.SessionCreateParams.FlowData | undefined;
    if (action === "payment_method") {
      // Back via /dashboard/update-card, which pays an overdue invoice
      // with the new card straight away.
      flow = {
        type: "payment_method_update",
        after_completion: { type: "redirect", redirect: { return_url: `${siteUrl(req)}/dashboard/update-card?done=1` } },
      };
    } else if (profile.stripe_subscription_id) {
      // Already set to cancel: the portal's home page is where it can be
      // renewed instead, so there's no cancel step to jump to.
      const sub = await stripe().subscriptions.retrieve(profile.stripe_subscription_id);
      if (sub.status !== "canceled" && !sub.cancel_at && !sub.cancel_at_period_end) {
        flow = {
          type: "subscription_cancel",
          subscription_cancel: { subscription: sub.id },
          after_completion: { type: "redirect", redirect: { return_url: returnUrl } },
        };
      }
    }

    const session = await stripe().billingPortal.sessions.create({
      customer: profile.stripe_customer_id,
      return_url: returnUrl,
      configuration: portalConfigurationId(),
      flow_data: flow,
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    return billingError(err, "Couldn't open the billing portal. Please try again.");
  }
}
