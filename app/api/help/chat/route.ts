// The help chat (components/help/HelpChat.tsx). Public: anyone on the site
// can ask. Bot check (Turnstile) on a chat's first question, then a signed
// session; rate-limited per connection and overall. Nothing is saved.
import { NextResponse, type NextRequest } from "next/server";
import { GatewayBillingError, GatewayBusyError, GatewayNotConfiguredError } from "@/lib/ai/gateway";
import { answerHelpQuestion, parseTurns, signHelpSession, verifyHelpSession } from "@/lib/help/chat";
import { verifyTurnstile } from "@/lib/turnstile";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const maxDuration = 60;

const PER_CONNECTION = { windowMs: 10 * 60 * 1000, max: 20 };
const PER_CONNECTION_DAY = { windowMs: 24 * 60 * 60 * 1000, max: 80 };
const OVERALL_DAY = { windowMs: 24 * 60 * 60 * 1000, max: 1500 };

const CONTACT = "Please use the contact form or email contact@autobnbs.com.";

function clientIp(req: NextRequest): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

const fail = (error: string, status: number, code?: string) => NextResponse.json({ error, ...(code ? { code } : {}) }, { status });

export async function POST(req: NextRequest) {
  const ip = clientIp(req) ?? "unknown";
  if (isRateLimited(`help:${ip}`, PER_CONNECTION) || isRateLimited(`help-day:${ip}`, PER_CONNECTION_DAY)) {
    return fail(`That's a lot of questions in a short time. Please try again a bit later. ${CONTACT}`, 429);
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail("Invalid request.", 400);
  const turns = parseTurns(body.messages);
  if (!turns) return fail("Please ask a question of up to 500 characters.", 400);

  // A chat's first question needs the bot check; later ones the session.
  let session = typeof body.session === "string" ? body.session : null;
  if (!verifyHelpSession(session)) {
    const captcha = await verifyTurnstile(body.turnstileToken, ip === "unknown" ? null : ip);
    if (!captcha.ok) {
      if (captcha.reason === "not_configured") {
        console.error("Help chat: TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY missing in production.");
        return fail(`The help chat isn't available right now. ${CONTACT}`, 503);
      }
      return fail("Please complete the quick check, then ask again.", 400, "captcha");
    }
    session = signHelpSession();
    if (!session) {
      console.error("Help chat: CLEANING_LINK_SECRET is missing, so no session can be signed.");
      return fail(`The help chat isn't available right now. ${CONTACT}`, 503);
    }
  }

  if (isRateLimited("help-overall", OVERALL_DAY)) {
    return fail(`The help chat is very busy today. ${CONTACT}`, 503);
  }

  try {
    const answer = await answerHelpQuestion(turns, body.area === "dashboard");
    return NextResponse.json({ ...answer, session });
  } catch (err) {
    if (err instanceof GatewayBusyError) return fail("The help chat is busy right now. Please try again in a minute.", 503, "busy");
    if (!(err instanceof GatewayNotConfiguredError) && !(err instanceof GatewayBillingError)) {
      console.error("Help chat failed:", err instanceof Error ? err.message : err);
    } else console.error("Help chat: AI Gateway not available:", err.message);
    return fail(`Sorry, the help chat couldn't answer just now. ${CONTACT}`, 502);
  }
}
