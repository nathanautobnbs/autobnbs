import { NextRequest, NextResponse } from "next/server";
import { AiEditRejectedError, aiEnhance } from "@/lib/images/ai";
import { PhotoInputError, readPhoto } from "@/lib/images/enhance";
import { aiSetupError, jpegResponse } from "@/lib/images/http";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { refundUsage, takeUsage, type UsageTicket } from "@/lib/billing/serverUsage";

export const runtime = "nodejs";
// Tidy up uses Seedream pro, which takes about 2 minutes.
export const maxDuration = 300;

// Optional AI enhance for one photo: a professional real estate edit
// (lighting, colour, clarity, straight verticals, window pull) and, when the
// form has tidy=1, removal of temporary clutter and people. Either way it
// counts as one AI enhance. See lib/images/ai.ts for the rules.
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`images:ai:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 40 })) {
    return NextResponse.json({ error: "Too many AI requests. Please wait a few minutes." }, { status: 429 });
  }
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
    return jpegResponse(jpeg, width, height);
  } catch (err) {
    if (ticket) await refundUsage(ticket);
    const setup = aiSetupError(err);
    if (setup) return setup;
    if (err instanceof PhotoInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof AiEditRejectedError) return NextResponse.json({ error: err.message, code: "rejected" }, { status: 422 });
    console.error("AI enhance failed:", err);
    return NextResponse.json({ error: "AI enhance didn't work for this photo. Try again, or use Auto enhance." }, { status: 502 });
  }
}
