import { NextRequest, NextResponse } from "next/server";
import { MIN_PASSWORD_LENGTH } from "@/lib/signup/source";
import { siteUrl } from "@/lib/cleaning/http";
import { sendPasswordChanged } from "@/lib/email/notices";
import { checkPassword } from "@/lib/supabase/admin";
import { requireUser, serverSupabase } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Supabase hashes passwords with bcrypt, which only reads the first 72 bytes.
const MAX_PASSWORD_BYTES = 72;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// Account settings: change password. Body: { currentPassword, newPassword }.
// The current password is checked here (Supabase's "Require current
// password" setting is off), then the new one is set through the host's own
// session. Supabase then ends their other sessions and keeps this one. (The
// admin API would end this one too, logging them out a moment later.)
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const { user } = auth;
  if (isRateLimited(`account:password:${user.id}`, { windowMs: 15 * 60 * 1000, max: 5 })) {
    return fail("Too many attempts. Please wait 15 minutes and try again.", 429);
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const current = typeof body?.currentPassword === "string" ? body.currentPassword : "";
  const next = typeof body?.newPassword === "string" ? body.newPassword : "";
  if (!current) return fail("Enter your current password.", 400);
  if (next.length < MIN_PASSWORD_LENGTH) return fail(`Your new password needs at least ${MIN_PASSWORD_LENGTH} characters.`, 400);
  if (new TextEncoder().encode(next).length > MAX_PASSWORD_BYTES) return fail("That password is too long.", 400);
  if (next === current) return fail("Choose a password that's different from your current one.", 400);
  if (!user.email) return fail("Your account has no email address, so the password can't be checked.", 400);

  try {
    const captchaToken = typeof body?.captchaToken === "string" && body.captchaToken.length <= 2048 ? body.captchaToken : undefined;
    const ok = await checkPassword(user.id, user.email, current, captchaToken);
    if (ok === "rate_limited") return fail("Too many attempts. Please wait a few minutes and try again.", 429);
    if (ok === "captcha_failed") return fail("The bot check didn't go through. Please try again.", 400);
    if (!ok) return fail("Your current password isn't right.", 400);

    const { error } = await serverSupabase().auth.updateUser({ password: next });
    if (error) {
      if (error.code === "same_password") return fail("Choose a password that's different from your current one.", 400);
      if (error.code === "weak_password") return fail("Please choose a stronger password.", 400);
      if (error.code === "reauthentication_needed") return fail("Please log out and back in, then try again.", 400);
      throw error;
    }
    // "Your password was changed": it is either way, so a failed email isn't an error.
    await sendPasswordChanged(user.id, siteUrl(req)).catch((err) => console.error("Password-changed email failed:", err));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Changing password failed:", err);
    return fail("Couldn't change your password. Please try again.", 502);
  }
}
