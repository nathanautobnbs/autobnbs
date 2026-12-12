// Newsletter sign-up (components/layout/NewsletterSignup.tsx): bot check,
// then a confirmation email. The answer is the same whether or not the
// address is already subscribed, so it can't be used to look people up.
import { NextResponse, type NextRequest } from "next/server";
import { NEWSLETTER_EMAILS_ENABLED } from "@/lib/newsletter/flags";
import { SITE_ORIGIN } from "@/lib/site";
import { newsletterConfigured, normaliseEmail, sendConfirmEmail } from "@/lib/newsletter/subscribers";
import { verifyTurnstile } from "@/lib/turnstile";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

const PER_CONNECTION = { windowMs: 60 * 60 * 1000, max: 5 };
const PER_ADDRESS = { windowMs: 24 * 60 * 60 * 1000, max: 3 };

function clientIp(req: NextRequest): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

const fail = (error: string, status: number, code?: string) => NextResponse.json({ ok: false, error, ...(code ? { code } : {}) }, { status });
const done = () => NextResponse.json({ ok: true });

export async function POST(req: NextRequest) {
  // Website-only for now (lib/newsletter/flags.ts): no sign-up emails.
  if (!NEWSLETTER_EMAILS_ENABLED) return NextResponse.json({ ok: false, error: "Email sign-up is closed. Read the newsletter at /newsletter." }, { status: 404 });
  const ip = clientIp(req);
  if (isRateLimited(`newsletter:${ip ?? "unknown"}`, PER_CONNECTION)) return fail("Too many sign-ups from your connection. Please try again later.", 429);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("Invalid request.", 400);
  // Hidden from people; bots fill it in. They get a normal-looking answer.
  if (typeof body.website === "string" && body.website.trim()) return done();

  const email = normaliseEmail(body.email);
  if (!email) return fail("Please enter a valid email address.", 400);

  const captcha = await verifyTurnstile(body.turnstileToken, ip);
  if (!captcha.ok) {
    if (captcha.reason === "not_configured") {
      console.error("Newsletter: TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY missing in production.");
      return fail("Sign-up isn't available right now. Please try again later.", 503);
    }
    return fail("Please complete the quick check, then try again.", 400, "captcha");
  }

  if (!newsletterConfigured()) {
    console.error("Newsletter: RESEND_NEWSLETTER_SEGMENT_ID, RESEND_BROADCAST_API_KEY or RESEND_API_KEY isn't set.");
    return fail("Sign-up isn't available right now. Please try again later.", 503);
  }

  // Don't email one address over and over (quietly, so it isn't a probe).
  if (isRateLimited(`newsletter-to:${email}`, PER_ADDRESS)) return done();

  const site = process.env.NODE_ENV === "production" ? SITE_ORIGIN : req.nextUrl.origin;
  try {
    await sendConfirmEmail(email, site);
  } catch (err) {
    console.error("Newsletter: sending the confirmation failed:", err instanceof Error ? err.message : err);
    return fail("Sorry, we couldn't send the confirmation email. Please try again later.", 502);
  }
  return done();
}
