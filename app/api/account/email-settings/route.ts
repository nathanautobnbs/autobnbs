import { NextRequest, NextResponse } from "next/server";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { isOptionalEmail } from "@/lib/email/categories";
import { emailSettings } from "@/lib/email/send";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// Account settings > Email settings. GET: the optional emails turned off.
// POST { id, enabled }: turns one on or off. Essential emails can't be.
export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  return NextResponse.json({ settings: await emailSettings(auth.user.id) });
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  if (isRateLimited(`account:email-settings:${auth.user.id}`, { windowMs: 60 * 1000, max: 30 })) {
    return NextResponse.json({ error: "Too many changes. Please wait a minute." }, { status: 429 });
  }
  const body = (await req.json().catch(() => null)) as { id?: unknown; enabled?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!isOptionalEmail(id) || typeof body?.enabled !== "boolean") {
    return NextResponse.json({ error: "That email can't be turned off." }, { status: 400 });
  }
  try {
    const current = await emailSettings(auth.user.id);
    const next: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(current)) if (isOptionalEmail(key) && value === false) next[key] = false;
    if (body.enabled) delete next[id];
    else next[id] = false;
    await supabaseRest(`profiles?id=eq.${auth.user.id}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ email_settings: next }),
    });
    return NextResponse.json({ settings: next });
  } catch (err) {
    console.error("Saving email settings failed:", err);
    return NextResponse.json({ error: "Couldn't save that. Please try again." }, { status: 502 });
  }
}
