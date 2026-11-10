import { NextResponse } from "next/server";
import { finishWalkthroughJob } from "@/lib/billing/serverUsage";
import { checkSeedanceTaskStatus, isValidTaskId, MissingApiKeyError } from "@/lib/walkthrough/seedance";
import { requireUser } from "@/lib/supabase/server";
import { storeWalkthroughVideo } from "@/lib/walkthrough/videoStore";
import { deleteJob, driveJob, jobView, loadJob, type JobRow } from "@/lib/walkthrough/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A step can check and join clips.
export const maxDuration = 300;

const FAILED = ["failed", "expired", "cancelled"];

// Polled by the dashboard every few seconds while a walkthrough is made.
// Only the host who started it can check it. Each check also moves the
// video along (if the background worker isn't already).
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (!isValidTaskId(params.id)) {
    return NextResponse.json({ error: "Invalid walkthrough id." }, { status: 400 });
  }

  try {
    let job = await loadJob(params.id, auth.user.id);
    if (!job) return NextResponse.json({ error: "Walkthrough not found." }, { status: 404 });
    if (!job.clips) return legacyStatus(auth.user.id, job);
    if (job.status === "running") {
      await driveJob(job.task_id);
      job = (await loadJob(params.id, auth.user.id)) ?? job;
    }
    return NextResponse.json(jobView(job));
  } catch (err) {
    if (err instanceof MissingApiKeyError) {
      return NextResponse.json({ error: "BYTEPLUS_API_KEY is missing on the server." }, { status: 500 });
    }
    console.error(`Walkthrough ${params.id} status check failed:`, err);
    // Transient: the dashboard keeps polling.
    return NextResponse.json({ error: "Status check failed." }, { status: 502 });
  }
}

// Deletes a video: the video, its photos and its record. Not while it's
// still being made.
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (!isValidTaskId(params.id)) {
    return NextResponse.json({ error: "Invalid walkthrough id." }, { status: 400 });
  }
  try {
    const job = await loadJob(params.id, auth.user.id);
    if (!job) return NextResponse.json({ ok: true });
    if (job.status === "running") {
      return NextResponse.json({ error: "This video is still being made. Delete it once it's finished." }, { status: 409 });
    }
    await deleteJob(job);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(`Deleting walkthrough ${params.id} failed:`, err);
    return NextResponse.json({ error: "Couldn't delete this video. Please try again." }, { status: 502 });
  }
}

// Videos made before clips: one BytePlus task for the whole video.
async function legacyStatus(userId: string, job: JobRow) {
  const result = await checkSeedanceTaskStatus(job.task_id);
  const succeeded = result.status === "succeeded" && Boolean(result.videoUrl);
  const failed = FAILED.includes(result.status);
  if (succeeded) {
    await storeWalkthroughVideo(userId, job.task_id, result.videoUrl!).catch((err) => console.error(`Saving walkthrough ${job.task_id} failed:`, err));
  }
  let refunded = false;
  if (succeeded || failed) {
    refunded = await finishWalkthroughJob(userId, job.task_id, succeeded ? "succeeded" : "failed").catch(() => false);
  }
  return NextResponse.json({
    status: succeeded ? "succeeded" : failed ? "failed" : "running",
    clipsTotal: 0,
    clipsDone: 0,
    dropped: [],
    error: failed ? `${result.error || "The walkthrough failed to generate."}${refunded ? " It doesn't count towards this month's videos." : ""}` : null,
    hasVideo: Boolean(result.videoUrl),
  });
}
