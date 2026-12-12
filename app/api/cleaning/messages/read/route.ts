import { NextRequest, NextResponse } from "next/server";
import { markCleanerMessagesRead } from "@/lib/cleaning/messagesStore";
import { JOB_ID_RE } from "@/lib/cleaning/supabase";
import { supabaseMissing } from "@/lib/cleaning/http";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Host side: marks the cleaner's messages on a job as read (chat opened).
// Runs as the host, so RLS only lets it touch their own jobs.
export async function POST(req: NextRequest) {
  const missing = supabaseMissing();
  if (missing) return missing;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`cleaning:read:${auth.user.id}`, { windowMs: 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : "";
  if (!JOB_ID_RE.test(jobId)) return NextResponse.json({ error: "Unknown job." }, { status: 400 });

  try {
    await markCleanerMessagesRead(jobId, auth.user);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Marking messages read failed:", err);
    return NextResponse.json({ error: "Couldn't update messages." }, { status: 502 });
  }
}
