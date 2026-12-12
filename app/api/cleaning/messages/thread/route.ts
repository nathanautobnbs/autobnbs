import { NextRequest, NextResponse } from "next/server";
import { fetchThread } from "@/lib/cleaning/messagesStore";
import { JOB_ID_RE } from "@/lib/cleaning/supabase";
import { supabaseMissing } from "@/lib/cleaning/http";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Host side: a job's whole conversation (responses first, then messages).
// Runs as the host, so a job they don't own comes back empty.
export async function POST(req: NextRequest) {
  const missing = supabaseMissing();
  if (missing) return missing;
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`cleaning:thread:${auth.user.id}`, { windowMs: 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const jobId = typeof body?.jobId === "string" ? body.jobId : "";
  if (!JOB_ID_RE.test(jobId)) return NextResponse.json({ error: "Unknown job." }, { status: 400 });

  try {
    return NextResponse.json(await fetchThread(jobId, auth.user));
  } catch (err) {
    console.error("Loading chat thread failed:", err);
    return NextResponse.json({ error: "Couldn't load messages." }, { status: 502 });
  }
}
