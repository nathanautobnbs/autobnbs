import { NextRequest, NextResponse } from "next/server";
import { FOUNDING_OFFER, HOST_TOOLS_PLAN, isFoundingOfferActive } from "@/lib/billing/plans";
import { billingError, billingMissing, countProperties, pluralProperties } from "@/lib/billing/http";
import { isEntitled } from "@/lib/billing/status";
import { ensureGstNumberOnInvoices, getOrCreateCustomer, profileStatus, syncCustomer } from "@/lib/billing/stripeSync";
import { siteUrl } from "@/lib/cleaning/http";
import { gstTaxRateIds, hostToolsPriceId, stripe } from "@/lib/stripe/server";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Tags these sessions in the Stripe Dashboard so this flow can be told
// apart from any later ones.
const INTEGRATION_IDENTIFIER = "host_tools_subscribe_qhvzmkta";

// Starts a Stripe Checkout Session for the Host Tools subscription and
// returns its URL. Body: { properties }.
export async function POST(req: NextRequest) {
  const missing = billingMissing();
  if (missing) return missing;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`billing:checkout:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 10 })) {
    return NextResponse.json({ error: "Too many attempts. Please wait a few minutes." }, { status: 429 });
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
    // Someone resubscribing keeps the properties they'd already added.
    const saved = await countProperties(auth.user);
    if (properties < saved) {
      return NextResponse.json(
        { error: `You have ${pluralProperties(saved)} saved, so your plan needs to cover at least ${saved}.` },
        { status: 400 }
      );
    }

    const { customerId, profile } = await getOrCreateCustomer(auth.user);
    // Already paying: refresh from Stripe in case the profile is behind,
    // and send them to the dashboard instead of a second subscription.
    const latest = isEntitled(profile.subscription_status) ? null : await syncCustomer(customerId, auth.user.id);
    if (
      isEntitled(profile.subscription_status) ||
      (latest?.subscription && isEntitled(profileStatus(latest.subscription.status)))
    ) {
      return NextResponse.json({ url: "/dashboard" });
    }

    await ensureGstNumberOnInvoices(customerId);
    const origin = siteUrl(req);
    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: auth.user.id,
      // The tax rate carries over to the subscription item, so renewals
      // are charged GST too.
      line_items: [{ price: hostToolsPriceId(), quantity: properties, tax_rates: gstTaxRateIds() }],
      // Founding member offer: the coupon goes on the subscription, so the
      // discount lasts for as long as it does. Checked here on the server,
      // so it can't be had after the offer ends.
      ...(isFoundingOfferActive() ? { discounts: [{ coupon: FOUNDING_OFFER.couponId }] } : {}),
      subscription_data: { metadata: { user_id: auth.user.id } },
      success_url: `${origin}/subscribe/complete?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/subscribe?properties=${properties}&checkout=cancelled`,
      integration_identifier: INTEGRATION_IDENTIFIER,
    });
    if (!session.url) throw new Error("Checkout Session has no URL.");
    return NextResponse.json({ url: session.url });
  } catch (err) {
    return billingError(err, "Couldn't start checkout. Please try again.");
  }
}
