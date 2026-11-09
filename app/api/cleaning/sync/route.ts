import { NextRequest, NextResponse } from "next/server";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { siteUrl } from "@/lib/cleaning/http";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { runHost } from "@/lib/cleaning/server/engine";
import { isUuid } from "@/lib/cleaning/server/store";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 60;

// "Sync now": the same sync and processing the hourly run does, for the
// signed-in host (one property, or all of them).
export async function POST(req: NextRequest) {
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Syncing isn't set up yet." }, { status: 503 });
  if (isRateLimited(`cleaning:sync:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many syncs. Please try again in a few minutes." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const propertyId = body?.propertyId;
  if (propertyId !== undefined && !isUuid(propertyId)) return NextResponse.json({ error: "Unknown property." }, { status: 400 });

  try {
    const run = await runHost(auth.user.id, { siteUrl: siteUrl(req), propertyIds: propertyId ? [propertyId] : undefined });
    return NextResponse.json({ syncs: run.syncs });
  } catch (err) {
    console.error(`Sync for ${auth.user.id} failed:`, err);
    return NextResponse.json({ error: "Sync failed. Please try again shortly." }, { status: 502 });
  }
}
