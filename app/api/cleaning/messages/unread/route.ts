import { NextRequest, NextResponse } from "next/server";
import { fetchUnread } from "@/lib/cleaning/messagesStore";
import { clientKey, supabaseMissing } from "@/lib/cleaning/http";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

const MAX_JOB_IDS = 500;

// Host side: unread cleaner messages for the given jobs. The dashboard
// polls this every 15 seconds.
export async function POST(req: NextRequest) {
  const missing = supabaseMissing();
  if (missing) return missing;
  if (isRateLimited(`cleaning:unread:${clientKey(req)}`, { windowMs: 60 * 1000, max: 30 })) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const jobIds: unknown[] = Array.isArray(body?.jobIds) ? body.jobIds : [];
  const ids = jobIds.filter((id): id is string => typeof id === "string");
  if (ids.length > MAX_JOB_IDS) {
    return NextResponse.json({ error: `At most ${MAX_JOB_IDS} jobs per request.` }, { status: 400 });
  }

  try {
    return NextResponse.json({ unread: await fetchUnread(ids) });
  } catch (err) {
    console.error("Loading unread messages failed:", err);
    return NextResponse.json({ error: "Couldn't load messages." }, { status: 502 });
  }
}
