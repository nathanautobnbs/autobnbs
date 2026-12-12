import { NextRequest, NextResponse } from "next/server";
import { siteUrl } from "@/lib/cleaning/http";
import { sendPasswordChanged } from "@/lib/email/notices";
import { requireUser, serverSupabase } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// After a password reset (/reset-password, which sets the new password in
// the browser): emails "Your password was changed". Only when the account
// really was just updated, so it can't be used to send the email at will.
// (Changing it in Account settings goes through /api/account/password,
// which sends it itself.)
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`account:password-changed:${auth.user.id}`, { windowMs: 60 * 60 * 1000, max: 3 })) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }
  const { data } = await serverSupabase().auth.getUser();
  const updatedAt = data.user?.updated_at ? Date.parse(data.user.updated_at) : 0;
  if (!updatedAt || Date.now() - updatedAt > 10 * 60 * 1000) return NextResponse.json({ ok: false });
  try {
    await sendPasswordChanged(auth.user.id, siteUrl(req));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Password-changed email failed:", err);
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
