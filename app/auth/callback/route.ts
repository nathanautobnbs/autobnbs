import type { EmailOtpType } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { recordTermsAcceptance } from "@/lib/accounts/terms";
import { sendEmailChangeNotices, sendWelcome } from "@/lib/email/notices";
import { TERMS_VERSION } from "@/lib/legal";
import { requestOrigin, safeNext } from "@/lib/supabase/redirects";
import { serverSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

const OTP_TYPES: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

// Supabase sends people here after Google sign-in, an email confirmation
// or a password reset link. It swaps the one-time code for a session
// (stored in cookies) and carries on to ?next=.
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const origin = requestOrigin(req);
  // A reset link that fails goes back to the forgot-password page: someone
  // who's forgotten their password can't use the log-in form.
  const isReset = next === "/reset-password" || params.get("type") === "recovery";
  // An email-change link is opened by someone who's logged in, and the
  // middleware would bounce them off /login: back to Account settings.
  const isEmailChange = params.get("type") === "email_change";
  const fail = (message: string) => {
    if (isEmailChange) return NextResponse.redirect(new URL("/dashboard/account?email=expired", origin));
    const to = new URL(isReset ? "/forgot-password" : "/login", origin);
    to.searchParams.set("error", isReset ? "That reset link has expired or was already used. Send a new one below." : message);
    return NextResponse.redirect(to);
  };

  const providerError = params.get("error_description") || params.get("error");
  if (providerError) return fail(providerError);

  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  try {
    const supabase = serverSupabase();
    // PKCE code: Google sign-in (only works in the browser that started it).
    // token_hash: the "Confirm sign up", "Reset password" and "Change email
    // address" emails, whose Supabase templates link here directly as
    //   {{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email|recovery|email_change
    // so they work on any device. {{ .RedirectTo }} is only kept when it's
    // on the Redirect URLs allow list; otherwise it falls back to the bare
    // Site URL and the link breaks.
    const { data, error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : tokenHash && type && OTP_TYPES.includes(type)
        ? await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
        : { data: null, error: new Error("missing code") };
    if (error) {
      console.error("Auth callback failed:", error.message);
      return fail(
        code
          ? "That link didn't work. If you opened it in a different browser, open it where you signed up, or log in below."
          : "That link is invalid or has expired."
      );
    }

    // "Secure email change" is on, so a change needs the links sent to both
    // the old and the new address. The first one confirms without a
    // session; the second one completes it and logs the host in here.
    if (isEmailChange && !data?.session) {
      const { data: claims } = await supabase.auth.getClaims();
      const to = claims?.claims.sub ? "/dashboard/account?email=partial" : "/login?email=partial";
      return NextResponse.redirect(new URL(to, origin));
    }

    // Google sign-up from the sign-up form, where the host ticked to agree
    // to the terms. If saving it fails, the dashboard asks them again.
    const userId = data?.user?.id;
    if (userId && params.get("terms") === TERMS_VERSION) {
      await recordTermsAcceptance(userId).catch((err) => console.error("Couldn't record terms acceptance:", err));
    }

    // "Your email was changed", to the old address and the new one (the
    // hourly cron catches any this misses).
    if (userId && isEmailChange) {
      await sendEmailChangeNotices(origin, userId).catch((err) => console.error("Email-change notice failed:", err));
    }
    // A new account's first log-in (email confirmed, or Google sign-up):
    // the welcome email, once.
    if (userId && !isEmailChange && !isReset) {
      await sendWelcome(userId, origin).catch((err) => console.error("Welcome email failed:", err));
    }
  } catch (err) {
    console.error("Auth callback failed:", err);
    return fail("Logging in isn't available right now.");
  }

  return NextResponse.redirect(new URL(next, origin));
}
