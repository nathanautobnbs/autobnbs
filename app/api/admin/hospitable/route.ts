import { NextRequest, NextResponse } from "next/server";
import { adminAccess } from "@/lib/admin";
import { isEntitled } from "@/lib/billing/status";
import { isSupabaseConfigured, supabaseRest } from "@/lib/cleaning/supabase";
import { isHospitableConfigured, isSendingEnabled, listProperties } from "@/lib/guest-replies/hospitable/api";
import * as store from "@/lib/guest-replies/hospitable/store";
import type { AdminHospitableData } from "@/lib/guest-replies/types";
import { syncAll } from "@/lib/guest-replies/hospitable/sync";
import { getSignedInUser } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The admin page's data: every Hospitable property, every host with their
// scheduler properties, and the links between them.
export async function GET() {
  const denied = await guard();
  if (denied) return denied;
  try {
    const [hospitable, profiles, properties, links] = await Promise.all([
      listProperties(),
      rows<{ id: string; name: string; email: string; subscription_status: string }[]>(
        "profiles?select=id,name,email,subscription_status&order=email.asc"
      ),
      rows<{ id: string; user_id: string; name: string }[]>("properties?select=id,user_id,name&order=name.asc"),
      store.listLinks(),
    ]);
    // Marked by the Stripe webhook, or (if that failed) any owner who isn't
    // subscribed.
    const toUnlink = links
      .map((l) => ({ link: l, host: profiles.find((h) => h.id === l.user_id) }))
      .filter(({ link, host }) => link.needs_unlink_at || !isEntitled(host?.subscription_status))
      .map(({ link, host }) => ({
        hospitablePropertyId: link.hospitable_property_id,
        hospitableName: link.hospitable_name || link.hospitable_property_id,
        hostEmail: host?.email ?? "",
        hostName: host?.name ?? "",
        propertyName: properties.find((p) => p.id === link.property_id)?.name ?? "",
        status: host?.subscription_status ?? "none",
        since: link.needs_unlink_at,
        reason: link.needs_unlink_reason ?? null,
      }))
      .sort((a, b) => (a.since ?? "").localeCompare(b.since ?? ""));
    const data: AdminHospitableData = {
      toUnlink,
      sendingEnabled: isSendingEnabled(),
      hospitableProperties: hospitable.map((p) => ({
        id: p.id,
        name: p.name || p.public_name || p.id,
        address: p.address?.display ?? "",
      })),
      hosts: profiles.map((h) => ({
        id: h.id,
        name: h.name,
        email: h.email,
        properties: properties.filter((p) => p.user_id === h.id).map((p) => ({ id: p.id, name: p.name })),
      })),
      links,
    };
    return NextResponse.json(data);
  } catch (err) {
    console.error("Admin Hospitable: loading failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't load." }, { status: 502 });
  }
}

// { action: "link", hospitablePropertyId, hospitableName, userId, propertyId }
// { action: "unlink", hospitablePropertyId }
// { action: "sync" }
export async function POST(req: NextRequest) {
  const denied = await guard();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

  try {
    if (body?.action === "sync") {
      return NextResponse.json(await syncAll());
    }
    const hospitablePropertyId = body?.hospitablePropertyId;
    if (typeof hospitablePropertyId !== "string" || !/^[\w-]{1,100}$/.test(hospitablePropertyId)) {
      return NextResponse.json({ error: "Missing Hospitable property." }, { status: 400 });
    }
    if (body?.action === "unlink") {
      await store.removeLink(hospitablePropertyId);
      return NextResponse.json({ ok: true });
    }
    if (body?.action === "link") {
      const { userId, propertyId } = body;
      if (typeof userId !== "string" || !UUID_RE.test(userId) || typeof propertyId !== "string" || !UUID_RE.test(propertyId)) {
        return NextResponse.json({ error: "Choose a host and one of their properties." }, { status: 400 });
      }
      const owned = await rows<unknown[]>(`properties?id=eq.${propertyId}&user_id=eq.${userId}&select=id`);
      if (owned.length === 0) return NextResponse.json({ error: "That property isn't that host's." }, { status: 400 });
      // Moving a property to another host drops the old host's synced copy.
      const existing = await store.linkFor(hospitablePropertyId);
      if (existing && (existing.user_id !== userId || existing.property_id !== propertyId)) {
        await store.removeLink(hospitablePropertyId);
      }
      await store.saveLink({
        hospitable_property_id: hospitablePropertyId,
        hospitable_name: String(body.hospitableName ?? "").slice(0, 300),
        user_id: userId,
        property_id: propertyId,
      });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("Admin Hospitable: action failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed." }, { status: 502 });
  }
}

// Admins only. Anyone else gets a 404, as if the route weren't there.
async function guard(): Promise<NextResponse | null> {
  const user = await getSignedInUser();
  if ((await adminAccess(user)) !== "ok") return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!isHospitableConfigured() || !isSupabaseConfigured()) {
    return NextResponse.json({ error: "HOSPITABLE_API_TOKEN or SUPABASE_SECRET_KEY is missing." }, { status: 503 });
  }
  return null;
}

async function rows<T>(path: string): Promise<T> {
  return (await (await supabaseRest(path, { method: "GET" })).json()) as T;
}
