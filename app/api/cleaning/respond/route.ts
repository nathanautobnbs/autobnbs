import { NextRequest, NextResponse } from "next/server";
import {
  buildHostResponseEmail,
  buildHostResponseText,
  cleanMultiline,
  hostResponseSubject,
  type HostResponseInput,
} from "@/lib/cleaning/jobEmail";
import { LinkSecretMissingError, verifyResponseToken, type ResponsePayload } from "@/lib/cleaning/responseToken";
import { isSupabaseConfigured, saveCleaningResponse } from "@/lib/cleaning/responsesStore";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { siteUrl } from "@/lib/cleaning/http";
import { checkResponse, recordResponse, type ResponseCheck } from "@/lib/cleaning/server/engine";
import { isEmailConfigured, sendEmail } from "@/lib/email/send";
import { shortWhen, suggestionProblem } from "@/lib/cleaning/suggestion";

export const runtime = "nodejs";

// Best-effort guard against the same link emailing the host twice (a
// double tap, or the cleaner reopening the page). In-memory only, so it
// resets when the server restarts; a repeat after that just adds another
// row, and the dashboard shows the latest.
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
  // A chat link opens /cleaning/chat; it can't confirm or decline.
  if (p.action === "chat") {
    return NextResponse.json(
      { error: "This link isn't valid. Please use the button in your email, or contact your host." },
      { status: 400 }
    );
  }
  const signature = token.split(".")[1];
  if (answered.has(signature)) {
    return NextResponse.json({ sent: true, alreadySent: true });
  }

  // The clean as it stands now: a link for a clean that's since been
  // cancelled, moved or given to someone else can't confirm it.
  let check: ResponseCheck = { ok: "legacy" };
  if (isSupabaseConfigured()) {
    try {
      check = await checkResponse(p.jobId, { date: p.date, time: p.time, cleanerEmail: p.cleanerEmail });
    } catch (err) {
      console.error("Checking the clean for a cleaner response failed:", err);
    }
  }
  if (check.ok === false) return NextResponse.json({ error: check.error }, { status: check.status });

  // A decline can suggest another time (day and start time).
  let suggested: { date: string; time: string } | null = null;
  if (p.action === "decline" && (body?.suggestDate || body?.suggestTime)) {
    const problem = suggestionProblem(p.date, body.suggestDate, body.suggestTime);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    suggested = { date: body.suggestDate, time: body.suggestTime };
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

  // Record it for the dashboard and email the host, independently: if one
  // channel fails the other still gets through, and the cleaner only sees
  // an error when both do.
  // A decline on a tracked clean alerts the host (with the backup cleaner
  // option) instead of the plain response email.
  const tracked = check.ok === true ? check.row : null;
  const [saved, emailed] = await Promise.all([
    saveResponse(p.jobId, response),
    tracked
      ? recordResponse(tracked, p.action, response.message, siteUrl(req), suggested)
          .then((r) => (p.action === "decline" ? r.hostAlerted || true : emailHost(p, response, tracked.user_id)))
          .catch((err) => {
            console.error("Recording the cleaner's answer failed:", err);
            return emailHost(p, withSuggestion(response, suggested), tracked.user_id);
          })
      : emailHost(p, withSuggestion(response, suggested)),
  ]);
  if (!saved && !emailed) {
    return NextResponse.json({ error: "Your reply couldn't be sent. Please try again shortly." }, { status: 502 });
  }

  answered.add(signature);
  return NextResponse.json({ sent: true, saved, emailed });
}

// For the plain response email (no tracked clean to keep the suggestion on).
const withSuggestion = (r: HostResponseInput, s: { date: string; time: string } | null): HostResponseInput =>
  s ? { ...r, message: `${r.message ? `${r.message}\n\n` : ""}Suggested instead: ${shortWhen(s.date, s.time)}` } : r;

async function saveResponse(jobId: string, r: HostResponseInput): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    console.warn("Cleaner response not saved: Supabase isn't configured.");
    return false;
  }
  try {
    await saveCleaningResponse({ jobId, action: r.action, message: r.message, cleanerName: r.cleanerName });
    return true;
  } catch (err) {
    console.error("Saving cleaner response failed:", err);
    return false;
  }
}

// A confirmation is one the host can turn off (Email settings); a decline
// always goes. Turned off counts as delivered: the host chose not to get it.
async function emailHost(p: ResponsePayload, r: HostResponseInput, userId?: string): Promise<boolean> {
  if (!isEmailConfigured()) {
    console.warn("Host not emailed: RESEND_API_KEY isn't configured.");
    return false;
  }
  try {
    await sendEmail({
      to: p.hostEmail,
      replyTo: `${p.cleanerName.replace(/[<>",]/g, "")} <${p.cleanerEmail}>`,
      subject: hostResponseSubject(r),
      html: buildHostResponseEmail(r),
      text: buildHostResponseText(r),
      kind: `cleaning.response_${r.action}`,
      audience: "host",
      userId,
      category: r.action === "confirm" ? "cleaner_confirmed" : "essential",
    });
    return true;
  } catch (err) {
    console.error("Cleaner response email failed:", err);
    return false;
  }
}
