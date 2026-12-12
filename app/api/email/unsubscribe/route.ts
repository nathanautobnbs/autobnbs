import { NextRequest, NextResponse } from "next/server";
import { readUnsubscribeToken, turnOffEmail } from "@/lib/email/unsubscribe";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// One-click unsubscribe from an optional email (lib/email/unsubscribe.ts),
// from /email/unsubscribe's button. No login needed: the signed link is
// the proof.
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (isRateLimited(`unsubscribe:${ip}`, { windowMs: 60 * 60 * 1000, max: 30 })) {
    return NextResponse.json({ error: "Too many tries. Please try again later." }, { status: 429 });
  }
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const target = readUnsubscribeToken(body?.token);
  if (!target) {
    return NextResponse.json(
      { error: "This unsubscribe link doesn't work. You can turn emails off in Account settings > Email settings." },
      { status: 400 }
    );
  }
  try {
    await turnOffEmail(target.userId, target.category);
    return NextResponse.json({ ok: true, category: target.category });
  } catch (err) {
    console.error("Unsubscribe failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Sorry, that didn't work. Please try again, or turn emails off in Account settings." }, { status: 502 });
  }
}
