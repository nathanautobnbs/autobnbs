// Server-only: Seedance video clips on BytePlus ModelArk for the
// Walkthrough Builder.
//
// Honesty first: every photo becomes its own short clip, made from that one
// photo (it is the clip's first frame), with gentle camera movement inside
// that room only. Every clip glides forward the same way, so joined with a
// short dissolve while moving (lib/walkthrough/ffmpeg.ts) they play like
// one continuous flythrough, but nothing is ever made between two rooms:
// the video never shows the camera travelling from one room into another
// and never implies how rooms connect. Each clip's first and last frames
// are checked against its photo (lib/walkthrough/jobs.ts).

import { ARK_BASE_URL, BytePlusAccountError, ContentFilterError, MissingApiKeyError, arkAuthHeader } from "@/lib/ai/byteplus";
import { AI_MODELS } from "@/lib/ai/models";
import { alertProviderFailure } from "@/lib/ai/outage";

export { MissingApiKeyError };

// Dreamina Seedance 2.5 (lib/ai/models.ts). The model must be activated for
// the account in the ModelArk console, or every request fails with
// ModelNotOpen.
const SEEDANCE_MODEL = AI_MODELS.walkthroughVideo;

// BytePlus rejects images under 300px on either side; photos are upscaled
// to at least this so they don't look soft in the video.
export const SEEDANCE_MIN_REFERENCE_DIMENSION_PX = 600;

// BytePlus rejects images outside this aspect ratio range.
export const SEEDANCE_MIN_ASPECT_RATIO = 0.4;
export const SEEDANCE_MAX_ASPECT_RATIO = 2.5;

export const WALKTHROUGH_MIN_PHOTOS = 2;
export const WALKTHROUGH_MAX_PHOTOS = 12;

// Each clip's length. Seedance charges by the second, so longer clips
// would cost more per video: kept at 4. Also shown to the host
// (components/dashboard/WalkthroughBuilder.tsx mirrors it).
export const CLIP_SECONDS = 4;
export const VIDEO_RESOLUTION = "720p";

// The same for every clip. It names no rooms and describes no route: the
// photo is the whole scene.
export const CLIP_PROMPT = `A short real estate video clip of the one room in this photo, filmed on a stabilised gimbal.

Camera: one section of a smooth drone flythrough. The camera is already moving at the very first frame and creeps straight forward very slowly at one steady speed for the whole clip: no speeding up, slowing down or stopping. The whole clip covers only a tiny distance, about 30 centimetres (one small step), so the view at the end is almost the same as the photo, just slightly closer. Like a stabilised drone or gimbal: perfectly smooth and level, no shake, no cuts. Straight ahead only, towards the middle of the photo: no turning, panning, tilting, rotating or sideways drift. Never travel down hallways, across the room or towards a door. Everything visible at the end of the clip must already be visible in the photo: never show anything beyond the photo's edges. The camera never moves through a doorway, window or opening and never leaves this room.

Keep the room exactly as it is in the photo:
- Don't add doors, openings, windows, rooms, furniture, decor or features that aren't in the photo.
- Don't change the layout, and don't make the space look bigger.
- Keep every object, surface and finish the same, in the same condition.
- Lights that are off stay off. Keep the lighting and time of day as they are: a night photo stays night, with dark windows.
- No people, no animals, no text or captions.

Natural, realistic and true to the photo.`;

// For two rooms the host says connect (you can walk straight from one into
// the next): a clip from the end of the first room's clip (first frame) to
// the start of the next one's (last frame). Its middle frames are checked
// for anything invented (lib/walkthrough/jobs.ts).
export const TRANSITION_PROMPT = `A short real estate video clip: one smooth, continuous drone glide through a real home, from the first image to the last image. Both images are real photos of this home.

Camera: already moving at the very first frame, at one slow, steady speed the whole way, like a stabilised drone or gimbal: smooth and level, no shake, no cuts, no fades. It travels along the real path between the two views: within the same room, or through the real opening that leads from the first space into the second. It ends exactly on the last image.

Only show what is in the two images:
- Don't add rooms, hallways, doors, doorways, openings, windows, stairs, furniture, decor or features that aren't in the images.
- Don't change the layout or make spaces look bigger.
- Keep every object, surface and finish the same, in the same condition. Keep the lighting and time of day as they are.
- No people, no animals, no text or captions.

Natural, realistic and true to the photos.`;

