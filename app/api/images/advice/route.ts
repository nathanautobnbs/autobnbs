import { NextRequest, NextResponse } from "next/server";
import { photoAdvice } from "@/lib/images/ai";
import { aiSetupError } from "@/lib/images/http";
import { busyResponse } from "@/lib/ai/busyResponse";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { requireSubscriber } from "@/lib/billing/entitlement";

export const runtime = "nodejs";
export const maxDuration = 90;

const MAX_PHOTOS = 30;
const MAX_THUMB_CHARS = 400_000; // ~300 KB of JPEG per thumbnail
const THUMB_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

// Best cover photo and recommended order, from small thumbnails the
// dashboard makes in the browser.
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`images:advice:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 15 })) {
    return NextResponse.json({ error: "Too many requests. Please wait a few minutes." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const thumbs: unknown[] = Array.isArray(body?.thumbs) ? body.thumbs : [];
  if (thumbs.length < 2) return NextResponse.json({ error: "Add at least two photos for advice." }, { status: 400 });
  if (thumbs.length > MAX_PHOTOS) return NextResponse.json({ error: `Up to ${MAX_PHOTOS} photos.` }, { status: 400 });
  if (!thumbs.every((t): t is string => typeof t === "string" && t.length <= MAX_THUMB_CHARS && THUMB_RE.test(t))) {
    return NextResponse.json({ error: "Some photos couldn't be read." }, { status: 400 });
  }

  try {
    return NextResponse.json(await photoAdvice(thumbs as string[]));
  } catch (err) {
    const setup = busyResponse(err) ?? aiSetupError(err);
    if (setup) return setup;
    console.error("Photo advice failed:", err);
    return NextResponse.json({ error: "Couldn't get photo advice right now. Try again." }, { status: 502 });
  }
}
