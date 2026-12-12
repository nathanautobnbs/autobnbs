import { NextRequest, NextResponse } from "next/server";
import { ICalFetchError, fetchBookings } from "@/lib/cleaning/server/icalFetch";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";
import { requireUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

// Checks a calendar link for a signed-in host (the middleware also blocks
// signed-out requests).
export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`cleaning:ical:${clientKey(req)}`, { windowMs: 10 * 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many syncs. Please try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  try {
    return NextResponse.json({ bookings: await fetchBookings(typeof body?.url === "string" ? body.url : "") });
  } catch (err) {
    if (err instanceof ICalFetchError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