const CONTENT_FILTER = /SensitiveContent|ContentFilter|Moderation|RiskControl|PolicyViolation|inappropriate/i;
const ACCOUNT_ERRORS = /AuthenticationError|InvalidApiKey|ModelNotOpen|AccessDenied|AccountOverdue|Insufficient|Quota/i;

// Starts one room's clip from its photo (a public URL or a base64 data URI).
// Async: returns the BytePlus task id to poll.
// A failure that isn't the photo's (a filtered photo) emails the admins,
// at most hourly (lib/ai/outage.ts).
export async function startClip(imageUrl: string): Promise<string> {
  return startTask(CLIP_PROMPT, [{ type: "image_url", image_url: { url: imageUrl }, role: "first_frame" }]);
}

// Starts a transition between two connected rooms: from `firstUrl` (the
// end of the first room's clip) to `lastUrl` (the start of the next).
export async function startTransition(firstUrl: string, lastUrl: string): Promise<string> {
  return startTask(TRANSITION_PROMPT, [
    { type: "image_url", image_url: { url: firstUrl }, role: "first_frame" },
    { type: "image_url", image_url: { url: lastUrl }, role: "last_frame" },
  ]);
}

type ImagePart = { type: "image_url"; image_url: { url: string }; role: "first_frame" | "last_frame" };

async function startTask(prompt: string, images: ImagePart[]): Promise<string> {
  try {
    return await startTaskOnce(prompt, images);
  } catch (err) {
    if (!(err instanceof ContentFilterError)) await alertProviderFailure("BytePlus", err);
    throw err;
  }
}

async function startTaskOnce(prompt: string, images: ImagePart[]): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${ARK_BASE_URL}/contents/generations/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: arkAuthHeader() },
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({
        model: SEEDANCE_MODEL,
        content: [{ type: "text", text: prompt }, ...images],
        // The (first) photo's own shape: any other ratio would crop it or
        // make the model invent what's beyond its edges.
        ratio: "adaptive",
        resolution: VIDEO_RESOLUTION,
        duration: CLIP_SECONDS,
        generate_audio: false,
        watermark: false,
      }),
    });
  } catch (err) {
    if (err instanceof MissingApiKeyError) throw err;
    throw new Error(`Couldn't reach BytePlus: ${err instanceof Error ? err.message : err}`);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const code = String(data?.error?.code ?? "");
    const detail = `Seedance request failed (${res.status} ${code}): ${data?.error?.message ?? "no details"}`;
    if (CONTENT_FILTER.test(`${code} ${data?.error?.message ?? ""}`)) throw new ContentFilterError(detail);
    if (res.status === 401 || res.status === 403 || ACCOUNT_ERRORS.test(code)) {
      console.error(detail);
      throw new BytePlusAccountError(detail);
    }
    throw new Error(detail);
  }
  if (typeof data?.id !== "string") throw new Error("Seedance didn't return a task id.");
  return data.id;
}

export type SeedanceStatus = {
  status: "queued" | "running" | "succeeded" | "failed" | string;
  videoUrl?: string;
  error?: string;
};

export async function checkSeedanceTaskStatus(taskId: string): Promise<SeedanceStatus> {
  const res = await fetch(`${ARK_BASE_URL}/contents/generations/tasks/${encodeURIComponent(taskId)}`, {
    headers: { Authorization: arkAuthHeader() },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error?.message || `BytePlus status check failed (${res.status})`);
  }
  return {
    status: data.status,
    videoUrl: data.content?.video_url,
    error: data.error?.message,
  };
}

// Walkthrough ids (ours, "wt-<uuid>", or an older video's BytePlus task id)
// are opaque tokens; reject anything else before it goes into a URL path.
export function isValidTaskId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(id);
}
