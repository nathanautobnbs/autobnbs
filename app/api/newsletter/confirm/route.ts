// Newsletter confirmation (app/newsletter/confirm): a POST from the page's
// button, not the email link itself, so email scanners that open links
// can't subscribe anyone.
import { NextResponse, type NextRequest } from "next/server";
import { NEWSLETTER_EMAILS_ENABLED } from "@/lib/newsletter/flags";
import { addSubscriber, NewsletterNotConfiguredError, verifyConfirmToken } from "@/lib/newsletter/subscribers";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

const RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 20 };

export async function POST(req: NextRequest) {
  // Website-only for now (lib/newsletter/flags.ts): no sign-up emails.
  if (!NEWSLETTER_EMAILS_ENABLED) return NextResponse.json({ ok: false, error: "Email sign-up is closed. Read the newsletter at /newsletter." }, { status: 404 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  if (isRateLimited(`newsletter-confirm:${ip}`, RATE_LIMIT)) {
    return NextResponse.json({ ok: false, error: "Too many tries. Please try again later." }, { status: 429 });
  }
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const result = verifyConfirmToken(body?.token);
  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: result.reason,
        error:
          result.reason === "expired"
            ? "This link has expired. Please sign up again at the bottom of any page."
            : "This link doesn't work. Please sign up again at the bottom of any page.",
      },
      { status: 400 }
    );
  }
  try {
    await addSubscriber(result.email);
  } catch (err) {
    if (err instanceof NewsletterNotConfiguredError) console.error("Newsletter:", err.message);
    else console.error("Newsletter: subscribing failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, error: "Sorry, we couldn't confirm your subscription just now. Please try again in a few minutes." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
