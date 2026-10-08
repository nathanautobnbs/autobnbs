import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { buildChatEmail, buildChatEmailText, chatEmailSubject, cleanMultiline } from "@/lib/cleaning/jobEmail";
import { insertMessage } from "@/lib/cleaning/messagesStore";
import { clientKey, mailbox, siteUrl, supabaseMissing, verifyChatToken } from "@/lib/cleaning/http";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Cleaner side: saves their reply (it appears in the host's chat) and
// emails the host in case they're not on the dashboard.
export async function POST(req: NextRequest) {
  const missing = supabaseMissing();
  if (missing) return missing;

  const body = await req.json().catch(() => null);
  const verified = verifyChatToken(body?.token);
  if ("error" in verified) return verified.error;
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
  if (process.env.RESEND_API_KEY) {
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
      const resend = new Resend(process.env.RESEND_API_KEY);
      const { error } = await resend.emails.send({
        from: "AutoBNBs <contact@autobnbs.com>",
        to: [p.hostEmail],
        replyTo: mailbox(p.cleanerName, p.cleanerEmail),
        subject: chatEmailSubject(email, "host"),
        html: buildChatEmail(email, "host"),
        text: buildChatEmailText(email, "host"),
      });
      if (error) console.error("Resend rejected chat email to host:", error.message);
    } catch (err) {
      console.error("Chat email to host failed:", err);
    }
  }

  return NextResponse.json({ message: { ...saved, readAt: null } });
}
