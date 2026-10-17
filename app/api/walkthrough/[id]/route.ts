import { NextResponse } from "next/server";
import { finishWalkthroughJob, ownsWalkthroughJob } from "@/lib/billing/serverUsage";
import { checkSeedanceTaskStatus, isValidTaskId, MissingApiKeyError } from "@/lib/walkthrough/seedance";
import { requireUser } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FAILED = ["failed", "expired", "cancelled"];

// Polled by the dashboard every few seconds while a walkthrough generates.
// Seedance only reports queued/running/succeeded/failed, never a percentage.
// Only the host who started the video can check it. Once it finishes, the
// result is recorded; a failed video gives its count back (`refunded`).
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (!isValidTaskId(params.id)) {
    return NextResponse.json({ error: "Invalid walkthrough id." }, { status: 400 });
  }

  try {
    if (!(await ownsWalkthroughJob(auth.user.id, params.id))) {
      return NextResponse.json({ error: "Walkthrough not found." }, { status: 404 });
    }
    const result = await checkSeedanceTaskStatus(params.id);
    const succeeded = result.status === "succeeded" && Boolean(result.videoUrl);
    const failed = FAILED.includes(result.status);
    let refunded = false;
    if (succeeded || failed) {
      refunded = await finishWalkthroughJob(auth.user.id, params.id, succeeded ? "succeeded" : "failed").catch((err) => {
        console.error(`Recording walkthrough ${params.id} result failed:`, err);
        return false;
      });
    }
    return NextResponse.json({
      status: result.status,
      hasVideo: Boolean(result.videoUrl),
      error: result.error ?? null,
      refunded,
    });
  } catch (err) {
    if (err instanceof MissingApiKeyError) {
      return NextResponse.json({ error: "BYTEPLUS_API_KEY is missing on the server." }, { status: 500 });
    }
    // Transient — the client keeps polling.
    return NextResponse.json({ error: err instanceof Error ? err.message : "Status check failed." }, { status: 502 });
  }
}
