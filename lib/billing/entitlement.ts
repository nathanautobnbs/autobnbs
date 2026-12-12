// Server-only: the subscription check for the paid Host Tools API routes.
import { NextResponse } from "next/server";
import { requireUser, serverSupabase, type SignedInUser } from "@/lib/supabase/server";
import { isEntitled } from "./status";

// For API routes that cost money to run (AI, video, email): the signed-in
// user if their subscription is active (or past due while Stripe retries),
// otherwise the response to return. Reads the profile as the user, so RLS
// applies; the status itself is only ever written by the server.
export async function requireSubscriber(): Promise<{ user: SignedInUser } | { error: NextResponse }> {
  const auth = await requireUser();
  if ("error" in auth) return auth;

  const { data, error } = await serverSupabase()
    .from("profiles")
    .select("subscription_status")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (error) {
    console.error("Checking subscription failed:", error.message);
    return { error: NextResponse.json({ error: "Couldn't check your subscription. Please try again." }, { status: 503 }) };
  }
  if (!isEntitled(data?.subscription_status)) {
    return {
      error: NextResponse.json(
        { error: "This needs an active Host Tools subscription. Choose a plan to keep going.", code: "subscription_required" },
        { status: 402 }
      ),
    };
  }
  return auth;
}
