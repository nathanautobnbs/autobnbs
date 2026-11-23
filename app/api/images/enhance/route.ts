import { NextRequest, NextResponse } from "next/server";
import { autoEnhance, PhotoInputError, readPhoto } from "@/lib/images/enhance";
import { clientKey, jpegResponse } from "@/lib/images/http";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { requirePhotoAccuracy } from "@/lib/images/accuracy";
import { recordReportEvent } from "@/lib/reports/events";

export const runtime = "nodejs";
export const maxDuration = 60;

// Free "Auto enhance" (no AI) for one photo. The dashboard calls this once
// per photo, a few at a time, so no single request gets too large.
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  const notAccepted = await requirePhotoAccuracy(auth.user.id).catch(() => null);
  if (notAccepted) return notAccepted;
  if (isRateLimited(`images:enhance:${clientKey(req)}`, { windowMs: 10 * 60 * 1000, max: 200 })) {
    return NextResponse.json({ error: "Too many photos at once. Please wait a few minutes." }, { status: 429 });
  }
  const form = await req.formData().catch(() => null);
  try {
    const input = await readPhoto(form?.get("photo"));
    const { jpeg, width, height } = await autoEnhance(input);
    // Counted for the Reports page (the form names the property).
    await recordReportEvent(auth.user.id, form?.get("propertyId"), "photo_enhanced");
    return jpegResponse(jpeg, width, height);
  } catch (err) {
    if (err instanceof PhotoInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("Auto enhance failed:", err);
    return NextResponse.json({ error: "This photo couldn't be enhanced." }, { status: 500 });
  }
}
