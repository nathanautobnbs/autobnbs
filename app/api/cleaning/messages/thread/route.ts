import { NextRequest, NextResponse } from "next/server";
import { fetchThread } from "@/lib/cleaning/messagesStore";
import { JOB_ID_RE } from "@/lib/cleaning/supabase";
import { clientKey, supabaseMissing } from "@/lib/cleaning/http";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Host side: a job's whole conversation (responses first, then messages).
export async function POST(req: NextRequest) {
  const missing = supabaseMissing();
  if (missing) return missing;
  if (isRateLimited(`cleaning:thread:${clientKey(req)}`, { windowMs: 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : "";
  if (!JOB_ID_RE.test(jobId)) return NextResponse.json({ error: "Unknown job." }, { status: 400 });

  try {
    return NextResponse.json(await fetchThread(jobId));
  } catch (err) {
    console.error("Loading chat thread failed:", err);
    return NextResponse.json({ error: "Couldn't load messages." }, { status: 502 });
  }
}
