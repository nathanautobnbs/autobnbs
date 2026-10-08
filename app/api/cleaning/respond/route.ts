import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import {
  buildHostResponseEmail,
  buildHostResponseText,
  cleanMultiline,
  hostResponseSubject,
} from "@/lib/cleaning/jobEmail";
import { LinkSecretMissingError, verifyResponseToken } from "@/lib/cleaning/responseToken";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Best-effort guard against the same link emailing the host twice (a
// double tap, or the cleaner reopening the page). In-memory only, so it
// resets when the server restarts — a proper "already answered" record
// needs the database.
const answered = new Set<string>();

function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export async function POST(req: NextRequest) {
  if (isRateLimited(`cleaning:respond:${clientKey(req)}`, { windowMs: 10 * 60 * 1000, max: 10 })) {
    return NextResponse.json({ error: "Too many attempts. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";

  let verified;
  try {
    verified = verifyResponseToken(token);
  } catch (err) {
    if (err instanceof LinkSecretMissingError) {
      console.error(err.message);
      return NextResponse.json({ error: "This link can't be checked right now. Please contact your host." }, { status: 503 });
    }
    throw err;
  }
  if (!verified.ok) {
    return NextResponse.json(
      {
        error:
          verified.reason === "expired"
            ? "This link has expired. Please contact your host directly."
            : "This link isn't valid. Please use the button in your email, or contact your host.",
      },
      { status: verified.reason === "expired" ? 410 : 400 }
    );
  }

  const p = verified.payload;
  const signature = token.split(".")[1];
  if (answered.has(signature)) {
    return NextResponse.json({ sent: true, alreadySent: true });
  }

  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json({ error: "Email isn't set up on the server. Please contact your host." }, { status: 503 });
  }

  const response = {
    action: p.action,
    // Optional for both: "anything to know" on a confirm, the reason on a decline.
    message: cleanMultiline(body?.message, 500),
    propertyName: p.propertyName,
    address: p.address,
    date: p.date,
    time: p.time,
    cleanerName: p.cleanerName,
    cleanerEmail: p.cleanerEmail,
    hostName: p.hostName,
  };

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "AutoBNBs <contact@autobnbs.com>",
      to: [p.hostEmail],
      replyTo: `${p.cleanerName.replace(/[<>",]/g, "")} <${p.cleanerEmail}>`,
      subject: hostResponseSubject(response),
      html: buildHostResponseEmail(response),
      text: buildHostResponseText(response),
    });
    if (error) {
      console.error("Resend rejected cleaner response email:", error.message);
      return NextResponse.json({ error: "Your reply couldn't be sent. Please try again shortly." }, { status: 502 });
    }
  } catch (err) {
    console.error("Cleaner response email failed:", err);
    return NextResponse.json({ error: "Your reply couldn't be sent. Please try again shortly." }, { status: 502 });
  }

  answered.add(signature);
  return NextResponse.json({ sent: true });
}
