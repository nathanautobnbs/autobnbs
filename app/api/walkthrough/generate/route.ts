import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import {
  SEEDANCE_MIN_REFERENCE_DIMENSION_PX,
  SEEDANCE_MIN_ASPECT_RATIO,
  SEEDANCE_MAX_ASPECT_RATIO,
  WALKTHROUGH_MIN_PHOTOS,
  WALKTHROUGH_MAX_PHOTOS,
} from "@/lib/walkthrough/seedance";
import { checkPhotos, VisionCheckError, type PhotoCheck } from "@/lib/walkthrough/vision";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { busyResponse } from "@/lib/ai/busyResponse";
import { AI_UNAVAILABLE, NOT_COUNTED } from "@/lib/ai/outage";
import { refundUsage, takeUsage, type UsageTicket } from "@/lib/billing/serverUsage";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { siteUrl } from "@/lib/cleaning/http";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { isPropertyId, ownsProperty } from "@/lib/walkthrough/videoStore";
import { parseMusic } from "@/lib/walkthrough/ffmpeg";
import { createJob, driveJob, jobFolder, kickWorker, newJobId, type Clip } from "@/lib/walkthrough/jobs";
import { deleteMediaFolder, uploadMedia } from "@/lib/supabase/storage";

export const runtime = "nodejs";
export const maxDuration = 120;

// The dashboard sends 1280px JPEG copies (jpegCopy in lib/images/browser.ts),
// so all of them fit in one request; this is only a backstop.
const MAX_FILE_BYTES = 4 * 1024 * 1024;
// More than a 720p clip needs, and small enough to send to BytePlus inline.
const MAX_LONG_EDGE_PX = 1600;

type PreparedPhoto = { jpeg: Buffer; aspectRatio: number };

class PhotoReadError extends Error {}

// Auto-rotates by EXIF, upscales small photos to the Seedance minimum,
// downscales very large ones, and re-encodes as JPEG.
async function preparePhoto(file: File): Promise<PreparedPhoto> {
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const { data: rotated, info } = await sharp(input).rotate().toBuffer({ resolveWithObject: true });
    const { width, height } = info;
    if (!width || !height) throw new Error("no dimensions");

    let scale = Math.min(1, MAX_LONG_EDGE_PX / Math.max(width, height));
    scale = Math.max(scale, SEEDANCE_MIN_REFERENCE_DIMENSION_PX / Math.min(width, height));
    const jpeg = await sharp(rotated)
      .resize(Math.round(width * scale), Math.round(height * scale))
      .jpeg({ quality: 88 })
      .toBuffer();
    return { jpeg, aspectRatio: width / height };
  } catch {
    throw new PhotoReadError(file.name);
  }
}

