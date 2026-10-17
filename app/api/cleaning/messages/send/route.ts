import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { isISODate, isTime } from "@/lib/cleaning/dates";
import { buildChatEmail, buildChatEmailText, chatEmailSubject, clean, cleanMultiline } from "@/lib/cleaning/jobEmail";
import { insertMessage, ownsJob } from "@/lib/cleaning/messagesStore";
import { LinkSecretMissingError, responseExpiry, signResponseToken } from "@/lib/cleaning/responseToken";
import { JOB_ID_RE } from "@/lib/cleaning/supabase";
import { EMAIL_RE, mailbox, siteUrl, supabaseMissing } from "@/lib/cleaning/http";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { refundUsage, takeUsage } from "@/lib/billing/serverUsage";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Host side: saves the host's message and emails it to the cleaner with a
// Reply button (a signed chat link for this job only). The message is saved
// as the host, so RLS only accepts it on a job they own.
export async function POST(req: NextRequest) {
  const missing = supabaseMissing();
  if (missing) return missing;
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json(
      { error: "Email isn't set up yet: RESEND_API_KEY is missing on the server." },
      { status: 503 }
    );
  }
  if (isRateLimited(`cleaning:message:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 30 })) {
    return NextResponse.json({ error: "Too many messages. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : "";
  const message = cleanMultiline(body?.message, 2000);
  const host = { name: clean(body?.host?.name, 100), email: clean(body?.host?.email, 254) };
  const cleaner = { name: clean(body?.cleaner?.name, 100), email: clean(body?.cleaner?.email, 254) };
  const propertyName = clean(body?.propertyName, 120);
  const address = clean(body?.propertyAddress, 200);
  const date = body?.date;
  const time = body?.time ?? null;

  if (!message) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
  if (!JOB_ID_RE.test(jobId) || !propertyName || !isISODate(date) || (time !== null && !isTime(time))) {
    return NextResponse.json({ error: "Job details are incomplete." }, { status: 400 });
  }
  if (!cleaner.name || !EMAIL_RE.test(cleaner.email)) {
    return NextResponse.json({ error: "This job's cleaner doesn't have a valid email address." }, { status: 400 });
  }
  if (!host.name || !EMAIL_RE.test(host.email)) {
    return NextResponse.json({ error: "Add your name and email under Your details first." }, { status: 400 });
  }

  try {
    if (!(await ownsJob(jobId, auth.user))) return NextResponse.json({ error: "Unknown job." }, { status: 404 });
  } catch (err) {
    console.error("Checking job owner failed:", err);
    return NextResponse.json({ error: "Your message couldn't be sent. Please try again." }, { status: 502 });
  }

  let replyUrl: string;
  try {
    const token = signResponseToken({
      action: "chat",
      jobId,
      propertyName,
      address,
      date,
      time,
      cleanerName: cleaner.name,
      cleanerEmail: cleaner.email,
      hostName: host.name,
      hostEmail: host.email,
      exp: responseExpiry(date),
    });
    replyUrl = `${siteUrl(req)}/cleaning/chat?t=${token}`;
  } catch (err) {
    if (!(err instanceof LinkSecretMissingError)) throw err;
    return NextResponse.json({ error: "Email links aren't set up yet: CLEANING_LINK_SECRET is missing." }, { status: 503 });
  }

  // Each message emails the cleaner, so it counts as one email; given back
  // if the email doesn't go. At the limit the message isn't saved either,
  // since the cleaner would never hear about it.
  let taken;
  try {
    taken = await takeUsage(auth.user.id, "emails");
  } catch (err) {
    console.error("Counting cleaning email usage failed:", err);
    return NextResponse.json({ error: "Your message couldn't be sent. Please try again." }, { status: 502 });
  }
  if ("error" in taken) return taken.error;

  let saved;
  try {
    saved = await insertMessage({ jobId, sender: "host", name: host.name, message }, auth.user);
  } catch (err) {
    console.error("Saving host message failed:", err);
    await refundUsage(taken.ticket);
    return NextResponse.json({ error: "Your message couldn't be sent. Please try again." }, { status: 502 });
  }

  // The message is saved either way; report whether the email went too.
  const email = { propertyName, date, time, fromName: host.name, toName: cleaner.name, message, buttonUrl: replyUrl };
  let emailed = false;
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "AutoBNBs <contact@autobnbs.com>",
      to: [cleaner.email],
      replyTo: mailbox(host.name, host.email),
      subject: chatEmailSubject(email, "cleaner"),
      html: buildChatEmail(email, "cleaner"),
      text: buildChatEmailText(email, "cleaner"),
    });
    if (error) console.error("Resend rejected chat email to cleaner:", error.message);
    else emailed = true;
  } catch (err) {
    console.error("Chat email to cleaner failed:", err);
  }

  if (!emailed) await refundUsage(taken.ticket);
  return NextResponse.json({ message: saved, emailed });
}
