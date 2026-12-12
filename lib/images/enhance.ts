// Server-only: the Image Refinery's free "Auto enhance" (no AI) and the
// shared photo helpers used by the AI routes.

import sharp from "sharp";

export const MAX_LONG_EDGE = 2400; // Airbnb-friendly; Airbnb recommends at least 1024px wide
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp"]);

export class PhotoInputError extends Error {}

export async function readPhoto(file: unknown): Promise<Buffer> {
  if (!(file instanceof File)) throw new PhotoInputError("No photo was uploaded.");
  if (file.size > MAX_UPLOAD_BYTES) throw new PhotoInputError(`${file.name} is larger than 25 MB.`);
  const bytes = Buffer.from(await file.arrayBuffer());
  let format: string | undefined;
  try {
    format = (await sharp(bytes).metadata()).format;
  } catch {
    format = undefined;
  }
  if (!format || !ACCEPTED_FORMATS.has(format)) {
    throw new PhotoInputError(`${file.name} isn't a JPG, PNG or WebP photo.`);
  }
  return bytes;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

// Every adjustment is measured from the photo itself and deliberately
// capped, so it corrects rather than restyles: the result should still
// look like the same room in the same light.
//
// 1. Orientation from EXIF, resized to fit 2400px (never enlarged, which
//    would only soften small photos), converted to sRGB.
// 2. Contrast: stretch levels so the darkest/brightest 1% become black/white.
// 3. White balance: "grey world" — nudge each channel toward the average,
//    at 60% strength and within ±12%, so warm interiors stay warm.
// 4. Exposure: lift or lower overall brightness toward a mid-tone target,
//    within -8% / +18% (most listing photos are underexposed).
// 5. A gentle +8% saturation and light sharpening.
// 6. High-quality JPEG with metadata stripped (removes GPS location).
export async function autoEnhance(input: Buffer): Promise<{ jpeg: Buffer; width: number; height: number }> {
  const leveled = await sharp(input)
    .rotate()
    .resize({ width: MAX_LONG_EDGE, height: MAX_LONG_EDGE, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .normalise({ lower: 1, upper: 99 })
    .toBuffer();

  const { channels } = await sharp(leveled).stats();
  const [r, g, b] = channels.slice(0, 3).map((c) => Math.max(c.mean, 1));
  const grey = (r + g + b) / 3;
  const gains = [r, g, b].map((mean) => clamp(1 + 0.6 * (grey / mean - 1), 0.88, 1.12));

  const luminance = 0.2126 * r * gains[0] + 0.7152 * g * gains[1] + 0.0722 * b * gains[2];
  const brightness = clamp(122 / luminance, 0.92, 1.18);

  const { data, info } = await sharp(leveled)
    .linear(gains, [0, 0, 0])
    .modulate({ brightness, saturation: 1.08 })
    .sharpen({ sigma: 0.8 })
    .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toBuffer({ resolveWithObject: true });

  return { jpeg: data, width: info.width, height: info.height };
}

// A downsized JPEG data URL for sending a photo to a model.
export async function toDataUrl(input: Buffer, longEdge: number, quality = 85): Promise<{ url: string; width: number; height: number }> {
  const { data, info } = await sharp(input)
    .rotate()
    .resize({ width: longEdge, height: longEdge, fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .jpeg({ quality })
    .toBuffer({ resolveWithObject: true });
  return { url: `data:image/jpeg;base64,${data.toString("base64")}`, width: info.width, height: info.height };
}
