import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { formatDate, formatTime, isISODate, isTime } from "@/lib/cleaning/dates";
import { buildJobEmail, clean, cleanMultiline } from "@/lib/cleaning/jobEmail";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

export async function POST(req: NextRequest) {
  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json(
      {
        error:
          "Email isn't set up yet: RESEND_API_KEY is missing on the server. Add it to .env.local and restart the dev server.",
        code: "email_not_configured",
      },
      { status: 503 }
    );
  }

  if (isRateLimited(`cleaning:send:${clientKey(req)}`, { windowMs: 10 * 60 * 1000, max: 20 })) {
    return NextResponse.json({ error: "Too many emails sent. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const cleanerName = clean(body?.cleanerName, 100);
  const cleanerEmail = clean(body?.cleanerEmail, 254);
  const propertyName = clean(body?.propertyName, 120);
  const address = clean(body?.propertyAddress, 200);
  const notes = cleanMultiline(body?.propertyNotes, 1000);
  const kind = body?.kind === "manual" ? "manual" : "ical";
  const date = body?.date;
  const time = body?.time ?? null;
  const jobNote = clean(body?.jobNote, 300);
  const nextCheckIn = body?.nextCheckIn ?? null;

  if (!EMAIL_RE.test(cleanerEmail)) {
    return NextResponse.json({ error: "This cleaner doesn't have a valid email address." }, { status: 400 });
  }
  if (
    !propertyName ||
    !isISODate(date) ||
    (time !== null && !isTime(time)) ||
    (nextCheckIn !== null && !isISODate(nextCheckIn))
  ) {
    return NextResponse.json({ error: "Job details are incomplete." }, { status: 400 });
  }
  if (!address) {
    return NextResponse.json(
      { error: "Add this property's street address before sending jobs to a cleaner." },
      { status: 400 }
    );
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "AutoBNBs <contact@autobnbs.com>",
      to: [cleanerEmail],
      subject: `Cleaning job: ${propertyName}, ${formatDate(date)}${time ? ` at ${formatTime(time)}` : ""}`,
      html: buildJobEmail({ cleanerName, propertyName, address, notes, kind, date, time, jobNote, nextCheckIn }),
    });
    if (error) {
      console.error("Resend rejected cleaning job email:", error.message);
      return NextResponse.json({ error: `Email couldn't be sent: ${error.message}` }, { status: 502 });
    }
  } catch (err) {
    console.error("Cleaning job email failed:", err);
    return NextResponse.json({ error: "Email couldn't be sent. Try again shortly." }, { status: 502 });
  }

  return NextResponse.json({ sent: true });
}
