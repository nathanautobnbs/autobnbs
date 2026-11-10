import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { streamMedia } from "@/lib/supabase/storage";
import { loadJob } from "@/lib/walkthrough/jobs";
import { checkSeedanceTaskStatus, isValidTaskId } from "@/lib/walkthrough/seedance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Streams the finished video through this site, so the <video> element and
// the Download button work same-origin. Saved videos come from storage; an
// older video not saved yet comes from BytePlus while its link lasts (about
// a day). ?download=1 adds an attachment Content-Disposition. Only for the
// host who made it.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (!isValidTaskId(params.id)) {
    return NextResponse.json({ error: "Invalid walkthrough id." }, { status: 400 });
  }
  const range = req.headers.get("range");

  let upstream: Response;
  try {
    const job = await loadJob(params.id, auth.user.id);
    if (!job) return NextResponse.json({ error: "Walkthrough not found." }, { status: 404 });
    if (job.video_path) {
      upstream = await streamMedia(job.video_path, range);
    } else {
      const result = job.clips ? null : await checkSeedanceTaskStatus(params.id);
      const videoUrl = result?.status === "succeeded" ? result.videoUrl : undefined;
      if (!videoUrl) return NextResponse.json({ error: "This walkthrough has no finished video." }, { status: 404 });
      upstream = await fetch(videoUrl, { headers: range ? { Range: range } : undefined });
    }
  } catch {
    return NextResponse.json({ error: "Could not fetch the video." }, { status: 502 });
  }
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ error: "Could not fetch the video." }, { status: 502 });
  }

  const headers = new Headers({
    "Content-Type": "video/mp4",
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
