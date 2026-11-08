// Server-only: keeps finished walkthrough videos. BytePlus's own link
// expires about a day after the video is made, so the first status check
// that sees it finished copies it into the property-media bucket
// (<user id>/<property id>/videos/<task id>.mp4) and records where.

import { supabaseRest } from "@/lib/cleaning/supabase";
import { uploadMedia } from "@/lib/supabase/storage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The bucket's limit.
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export const isPropertyId = (id: unknown): id is string => typeof id === "string" && UUID_RE.test(id);

// Whether the property is the host's.
export async function ownsProperty(userId: string, propertyId: string): Promise<boolean> {
  if (!isPropertyId(propertyId)) return false;
  const res = await supabaseRest(`properties?id=eq.${propertyId}&user_id=eq.${userId}&select=id`, { method: "GET" });
  return ((await res.json()) as unknown[]).length > 0;
}

type JobRow = { property_id: string | null; video_path: string | null };

async function job(userId: string, taskId: string): Promise<JobRow | null> {
  const res = await supabaseRest(
    `walkthrough_jobs?task_id=eq.${encodeURIComponent(taskId)}&user_id=eq.${userId}&select=property_id,video_path`,
    { method: "GET" }
  );
  return ((await res.json()) as JobRow[])[0] ?? null;
}

// Copies the finished video into storage, once. Returns its path, or null
// when the video has no property (made before videos had one, and its
// property since deleted) or couldn't be copied (it's tried again on the
// next status check, while BytePlus still has it).
export async function storeWalkthroughVideo(userId: string, taskId: string, videoUrl: string): Promise<string | null> {
  const row = await job(userId, taskId);
  if (!row?.property_id) return null;
  if (row.video_path) return row.video_path;

  const res = await fetch(videoUrl, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`Fetching the finished video failed (${res.status}).`);
  const body = await res.arrayBuffer();
  if (body.byteLength > MAX_VIDEO_BYTES) throw new Error(`The video is too big to keep (${body.byteLength} bytes).`);

  const path = `${userId}/${row.property_id}/videos/${taskId.replace(/[^\w-]/g, "_")}.mp4`;
  await uploadMedia(path, body, "video/mp4");
  await supabaseRest(`walkthrough_jobs?task_id=eq.${encodeURIComponent(taskId)}&user_id=eq.${userId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ video_path: path }),
  });
  return path;
}