// Starts a walkthrough: one clip per photo, in the order the host chose
// (lib/walkthrough/jobs.ts). Counts one of the month's videos once the
// photos have passed their checks; given back if the video can't be made.
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Walkthrough usage can't be counted yet (SUPABASE_SECRET_KEY is missing on the server)." },
      { status: 503 }
    );
  }

  if (isRateLimited(`walkthrough:generate:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 10 })) {
    return NextResponse.json({ error: "Too many requests. Please try again in a few minutes." }, { status: 429 });
  }

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "The photos didn't arrive. Check your connection and try again." }, { status: 400 });
  }
  const files = formData.getAll("photos").filter((entry): entry is File => entry instanceof File);
  // Background music, or none.
  const music = parseMusic(formData.get("music"));

  // The property the video is saved to: one of the host's.
  const propertyId = formData.get("propertyId");
  if (!isPropertyId(propertyId)) {
    return NextResponse.json({ error: "Choose which property this walkthrough is for." }, { status: 400 });
  }
  try {
    if (!(await ownsProperty(auth.user.id, propertyId))) {
      return NextResponse.json({ error: "That property wasn't found. Reload and try again." }, { status: 404 });
    }
  } catch (err) {
    console.error("Checking the walkthrough property failed:", err);
    return NextResponse.json({ error: "Couldn't start your video. Please try again." }, { status: 502 });
  }

  if (files.length < WALKTHROUGH_MIN_PHOTOS) {
    return NextResponse.json({ error: `At least ${WALKTHROUGH_MIN_PHOTOS} photos are needed for a walkthrough.` }, { status: 400 });
  }
  if (files.length > WALKTHROUGH_MAX_PHOTOS) {
    return NextResponse.json({ error: `Up to ${WALKTHROUGH_MAX_PHOTOS} photos are allowed per walkthrough.` }, { status: 400 });
  }
  const tooBig = files.findIndex((f) => f.size > MAX_FILE_BYTES);
  if (tooBig !== -1) {
    return NextResponse.json(
      { error: `Photo ${tooBig + 1} is too large to send. Reload the page and try again.`, rejectedIndexes: [tooBig], rejectedReason: "file" },
      { status: 400 }
    );
  }

  let photos: PreparedPhoto[];
  try {
    photos = await Promise.all(files.map(preparePhoto));
  } catch (err) {
    const name = err instanceof PhotoReadError ? err.message : "One photo";
    const index = files.findIndex((f) => f.name === name);
    return NextResponse.json(
      { error: `Couldn't read ${name}. Use a JPG, PNG, WebP or HEIC photo.`, rejectedIndexes: index === -1 ? [] : [index], rejectedReason: "file" },
      { status: 400 }
    );
  }

  const badAspect = photos
    .map((p, i) => (p.aspectRatio < SEEDANCE_MIN_ASPECT_RATIO || p.aspectRatio > SEEDANCE_MAX_ASPECT_RATIO ? i : -1))
    .filter((i) => i !== -1);
  if (badAspect.length > 0) {
    const one = badAspect.length === 1;
    return NextResponse.json(
      {
        error: `${badAspect.length} photo${one ? " has" : "s have"} a shape too extreme to use (a wide panorama or a very tall crop). Crop or replace ${one ? "it" : "them"} before generating.`,
        rejectedIndexes: badAspect,
        rejectedReason: "aspect_ratio",
      },
      { status: 400 }
    );
  }

  // The month's limit is checked (and a video taken) before the paid AI
  // photo check below, and given back if the photos are turned down or
  // can't be checked, so a rejected set doesn't use up a video.
  let ticket: UsageTicket;
  try {
    const taken = await takeUsage(auth.user.id, "walkthrough");
    if ("error" in taken) return taken.error;
    ticket = taken.ticket;
  } catch (err) {
    console.error("Counting walkthrough usage failed:", err);
    return NextResponse.json({ error: "Couldn't start your video. Please try again." }, { status: 502 });
  }

  let checks: PhotoCheck[];
  try {
    checks = await checkPhotos(photos.map((p) => `data:image/jpeg;base64,${p.jpeg.toString("base64")}`));
  } catch (err) {
    await refundUsage(ticket);
    // Every model busy: the dashboard retries on its own ("Busy, retrying…").
    const busy = busyResponse(err);
    if (busy) return busy;
    // Fail safe: an outage blocks the submission rather than letting
    // unvetted photos through.
    if (err instanceof VisionCheckError) {
      console.error("Walkthrough photo check failed:", err.message);
      const notConfigured = err.message.includes("not configured");
      return NextResponse.json(
        {
          error: notConfigured
            ? "Photo checking isn't set up yet (AI_GATEWAY_API_KEY is missing on the server)."
            : `${AI_UNAVAILABLE} ${NOT_COUNTED}`,
        },
        { status: notConfigured ? 500 : 502 }
      );
    }
    throw err;
  }

  const flagged = checks.filter((c) => c.hasPerson).map((c) => c.index);
  if (flagged.length > 0) {
    await refundUsage(ticket);
    const one = flagged.length === 1;
    return NextResponse.json(
      {
        error: `${flagged.length} photo${one ? " appears" : "s appear"} to contain a person. Remove or retake ${one ? "it" : "them"} before generating.`,
        rejectedIndexes: flagged,
        rejectedReason: "person",
      },
      { status: 400 }
    );
  }

  // The photos are kept with the video (and deleted with it): the clips
  // are made, checked and remade from them in the background.
  const jobId = newJobId();
  const folder = jobFolder(auth.user.id, propertyId, jobId);
  try {
    const clips: Clip[] = [];
    for (let i = 0; i < photos.length; i++) {
      const path = `${folder}/photo-${String(i + 1).padStart(2, "0")}.jpg`;
      await uploadMedia(path, new Uint8Array(photos[i].jpeg).buffer as ArrayBuffer, "image/jpeg");
      clips.push({ photo: path, taskId: null, attempts: 0, startedAt: null, state: "waiting" });
    }
    await createJob(ticket, jobId, propertyId, clips, music);
  } catch (err) {
    console.error("Saving the walkthrough photos failed:", err);
    await refundUsage(ticket);
    await deleteMediaFolder(folder).catch(() => {});
    return NextResponse.json({ error: "Couldn't save your photos. Please try again. It didn't use one of your videos." }, { status: 502 });
  }

  // Starts the clips now (so a problem shows straight away), then hands the
  // job to the background worker.
  await driveJob(jobId).catch((err) => console.error(`Starting walkthrough ${jobId} failed:`, err));
  await kickWorker(siteUrl(req), jobId);
  return NextResponse.json({ id: jobId, clips: photos.length });
}
