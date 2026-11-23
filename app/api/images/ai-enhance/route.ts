import { NextRequest, NextResponse } from "next/server";
import { nzDay, ownedPropertyName, recordActivity, toolLink } from "@/lib/activity/record";
import { AiEditRejectedError, aiEnhance } from "@/lib/images/ai";
import { AiNetworkError, AiTimeoutError, ContentFilterError } from "@/lib/ai/byteplus";
import { requirePhotoAccuracy } from "@/lib/images/accuracy";
import { PhotoInputError, readPhoto } from "@/lib/images/enhance";
import { aiSetupError, jpegResponse } from "@/lib/images/http";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { refundUsage, takeUsage, type UsageTicket } from "@/lib/billing/serverUsage";
import { recordReportEvent } from "@/lib/reports/events";

export const runtime = "nodejs";
// Tidy up uses Seedream pro, which takes about 2 minutes.
export const maxDuration = 300;

// Optional AI enhance for one photo: lighting, colour, sharpness and white
// balance only and, when the form has tidy=1, removal of loose clutter and
// people. Either way it counts as one AI enhance, given back if it fails.
// See lib/images/ai.ts for the honesty rules.
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`images:ai:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 40 })) {
    return NextResponse.json({ error: "Too many AI requests. Please wait a few minutes." }, { status: 429 });
  }
  const notAccepted = await requirePhotoAccuracy(auth.user.id).catch(() => null);
  if (notAccepted) return notAccepted;
  const form = await req.formData().catch(() => null);
  // One AI enhance from the month's allowance, taken once the photo has
  // been read and given back if the enhance fails.
  let ticket: UsageTicket | null = null;
  try {
    const input = await readPhoto(form?.get("photo"));
    const taken = await takeUsage(auth.user.id, "ai_enhance");
    if ("error" in taken) return taken.error;
    ticket = taken.ticket;
    const { jpeg, width, height } = await aiEnhance(input, { tidy: form?.get("tidy") === "1" });
    // One activity row per property per day, however many photos; each
    // photo is counted for the Reports page.
    const propertyId = form?.get("propertyId");
    await recordReportEvent(auth.user.id, propertyId, "photo_enhanced");
    const name = await ownedPropertyName(auth.user.id, propertyId);
    if (name && typeof propertyId === "string") {
      await recordActivity({
        userId: auth.user.id,
        propertyId,
        type: "images.enhanced",
        title: `Photos at ${name} enhanced with AI`,
        link: toolLink("images", propertyId),
        key: `images.enhanced:${propertyId}:${nzDay()}`,
      });
    }
    return jpegResponse(jpeg, width, height);
  } catch (err) {
    if (ticket) await refundUsage(ticket);
    const setup = aiSetupError(err);
    if (setup) return setup;
    if (err instanceof PhotoInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    // Every failure below gave the enhance back (above), and says so.
    const free = "It didn't use one of your AI enhances.";
    if (err instanceof AiEditRejectedError) return NextResponse.json({ error: `${err.message} ${free}`, code: "rejected" }, { status: 422 });
    if (err instanceof ContentFilterError) {
      return NextResponse.json(
        {
          error: `The AI's safety filter wouldn't edit this photo. This can happen with bedrooms, bathrooms or photos with people in them. Try again, or use Auto enhance. ${free}`,
          code: "content_filter",
        },
        { status: 422 }
      );
    }
    if (err instanceof AiTimeoutError) {
      return NextResponse.json({ error: `The AI took too long with this photo. Please try again. ${free}`, code: "timeout" }, { status: 504 });
    }
    if (err instanceof AiNetworkError) {
      return NextResponse.json({ error: `We couldn't reach the AI service. Please try again in a moment. ${free}`, code: "network" }, { status: 502 });
    }
    console.error("AI enhance failed:", err);
    return NextResponse.json({ error: `The AI service had a problem with this photo. Please try again, or use Auto enhance. ${free}`, code: "ai_error" }, { status: 502 });
  }
}
