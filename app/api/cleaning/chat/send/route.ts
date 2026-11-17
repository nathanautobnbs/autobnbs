import { NextRequest, NextResponse } from "next/server";
import { buildChatEmail, buildChatEmailText, chatEmailSubject, cleanMultiline } from "@/lib/cleaning/jobEmail";
import { insertMessage } from "@/lib/cleaning/messagesStore";
import { clientKey, mailbox, siteUrl, supabaseMissing, verifyChatToken } from "@/lib/cleaning/http";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { CLOSED_TEXT, publicJobState } from "@/lib/cleaning/publicJob";
import { isEmailConfigured, sendEmail } from "@/lib/email/send";

export const runtime = "nodejs";

// Cleaner side: saves their reply (it appears in the host's chat) and
// emails the host in case they're not on the dashboard.
export async function POST(req: NextRequest) {
  const missing = supabaseMissing();
  if (missing) return missing;

  const body = await req.json().catch(() => null);
  const verified = verifyChatToken(body?.token);
  if ("error" in verified) return verified.error;
  // Closed once the clean is cancelled, finished or past.
  const state = await publicJobState(verified.payload.jobId).catch(() => "cancelled" as const);
  if (state !== "open") return NextResponse.json({ error: CLOSED_TEXT[state].title + ".", code: "closed" }, { status: 410 });
  const p = verified.payload;

  // Per link and per IP, so one leaked link can't be used to flood the host.
  const signature = String(body.token).split(".")[1];
  if (
    isRateLimited(`cleaning:chat-send:${signature}`, { windowMs: 10 * 60 * 1000, max: 20 }) ||
    isRateLimited(`cleaning:chat-send-ip:${clientKey(req)}`, { windowMs: 10 * 60 * 1000, max: 40 })
  ) {
    return NextResponse.json({ error: "Too many messages. Please try again in a few minutes." }, { status: 429 });
  }

  const message = cleanMultiline(body?.message, 2000);
  if (!message) return NextResponse.json({ error: "Write a message first." }, { status: 400 });

  let saved;
  try {
    saved = await insertMessage({ jobId: p.jobId, sender: "cleaner", name: p.cleanerName, message });
  } catch (err) {
    console.error("Saving cleaner message failed:", err);
    return NextResponse.json({ error: "Your message couldn't be sent. Please try again." }, { status: 502 });
  }

  // Best effort: the message is already in the host's chat.
  if (isEmailConfigured()) {
    const email = {
      propertyName: p.propertyName,
      date: p.date,
      time: p.time,
      fromName: p.cleanerName,
      toName: p.hostName,
      message,
      buttonUrl: `${siteUrl(req)}/dashboard`,
    };
    try {
      await sendEmail({
        to: p.hostEmail,
        replyTo: mailbox(p.cleanerName, p.cleanerEmail),
        subject: chatEmailSubject(email, "host"),
        html: buildChatEmail(email, "host"),
        text: buildChatEmailText(email, "host"),
        kind: "cleaning.chat_to_host",
        audience: "host",
        category: "essential",
      });
    } catch (err) {
      console.error("Chat email to host failed:", err);
    }
  }

  return NextResponse.json({ message: { ...saved, readAt: null } });
}
