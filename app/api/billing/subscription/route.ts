import { NextRequest, NextResponse } from "next/server";
import { HOST_TOOLS_PLAN, priceWithGst } from "@/lib/billing/plans";
import { siteUrl } from "@/lib/cleaning/http";
import { sendPlanChangeEmail } from "@/lib/email/notices";
import { billingError, billingMissing, countProperties, pluralProperties } from "@/lib/billing/http";
import { describeSubscription, ensureGstNumberOnInvoices, loadProfile, syncCustomer } from "@/lib/billing/stripeSync";
import { PlanChangePaymentError, addProperties, additionCharge, removeProperties } from "@/lib/billing/planChanges";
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
// No proration (see lib/billing/planChanges.ts). More properties: each is
// charged in full now, and the slots unlock once that's paid. Fewer: the
// lower price applies from the next billing date, with no refund, and the
// current slots stay until then.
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
    if (current.cancel_at || current.cancel_at_period_end) {
      return NextResponse.json(
        { error: "Your subscription is set to end. Keep it from the billing portal first, then change your plan." },
        { status: 409 }
      );
    }

    const saved = await countProperties(auth.user);
    if (properties < saved) {
      return NextResponse.json(
        {
          error: `You have ${pluralProperties(saved)} saved. Delete ${saved - properties === 1 ? "one" : saved - properties} under Properties first, or keep a plan for ${saved}.`,
        },
        { status: 409 }
      );
    }

    await ensureGstNumberOnInvoices(profile.stripe_customer_id);
    const adding = properties > quantity;
    // What's charged today: slots kept from a removal are free to take back.
    const charged = adding ? additionCharge(current, properties).amount / 100 : 0;
    const updated = adding ? await addProperties(current, auth.user.id, properties) : await removeProperties(current, properties);
    const synced = await syncCustomer(profile.stripe_customer_id, auth.user.id);
    const described = await describeSubscription(synced?.subscription ?? updated);
    // The plan has changed: tell the host. A failed email doesn't undo it.
    await sendPlanChangeEmail(
      auth.user.id,
      {
        from: quantity,
        to: properties,
        charge: charged > 0 ? priceWithGst(charged) : null,
        nextBillingDate: described.nextBillingDate,
        ref: `${updated.id}:${quantity}-${properties}:${Date.now()}`,
      },
      siteUrl(req)
    ).catch((err) => console.error("Plan change email failed:", err));
    return NextResponse.json({ subscription: described });
  } catch (err) {
    if (err instanceof PlanChangePaymentError) return NextResponse.json({ error: err.message }, { status: 402 });
    return billingError(err, "Couldn't update your plan. Please try again.");
  }
}
