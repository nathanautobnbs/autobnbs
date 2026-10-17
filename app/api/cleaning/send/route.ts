import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { formatDate, formatTime, isISODate, isTime } from "@/lib/cleaning/dates";
import { buildJobEmail, buildJobEmailText, clean, cleanMultiline } from "@/lib/cleaning/jobEmail";
import { LinkSecretMissingError, responseExpiry, signResponseToken } from "@/lib/cleaning/responseToken";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { ownsJob } from "@/lib/cleaning/messagesStore";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { refundUsage, takeUsage } from "@/lib/billing/serverUsage";

export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const JOB_ID_RE = /^[\w:-]{1,120}$/;

// Base URL for links in the email. SITE_URL wins; in development the
// request's own origin is fine, but in production the Host header isn't
// trusted for this, so it falls back to the real domain.
function siteUrl(req: NextRequest): string {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, "");
  if (process.env.NODE_ENV !== "production") return req.nextUrl.origin;
  return "https://www.autobnbs.com";
}

export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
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

  if (isRateLimited(`cleaning:send:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 20 })) {
    return NextResponse.json({ error: "Too many emails sent. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : "";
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
  const host = {
    name: clean(body?.host?.name, 100),
    email: clean(body?.host?.email, 254),
    phone: clean(body?.host?.phone, 40),
  };

  if (!EMAIL_RE.test(cleanerEmail)) {
    return NextResponse.json({ error: "This cleaner doesn't have a valid email address." }, { status: 400 });
  }
  if (
    !JOB_ID_RE.test(jobId) ||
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
  if (!host.name || !EMAIL_RE.test(host.email) || !host.phone) {
    return NextResponse.json(
      { error: "Add your name, email and phone under Your details before sending jobs." },
      { status: 400 }
    );
  }

  // The cleaner's reply is filed under this job id, so it has to be one of
  // the host's own jobs.
  if (isSupabaseConfigured()) {
    try {
      if (!(await ownsJob(jobId, auth.user))) return NextResponse.json({ error: "Unknown job." }, { status: 404 });
    } catch (err) {
      console.error("Checking job owner failed:", err);
      return NextResponse.json({ error: "Email couldn't be sent. Try again shortly." }, { status: 502 });
    }
  }

  let confirmUrl: string;
  let declineUrl: string;
  try {
    const base = siteUrl(req);
    const shared = {
      jobId,
      propertyName,
      address,
      date,
      time,
      cleanerName,
      cleanerEmail,
      hostName: host.name,
      hostEmail: host.email,
      exp: responseExpiry(date),
    };
    confirmUrl = `${base}/cleaning/respond?t=${signResponseToken({ ...shared, action: "confirm" })}`;
    declineUrl = `${base}/cleaning/respond?t=${signResponseToken({ ...shared, action: "decline" })}`;
  } catch (err) {
    if (err instanceof LinkSecretMissingError) {
      console.error(err.message);
      return NextResponse.json(
        { error: "Email links aren't set up yet: CLEANING_LINK_SECRET is missing on the server." },
        { status: 503 }
      );
    }
    throw err;
  }

  const email = { cleanerName, propertyName, address, notes, kind, date, time, jobNote, nextCheckIn, host, confirmUrl, declineUrl } as const;

  // One email from the month's allowance; given back if it isn't sent.
  let taken;
  try {
    taken = await takeUsage(auth.user.id, "emails");
  } catch (err) {
    console.error("Counting cleaning email usage failed:", err);
    return NextResponse.json({ error: "Email couldn't be sent. Try again shortly." }, { status: 502 });
  }
  if ("error" in taken) return taken.error;

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "AutoBNBs <contact@autobnbs.com>",
      to: [cleanerEmail],
      replyTo: `${host.name.replace(/[<>",]/g, "")} <${host.email}>`,
      subject: `Cleaning job: ${propertyName}, ${formatDate(date)}${time ? ` at ${formatTime(time)}` : ""}`,
      html: buildJobEmail(email),
      text: buildJobEmailText(email),
    });
    if (error) {
      console.error("Resend rejected cleaning job email:", error.message);
      await refundUsage(taken.ticket);
      return NextResponse.json({ error: `Email couldn't be sent: ${error.message}` }, { status: 502 });
    }
  } catch (err) {
    console.error("Cleaning job email failed:", err);
    await refundUsage(taken.ticket);
    return NextResponse.json({ error: "Email couldn't be sent. Try again shortly." }, { status: 502 });
  }

  return NextResponse.json({ sent: true });
}
