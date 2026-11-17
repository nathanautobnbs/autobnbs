import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured, supabaseRest } from "@/lib/cleaning/supabase";
import { disconnectProperty } from "@/lib/guest-replies/hospitable/store";
import { notifyAdminsOfDisconnect } from "@/lib/guest-replies/hospitable/unlink";
import { requireUser } from "@/lib/supabase/server";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

// A property's Guest replies section > Disconnect. AI replies stop straight
// away (the guest sync skips the link), the property goes on the admins'
// "To unlink" list, and they're emailed to leave the co-host role on Airbnb.
// Reconnecting is the co-host steps again; linking it clears the mark.
export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Accounts aren't set up yet." }, { status: 503 });
  }
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const user = auth.user;
  if (isRateLimited(`guest-replies:disconnect:${user.id}`, { windowMs: 60 * 1000, max: 10 })) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }
  const body = (await req.json().catch(() => null)) as { propertyId?: unknown } | null;
  const propertyId = typeof body?.propertyId === "string" && /^[0-9a-f-]{36}$/i.test(body.propertyId) ? body.propertyId : null;
  if (!propertyId) return NextResponse.json({ error: "Which property?" }, { status: 400 });

  try {
    // Only the host's own link (filtered by their id as well as the property).
    const link = await disconnectProperty(user.id, propertyId);
    if (!link) return NextResponse.json({ error: "Guest replies aren't connected for this property." }, { status: 404 });
    const [profile] = (await (
      await supabaseRest(`profiles?id=eq.${user.id}&select=name,email`, { method: "GET" })
    ).json()) as { name: string | null; email: string | null }[];
    // Best effort: it's on the To unlink list either way.
    await notifyAdminsOfDisconnect({ id: user.id, name: profile?.name ?? "", email: profile?.email ?? user.email ?? "" }, link).catch((err) =>
      console.error("Disconnect: emailing admins failed:", err)
    );
    return NextResponse.json({ disconnected: true, at: link.needs_unlink_at });
  } catch (err) {
    console.error("Disconnecting guest replies failed:", err);
    return NextResponse.json({ error: "Couldn't disconnect. Please try again." }, { status: 502 });
  }
}
