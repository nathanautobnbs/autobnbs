import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET ?propertyId=…: the property's average nightly rate (or null).
// POST { propertyId, rate: number | null }: sets or clears it. Used only to
// estimate income on the Reports page.
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const propertyId = req.nextUrl.searchParams.get("propertyId") ?? "";
  if (!UUID.test(propertyId)) return NextResponse.json({ error: "Unknown property." }, { status: 400 });
  try {
    const rows = (await (
      await supabaseRest(`properties?id=eq.${propertyId}&user_id=eq.${auth.user.id}&select=average_nightly_rate`, { method: "GET" })
    ).json()) as { average_nightly_rate: number | string | null }[];
    if (rows.length === 0) return NextResponse.json({ error: "Unknown property." }, { status: 404 });
    const rate = rows[0].average_nightly_rate;
    return NextResponse.json({ rate: rate == null ? null : Number(rate) });
  } catch {
    // Before supabase/reports.sql is run.
    return NextResponse.json({ error: "Nightly rates aren't available yet.", code: "not_set_up" }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`reports:rate:${auth.user.id}`, { windowMs: 10 * 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many changes. Please wait a few minutes." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const propertyId = typeof body?.propertyId === "string" ? body.propertyId : "";
  const rate = body?.rate === null ? null : Number(body?.rate);
  if (!UUID.test(propertyId)) return NextResponse.json({ error: "Unknown property." }, { status: 400 });
  if (rate !== null && !(Number.isFinite(rate) && rate > 0 && rate <= 100000)) {
    return NextResponse.json({ error: "Enter a nightly rate between $1 and $100,000, or leave it blank." }, { status: 400 });
  }
  try {
    const rows = (await (
      await supabaseRest(`properties?id=eq.${propertyId}&user_id=eq.${auth.user.id}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ average_nightly_rate: rate === null ? null : Math.round(rate * 100) / 100 }),
      })
    ).json()) as unknown[];
    if (rows.length === 0) return NextResponse.json({ error: "Unknown property." }, { status: 404 });
    return NextResponse.json({ rate });
  } catch (err) {
    console.error("Saving nightly rate failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't save the nightly rate. Please try again." }, { status: 502 });
  }
}
