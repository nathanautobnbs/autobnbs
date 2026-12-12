import { NextResponse } from "next/server";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { acceptPhotoAccuracy, photoAccuracyAcceptedAt } from "@/lib/images/accuracy";

export const runtime = "nodejs";

// The Image Refinery's photo accuracy notice. GET: whether (and when) the
// signed-in host ticked it. POST: records it now (the first time counts).
export async function GET() {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  try {
    return NextResponse.json({ acceptedAt: await photoAccuracyAcceptedAt(auth.user.id) });
  } catch (err) {
    console.error("Reading the photo accuracy acceptance failed:", err);
    return NextResponse.json({ error: "Couldn't check that. Please reload." }, { status: 502 });
  }
}

export async function POST() {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  try {
    return NextResponse.json({ acceptedAt: await acceptPhotoAccuracy(auth.user.id) });
  } catch (err) {
    console.error("Recording the photo accuracy acceptance failed:", err);
    return NextResponse.json({ error: "Couldn't save that. Please try again." }, { status: 502 });
  }
}
