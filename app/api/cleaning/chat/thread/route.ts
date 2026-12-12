import { NextRequest, NextResponse } from "next/server";
import { fetchThread } from "@/lib/cleaning/messagesStore";
import { clientKey, supabaseMissing, verifyChatToken } from "@/lib/cleaning/http";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { CLOSED_TEXT, publicJobState } from "@/lib/cleaning/publicJob";

export const runtime = "nodejs";

// Cleaner side: the conversation for the one job their chat link is for.
// The job id comes from the signed token, never from the request.
export async function POST(req: NextRequest) {
  const missing = supabaseMissing();
  if (missing) return missing;
  if (isRateLimited(`cleaning:chat-thread:${clientKey(req)}`, { windowMs: 60 * 1000, max: 30 })) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const verified = verifyChatToken(body?.token);
  if ("error" in verified) return verified.error;
  // Closed once the clean is cancelled, finished or past.
  const state = await publicJobState(verified.payload.jobId).catch(() => "cancelled" as const);
  if (state !== "open") return NextResponse.json({ error: CLOSED_TEXT[state].title + ".", code: "closed" }, { status: 410 });

  try {
    const thread = await fetchThread(verified.payload.jobId);
    // The cleaner doesn't need the host's read receipts.
    return NextResponse.json({ ...thread, messages: thread.messages.map((m) => ({ ...m, readAt: null })) });
  } catch (err) {
    console.error("Loading cleaner chat failed:", err);
    return NextResponse.json({ error: "Couldn't load messages. Please try again." }, { status: 502 });
  }
}
