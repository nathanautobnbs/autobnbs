"use client";

// The Image Refinery's file handling in the browser: which files are
// accepted, HEIC conversion (iPhone photos), and the smaller copy sent to
// the enhance routes.

export const MAX_FILE_MB = 25;
export const ACCEPTED_LABEL = "JPG, PNG, WebP or HEIC";
export const ACCEPT_ATTR = ".jpg,.jpeg,.png,.webp,.heic,.heif,image/jpeg,image/png,image/webp,image/heic,image/heif";

export type StoredType = "image/jpeg" | "image/png" | "image/webp";

export const isHeic = (file: File) => /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);

function storedTypeOf(file: File): StoredType | null {
  if (file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name)) return "image/jpeg";
  if (file.type === "image/png" || /\.png$/i.test(file.name)) return "image/png";
  if (file.type === "image/webp" || /\.webp$/i.test(file.name)) return "image/webp";
  return null;
}

// Why a file can't be used, before anything is uploaded; null if it's fine.
export function rejectReason(file: File): string | null {
  if (!isHeic(file) && !storedTypeOf(file)) return `${file.name} isn't a ${ACCEPTED_LABEL} photo`;
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    return `${file.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB (the most is ${MAX_FILE_MB} MB)`;
  }
  if (file.size === 0) return `${file.name} is empty`;
  return null;
}

// A ready-to-store photo: HEIC becomes a full-size JPEG (the stored
// original), everything else is kept exactly as it is.
export async function prepareFile(file: File): Promise<{ blob: Blob; type: StoredType }> {
  if (!isHeic(file)) return { blob: file, type: storedTypeOf(file)! };
  const { heicTo } = await import("heic-to/next");
  try {
    const jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: 0.95 });
    return { blob: jpeg, type: "image/jpeg" };
  } catch {
    throw new Error(`${file.name} couldn't be converted from HEIC. Export it as a JPG and try again.`);
  }
}

// Requests to our server can carry at most ~4.5 MB (Vercel's limit), and
// neither enhance needs more than 2400px (their output size). Larger photos
// are sent as a 2400px JPEG copy; the stored original is untouched.
const SEND_LIMIT_BYTES = 3.5 * 1024 * 1024;
const SEND_LONG_EDGE = 2400;

// A JPEG copy at most `longEdge` px on its long side (the Walkthrough
// Builder sends all its photos in one request).
export async function jpegCopy(blob: Blob, longEdge: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, longEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!out) throw new Error("This photo couldn't be read.");
    return out;
  } finally {
    bitmap.close();
  }
}

export async function copyForEnhancing(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const long = Math.max(bitmap.width, bitmap.height);
    if (blob.size <= SEND_LIMIT_BYTES && long <= SEND_LONG_EDGE) return blob;
    const scale = Math.min(1, SEND_LONG_EDGE / long);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.85, 0.75]) {
      const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (out && out.size <= SEND_LIMIT_BYTES) return out;
    }
    throw new Error("This photo is too detailed to send for enhancing. Try a smaller copy.");
  } finally {
    bitmap.close();
  }
}
