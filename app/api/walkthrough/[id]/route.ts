import { NextResponse } from "next/server";
import { checkSeedanceTaskStatus, isValidTaskId, MissingApiKeyError } from "@/lib/walkthrough/seedance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Polled by the dashboard every few seconds while a walkthrough generates.
// Seedance only reports queued/running/succeeded/failed, never a percentage.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!isValidTaskId(params.id)) {
    return NextResponse.json({ error: "Invalid walkthrough id." }, { status: 400 });
  }

  try {
    const result = await checkSeedanceTaskStatus(params.id);
    return NextResponse.json({
      status: result.status,
      hasVideo: Boolean(result.videoUrl),
      error: result.error ?? null,
    });
  } catch (err) {
    if (err instanceof MissingApiKeyError) {
      return NextResponse.json({ error: "BYTEPLUS_API_KEY is missing on the server." }, { status: 500 });
    }
    // Transient — the client keeps polling.
    return NextResponse.json({ error: err instanceof Error ? err.message : "Status check failed." }, { status: 502 });
  }
}
