import { NextRequest, NextResponse } from "next/server";
import { HOST_TOOLS_PLAN } from "@/lib/billing/plans";
import { billingError, billingMissing, countProperties, pluralProperties } from "@/lib/billing/http";
import { describeSubscription, loadProfile, syncCustomer } from "@/lib/billing/stripeSync";
import { stripe } from "@/lib/stripe/server";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// The host's subscription, read live from Stripe (and written to their
// profile on the way, so a missed webhook can't leave it behind).
export async function GET() {
  const missing = billingMissing();
  if (missing) return missing;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    const profile = await loadProfile(auth.user.id);
    if (!profile?.stripe_customer_id) return NextResponse.json({ subscription: null });
    const synced = await syncCustomer(profile.stripe_customer_id, auth.user.id);
    const subscription = synced?.subscription ? await describeSubscription(synced.subscription) : null;
    return NextResponse.json({ subscription });
  } catch (err) {
    return billingError(err, "Couldn't load your plan. Please try again.");
  }
}

// Changes how many properties the plan covers. Body: { properties }.
//
// More properties: charged now for the rest of this billing period, and
// only applied once that payment succeeds. Fewer: the unused part is
// credited against the next invoice.
export async function POST(req: NextRequest) {
  const missing = billingMissing();
  if (missing) return missing;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`billing:update:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 10 })) {
    return NextResponse.json({ error: "Too many plan changes. Please wait a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const properties = Number(body?.properties);
  if (
    !Number.isInteger(properties) ||
    properties < HOST_TOOLS_PLAN.minProperties ||
    properties > HOST_TOOLS_PLAN.maxProperties
  ) {
    return NextResponse.json(
      { error: `Choose between ${HOST_TOOLS_PLAN.minProperties} and ${HOST_TOOLS_PLAN.maxProperties} properties.` },
      { status: 400 }
    );
  }

  try {
    const profile = await loadProfile(auth.user.id);
    if (!profile?.stripe_customer_id) {
      return NextResponse.json({ error: "You don't have a subscription yet." }, { status: 409 });
    }
    const current = (await syncCustomer(profile.stripe_customer_id, auth.user.id))?.subscription;
    if (!current || !["active", "trialing", "past_due"].includes(current.status)) {
      return NextResponse.json({ error: "Your subscription isn't active, so it can't be changed." }, { status: 409 });
    }
    const item = current.items.data[0];
    const quantity = item.quantity ?? 1;
    if (properties === quantity) return NextResponse.json({ subscription: await describeSubscription(current) });

    const saved = await countProperties(auth.user);
    if (properties < saved) {
      return NextResponse.json(
        {
          error: `You have ${pluralProperties(saved)} saved. Delete ${saved - properties === 1 ? "one" : saved - properties} in the Cleaning Scheduler first, or keep a plan for ${saved}.`,
        },
        { status: 409 }
      );
    }

    const increase = properties > quantity;
    const updated = await stripe().subscriptions.update(current.id, {
      items: [{ id: item.id, quantity: properties }],
      ...(increase
        ? { proration_behavior: "always_invoice", payment_behavior: "pending_if_incomplete" }
        : { proration_behavior: "create_prorations" }),
    });
    // With pending_if_incomplete, a declined card leaves the old quantity
    // in place and the change waiting.
    if (updated.pending_update) {
      return NextResponse.json(
        {
          error:
            "Your card was declined, so your plan hasn't changed. Update your payment method and try again.",
          subscription: await describeSubscription(updated),
        },
        { status: 402 }
      );
    }
    const synced = await syncCustomer(profile.stripe_customer_id, auth.user.id);
    return NextResponse.json({ subscription: await describeSubscription(synced?.subscription ?? updated) });
  } catch (err) {
    return billingError(err, "Couldn't update your plan. Please try again.");
  }
}
