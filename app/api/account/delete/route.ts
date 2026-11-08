import { NextRequest, NextResponse } from "next/server";
import { deleteAccount, SubscriptionStillActiveError } from "@/lib/accounts/deleteAccount";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Account settings: "Delete my account". Body: { confirm: "DELETE" }.
// Refused while a subscription is still set to renew.
export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Accounts aren't set up yet (SUPABASE_SECRET_KEY missing)." }, { status: 503 });
  }
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`account:delete:${auth.user.id}`, { windowMs: 60 * 60 * 1000, max: 5 })) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== "DELETE") {
    return NextResponse.json({ error: "Type DELETE to confirm." }, { status: 400 });
  }

  try {
    await deleteAccount(auth.user);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof SubscriptionStillActiveError) {
      return NextResponse.json(
        {
          error: "Your subscription is still set to renew. Cancel it in Billing first, then come back to delete your account.",
          code: "subscription_active",
        },
        { status: 409 }
      );
    }
    console.error("Deleting account failed:", err);
    return NextResponse.json(
      { error: `Couldn't delete your account. Please try again, or email contact@autobnbs.com.` },
      { status: 502 }
    );
  }
}
