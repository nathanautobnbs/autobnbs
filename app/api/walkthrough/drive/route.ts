import { NextRequest, NextResponse } from "next/server";
import { siteUrl } from "@/lib/cleaning/http";
import { isCronRequest } from "@/lib/cron";
import { driveJob, kickWorker } from "@/lib/walkthrough/jobs";
import { isValidTaskId } from "@/lib/walkthrough/seedance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// The background worker for one walkthrough video (lib/walkthrough/jobs.ts):
// checks its clips every 10 seconds for about four minutes, then, if the
// video still isn't done, hands over to a fresh copy of itself. Called by
// the generate route and the hourly cron, with the cron secret.
export async function POST(req: NextRequest) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Unauthorised." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" && isValidTaskId(body.id) ? body.id : null;
  if (!id) return NextResponse.json({ error: "Invalid walkthrough id." }, { status: 400 });

  let done: boolean | null = null;
  try {
    // A status check from the dashboard may hold the job for a moment.
    for (let tries = 0; tries < 4 && done === null; tries++) {
      if (tries > 0) await new Promise((r) => setTimeout(r, 5_000));
      done = await driveJob(id, { budgetMs: 250_000, pauseMs: 10_000 });
    }
  } catch (err) {
    // Not handed over, so a lasting fault can't loop: the hourly cron (or
    // the host's next status check) picks the video up again.
    console.error(`Walkthrough worker for ${id} failed:`, err);
    return NextResponse.json({ id, done: false }, { status: 500 });
  }
  if (done === false) await kickWorker(siteUrl(req), id);
  return NextResponse.json({ id, done });
}
