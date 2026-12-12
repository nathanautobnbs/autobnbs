import { NextRequest, NextResponse } from "next/server";
import { fetchLatestResponses, isSupabaseConfigured } from "@/lib/cleaning/responsesStore";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { requireUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

const JOB_ID_RE = /^[\w:-]{1,120}$/;
const MAX_JOB_IDS = 200;

// Latest cleaner response for each of the given job ids. POST so a long
// list of ids doesn't end up in a URL. Runs as the host, so RLS only
// returns responses to jobs they own.
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Cleaner responses aren't connected yet (Supabase keys missing).", code: "not_configured" },
      { status: 503 }
    );
  }
  // The dashboard polls every 60s; this leaves plenty of headroom.
  if (isRateLimited(`cleaning:responses:${auth.user.id}`, { windowMs: 60 * 1000, max: 30 })) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const jobIds: unknown[] = Array.isArray(body?.jobIds) ? body.jobIds : [];
  const valid = jobIds.filter((id): id is string => typeof id === "string" && JOB_ID_RE.test(id));
  if (valid.length > MAX_JOB_IDS) {
    return NextResponse.json({ error: `At most ${MAX_JOB_IDS} jobs per request.` }, { status: 400 });
  }

  try {
    return NextResponse.json({ responses: await fetchLatestResponses(valid, auth.user) });
  } catch (err) {
    console.error("Fetching cleaner responses failed:", err);
    return NextResponse.json({ error: "Couldn't load cleaner responses." }, { status: 502 });
  }
}
