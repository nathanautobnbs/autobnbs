import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { isHospitableConfigured } from "@/lib/guest-replies/hospitable/api";
import { syncReservation } from "@/lib/guest-replies/hospitable/sync";

export const runtime = "nodejs";
// The AI's reply can take a while.
export const maxDuration = 60;

// Hospitable webhooks (Apps > Webhooks in Hospitable), sent to
//   https://<site>/api/hospitable/webhook?secret=<HOSPITABLE_WEBHOOK_SECRET>
// Hospitable doesn't sign its webhooks, so the secret in the URL is what
// proves a request came from the webhook set up there. Even so, nothing in
// the payload is trusted: it only says which reservation to re-read from
// the API.
//
// message.created: a guest (or host) message; reservation.created and
// reservation.changed keep the stay dates current. Anything else gets a
// 200 and is ignored. A failure answers 500, so Hospitable retries (up to
// 5 times); the AI still answers each guest message only once.
export async function POST(req: NextRequest) {
  if (!secretMatches(req.nextUrl.searchParams.get("secret"))) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (!isHospitableConfigured() || !isSupabaseConfigured()) {
    return NextResponse.json({ error: "Not configured." }, { status: 503 });
  }

  const payload = (await req.json().catch(() => null)) as {
    action?: string;
    data?: { id?: unknown; reservation_id?: unknown };
  } | null;
  const action = payload?.action ?? "";
  const reservationId =
    action === "message.created"
      ? payload?.data?.reservation_id
      : action === "reservation.created" || action === "reservation.changed" || action === "reservation.updated"
        ? payload?.data?.id
        : null;
  if (typeof reservationId !== "string" || !/^[\w-]{1,100}$/.test(reservationId)) {
    return NextResponse.json({ ok: true, ignored: action || "unknown" });
  }

  try {
    const result = await syncReservation(reservationId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error(`Hospitable webhook: ${action} for ${reservationId} failed:`, err);
    return NextResponse.json({ error: "Processing failed." }, { status: 500 });
  }
}

function secretMatches(given: string | null): boolean {
  const expected = process.env.HOSPITABLE_WEBHOOK_SECRET;
  if (!expected || expected.length < 24 || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
