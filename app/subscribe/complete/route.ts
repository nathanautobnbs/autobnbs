import { NextRequest, NextResponse } from "next/server";
import { isEntitled } from "@/lib/billing/status";
import { profileStatus, syncCustomer } from "@/lib/billing/stripeSync";
import { isStripeConfigured, stripe } from "@/lib/stripe/server";
import { requestOrigin } from "@/lib/supabase/redirects";
import { getSignedInUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Stripe Checkout sends the host here after paying. The webhook is what
// records the subscription, but it can land a few seconds later, so this
// syncs from Stripe too and the dashboard opens straight away.
export async function GET(req: NextRequest) {
  const to = (path: string) => NextResponse.redirect(new URL(path, requestOrigin(req)));
  const user = await getSignedInUser();
  if (!user) return to("/login?next=/dashboard");
  const sessionId = req.nextUrl.searchParams.get("session_id") ?? "";
  if (!isStripeConfigured() || !/^cs_\w{1,250}$/.test(sessionId)) return to("/dashboard");

  try {
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    // Only the host who started this checkout.
    if (session.client_reference_id !== user.id || typeof session.customer !== "string") return to("/dashboard");
    if (session.status === "complete") {
      const synced = await syncCustomer(session.customer, user.id);
      if (synced?.subscription && isEntitled(profileStatus(synced.subscription.status))) {
        return to("/dashboard?subscribed=1");
      }
    }
  } catch (err) {
    console.error("Billing: finishing checkout failed:", err);
  }
  // Not confirmed yet: the subscribe page says so and checks again.
  return to("/subscribe?checkout=pending");
}
