// Ported from surveyor's lib/seedance.ts (property walkthrough parts only).
// Keep the model ID, prompt and limits in sync with that project — they
// were all confirmed live there.

const ARK_BASE_URL = "https://ark.ap-southeast.bytepluses.com/api/v3";
// Dreamina Seedance 2.5 on BytePlus Ark. The model must be activated for the
// account in the Ark Console first, otherwise every request 404s with
// ModelNotOpen regardless of how correct the request body is.
const SEEDANCE_MODEL = "dreamina-seedance-2-5-260628";

// BytePlus rejects reference images under 300px on either side; photos are
// upscaled to at least this on upload so they don't look soft in the video.
export const SEEDANCE_MIN_REFERENCE_DIMENSION_PX = 600;

// BytePlus rejects reference images outside this aspect ratio range.
export const SEEDANCE_MIN_ASPECT_RATIO = 0.4;
export const SEEDANCE_MAX_ASPECT_RATIO = 2.5;

export const WALKTHROUGH_MIN_PHOTOS = 2;
export const WALKTHROUGH_MAX_PHOTOS = 12;

// A fixed duration gets rushed as photo count grows, so scale per photo,
// clamped to Seedance's accepted range.
const SECONDS_PER_PHOTO = 2.2;
const MIN_DURATION_SECONDS = 8;
const MAX_DURATION_SECONDS = 30;

export function computeWalkthroughDuration(photoCount: number): number {
  const raw = Math.round(photoCount * SECONDS_PER_PHOTO);
  return Math.min(MAX_DURATION_SECONDS, Math.max(MIN_DURATION_SECONDS, raw));
}

// Locked prompt template — confirmed live to produce smooth, continuous
// drone motion with no cuts. Room order comes from the order of the
// reference images, not from naming rooms in the text (naming them biased
// the model toward separate, disconnected shots). Do not edit without
// re-testing against that regression.
const DRONE_PROMPT = `A continuous aerial real estate walkthrough, captured by a drone camera holding a fixed low altitude throughout — no footsteps, no vertical bounce, no up-and-down bob, the frame stays level like it is mounted on a stabilized gimbal, never touching the ground.

The camera glides forward through the property in one unbroken shot, never cutting, never restarting, never jumping to a new angle. It moves through each room in the detected order, as one seamless flowing path — not a series of separate shots.

The motion is not one flat constant speed. Near the entry the glide is slow and deliberate. Through open spaces it widens into a smooth sweeping drift. Approaching later rooms it eases into a gentle slow rise. Each change in speed happens gradually, like a drone pilot easing the throttle, never a sudden jolt.

Warm natural daylight throughout, consistent lighting across all rooms, premium real estate cinematography style.`;

export class MissingApiKeyError extends Error {}

function authHeader(): string {
  const key = process.env.BYTEPLUS_API_KEY;
  if (!key) {
    throw new MissingApiKeyError("BYTEPLUS_API_KEY is not configured.");
  }
  return `Bearer ${key}`;
}

// Starts a Seedance omni-reference generation task. imageUrls (public URLs
// or base64 data URIs) must already be in walkthrough order and already
// vetted for people. Async: returns a task id to poll.
export async function startWalkthroughVideo(
  imageUrls: string[],
  durationSeconds: number
): Promise<{ id: string }> {
  const res = await fetch(`${ARK_BASE_URL}/contents/generations/tasks`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader(),
    },
    body: JSON.stringify({
      model: SEEDANCE_MODEL,
      content: [
        { type: "text", text: DRONE_PROMPT },
        ...imageUrls.map((url) => ({
          type: "image_url",
          image_url: { url },
          role: "reference_image",
        })),
      ],
      omni_reference_task_type: "reference",
      resolution: "480p",
      ratio: "16:9",
      duration: durationSeconds,
      generate_audio: false,
      watermark: false,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error?.message || `BytePlus request failed (${res.status})`);
  }
  return { id: data.id };
}

export type SeedanceStatus = {
  status: "queued" | "running" | "succeeded" | "failed" | string;
  videoUrl?: string;
  error?: string;
};

export async function checkSeedanceTaskStatus(taskId: string): Promise<SeedanceStatus> {
  const res = await fetch(`${ARK_BASE_URL}/contents/generations/tasks/${encodeURIComponent(taskId)}`, {
    headers: { Authorization: authHeader() },
    cache: "no-store",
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

// BytePlus task IDs are opaque tokens; reject anything else before it goes
// into a URL path.
export function isValidTaskId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(id);
}
