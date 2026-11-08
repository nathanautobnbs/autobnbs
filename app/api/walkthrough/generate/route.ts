import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import {
  startWalkthroughVideo,
  computeWalkthroughDuration,
  MissingApiKeyError,
  SEEDANCE_MIN_REFERENCE_DIMENSION_PX,
  SEEDANCE_MIN_ASPECT_RATIO,
  SEEDANCE_MAX_ASPECT_RATIO,
  WALKTHROUGH_MIN_PHOTOS,
  WALKTHROUGH_MAX_PHOTOS,
} from "@/lib/walkthrough/seedance";
import { checkPhotos, orderByRoomType, VisionCheckError, type PhotoCheck } from "@/lib/walkthrough/vision";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { busyResponse } from "@/lib/ai/busyResponse";
import { recordWalkthroughJob, refundUsage, takeUsage, type UsageTicket } from "@/lib/billing/serverUsage";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { isPropertyId, ownsProperty } from "@/lib/walkthrough/videoStore";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_FILE_BYTES = 15 * 1024 * 1024;
// Photos are sent to BytePlus and the vision model inline as base64, so cap
// the long edge to keep the request payload reasonable.
const MAX_LONG_EDGE_PX = 1600;

type PreparedPhoto = { dataUri: string; aspectRatio: number };

class PhotoReadError extends Error {}

// Auto-rotates by EXIF, upscales small photos to the Seedance minimum (see
// SEEDANCE_MIN_REFERENCE_DIMENSION_PX), downscales very large ones, and
// re-encodes as JPEG.
async function preparePhoto(file: File): Promise<PreparedPhoto> {
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const oriented = sharp(input).rotate();
    const { data: rotated, info } = await oriented.toBuffer({ resolveWithObject: true });
    const { width, height } = info;
    if (!width || !height) throw new Error("no dimensions");

    let scale = Math.min(1, MAX_LONG_EDGE_PX / Math.max(width, height));
    scale = Math.max(scale, SEEDANCE_MIN_REFERENCE_DIMENSION_PX / Math.min(width, height));

    const jpeg = await sharp(rotated)
      .resize(Math.round(width * scale), Math.round(height * scale))
      .jpeg({ quality: 85 })
      .toBuffer();

    return {
      dataUri: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
      aspectRatio: width / height,
    };
  } catch {
    throw new PhotoReadError(file.name);
  }
}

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
  const files = (formData?.getAll("photos") ?? []).filter((entry): entry is File => entry instanceof File);

  // The property the video is saved to: one of the host's.
  const propertyId = formData?.get("propertyId");
  if (!isPropertyId(propertyId)) {
    return NextResponse.json({ error: "Choose which property this walkthrough is for." }, { status: 400 });
  }
  try {
    if (!(await ownsProperty(auth.user.id, propertyId))) {
      return NextResponse.json({ error: "That property wasn't found. Reload and try again." }, { status: 404 });
    }
  } catch (err) {
    console.error("Checking the walkthrough property failed:", err);
    return NextResponse.json({ error: "Couldn't start generation. Please try again." }, { status: 502 });
  }

  if (files.length < WALKTHROUGH_MIN_PHOTOS) {
    return NextResponse.json(
      { error: `At least ${WALKTHROUGH_MIN_PHOTOS} photos are needed for a walkthrough.` },
      { status: 400 }
    );
  }
  if (files.length > WALKTHROUGH_MAX_PHOTOS) {
    return NextResponse.json(
      { error: `Up to ${WALKTHROUGH_MAX_PHOTOS} photos are allowed per walkthrough.` },
      { status: 400 }
    );
  }
  const tooBig = files.findIndex((f) => f.size > MAX_FILE_BYTES);
  if (tooBig !== -1) {
    return NextResponse.json(
      { error: `${files[tooBig].name} is larger than 15 MB.`, rejectedIndexes: [tooBig], rejectedReason: "file" },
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
      {
        error: `Couldn't read ${name}. Use a JPG, PNG or WebP photo.`,
        rejectedIndexes: index === -1 ? [] : [index],
        rejectedReason: "file",
      },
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
        error: `${badAspect.length} photo${one ? " has" : "s have"} an aspect ratio too extreme to use (roughly between 2:5 and 5:2 — not a wide panorama or a very tall crop). Crop or replace ${one ? "it" : "them"} before generating.`,
        rejectedIndexes: badAspect,
        rejectedReason: "aspect_ratio",
      },
      { status: 400 }
    );
  }

  let checks: PhotoCheck[];
  try {
    checks = await checkPhotos(photos.map((p) => p.dataUri));
  } catch (err) {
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
            : "Could not verify these photos right now. Please try again in a moment.",
        },
        { status: notConfigured ? 500 : 502 }
      );
    }
    throw err;
  }

  const flagged = checks.filter((c) => c.hasPerson).map((c) => c.index);
  if (flagged.length > 0) {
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

  const ordered = orderByRoomType(checks);
  const duration = computeWalkthroughDuration(ordered.length);

  // Counted only now the photos have passed, so a rejected set doesn't use
  // up one of the month's videos. Given back if the video can't start, and
  // by the status route if it fails while generating.
  let ticket: UsageTicket;
  try {
    const taken = await takeUsage(auth.user.id, "walkthrough");
    if ("error" in taken) return taken.error;
    ticket = taken.ticket;
  } catch (err) {
    console.error("Counting walkthrough usage failed:", err);
    return NextResponse.json({ error: "Couldn't start generation. Please try again." }, { status: 502 });
  }

  try {
    const task = await startWalkthroughVideo(
      ordered.map((c) => photos[c.index].dataUri),
      duration
    );
    // Without this row the status routes won't recognise the video as
    // this host's, so it's worth a retry.
    await recordWalkthroughJob(ticket, task.id, propertyId).catch(() => recordWalkthroughJob(ticket, task.id, propertyId)).catch((err) =>
      console.error(`Recording walkthrough job ${task.id} failed:`, err)
    );
    return NextResponse.json({
      id: task.id,
      durationSeconds: duration,
      order: ordered.map((c) => ({ index: c.index, roomType: c.roomType })),
    });
  } catch (err) {
    await refundUsage(ticket);
    if (err instanceof MissingApiKeyError) {
      return NextResponse.json(
        { error: "Video generation isn't set up yet (BYTEPLUS_API_KEY is missing on the server)." },
        { status: 500 }
      );
    }
    console.error("Seedance submit failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start generation." },
      { status: 502 }
    );
  }
}
