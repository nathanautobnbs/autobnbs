// Server-only helpers shared by the billing API routes.
import { NextResponse } from "next/server";
import Stripe from "stripe";
import { isSupabaseConfigured, supabaseRest } from "@/lib/cleaning/supabase";
import type { SignedInUser } from "@/lib/supabase/server";
import { isStripeConfigured } from "@/lib/stripe/server";

// The shared "payments aren't connected" reply, or null when they are.
export function billingMissing(): NextResponse | null {
  if (isStripeConfigured() && isSupabaseConfigured()) return null;
  return NextResponse.json(
    {
      error:
        "Payments aren't set up yet (STRIPE_SECRET_KEY, STRIPE_HOST_TOOLS_PRICE_ID, STRIPE_GST_TAX_RATE_ID or GST_NUMBER missing).",
      code: "billing_not_configured",
    },
    { status: 503 }
  );
}

// Logs the real error and gives the host something readable. Card errors
// ("Your card was declined.") are written for customers, so they're shown
// as they are; anything else could mention ids or settings.
export function billingError(err: unknown, fallback: string): NextResponse {
  console.error(`Billing: ${fallback}`, err);
  if (err instanceof Stripe.errors.StripeCardError) {
    return NextResponse.json({ error: err.message || fallback }, { status: 402 });
  }
  return NextResponse.json({ error: fallback }, { status: 502 });
}

// How many properties the host has saved (as them, so RLS counts only theirs).
export async function countProperties(user: SignedInUser): Promise<number> {
  const res = await supabaseRest("properties?select=id", { method: "HEAD", headers: { Prefer: "count=exact" } }, user);
  const total = Number(res.headers.get("content-range")?.split("/")[1]);
  return Number.isFinite(total) ? total : 0;
}

export function pluralProperties(n: number): string {
  return `${n} ${n === 1 ? "property" : "properties"}`;
}
