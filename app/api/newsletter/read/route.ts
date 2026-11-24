import { NextResponse } from "next/server";
import { markNewsletterRead } from "@/lib/newsletter/store";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// The host opened the newest issue: the sidebar dot goes until the next one.
export async function POST() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`newsletter:read:${auth.user.id}`, { windowMs: 60 * 1000, max: 20 })) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  try {
    await markNewsletterRead(auth.user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Newsletter: marking read failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't save that." }, { status: 502 });
  }
}
