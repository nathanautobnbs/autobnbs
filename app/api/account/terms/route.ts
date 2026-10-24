import { NextResponse } from "next/server";
import { recordTermsAcceptance } from "@/lib/accounts/terms";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { requireUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

// The host agrees to the current terms (the dashboard asks when they've
// changed since sign-up, or were never recorded).
export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Accounts aren't set up yet (SUPABASE_SECRET_KEY missing).", code: "auth_not_configured" },
      { status: 503 }
    );
  }
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    await recordTermsAcceptance(auth.user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Couldn't record terms acceptance:", err);
    return NextResponse.json({ error: "Couldn't save that. Please try again." }, { status: 502 });
  }
}
