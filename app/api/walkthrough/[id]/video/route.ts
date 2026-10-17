import { NextRequest, NextResponse } from "next/server";
import { ownsWalkthroughJob } from "@/lib/billing/serverUsage";
import { requireUser } from "@/lib/supabase/server";
import { checkSeedanceTaskStatus, isValidTaskId } from "@/lib/walkthrough/seedance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Streams the finished video through this site. BytePlus's own video URLs
// are presigned on another origin (and expire ~24h after generation), so
// proxying lets the <video> element and the Download button both work
// same-origin. Only ever fetches the URL BytePlus returns for this task.
// ?download=1 adds an attachment Content-Disposition. Only for the host
// who started the video.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (!isValidTaskId(params.id)) {
    return NextResponse.json({ error: "Invalid walkthrough id." }, { status: 400 });
  }
  try {
    if (!(await ownsWalkthroughJob(auth.user.id, params.id))) {
      return NextResponse.json({ error: "Walkthrough not found." }, { status: 404 });
    }
  } catch {
    return NextResponse.json({ error: "Could not look up this walkthrough." }, { status: 502 });
  }

  let videoUrl: string | undefined;
  try {
    const result = await checkSeedanceTaskStatus(params.id);
    videoUrl = result.status === "succeeded" ? result.videoUrl : undefined;
  } catch {
    return NextResponse.json({ error: "Could not look up this walkthrough." }, { status: 502 });
  }
  if (!videoUrl) {
    return NextResponse.json({ error: "This walkthrough has no finished video." }, { status: 404 });
  }

  const range = req.headers.get("range");
  const upstream = await fetch(videoUrl, { headers: range ? { Range: range } : undefined });
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ error: "Could not fetch the video." }, { status: 502 });
  }

  const headers = new Headers({
    "Content-Type": upstream.headers.get("content-type") || "video/mp4",
    "Cache-Control": "private, max-age=3600",
    "Accept-Ranges": "bytes",
  });
  for (const h of ["content-length", "content-range"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (req.nextUrl.searchParams.get("download") === "1") {
    headers.set("Content-Disposition", 'attachment; filename="property-walkthrough.mp4"');
  }

  return new Response(upstream.body, { status: upstream.status, headers });
}
