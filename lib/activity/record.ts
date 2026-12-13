// Server-only: adds a row to the host's activity feed (supabase/activity.sql).
// Called where an email or alert already goes once, with the same key, so
// an event shows once however many times the code runs. Never throws: the
// feed is a convenience, and must not break what it reports on.

import { supabaseRest } from "@/lib/cleaning/supabase";

export type ActivityType =
  | "cleaning.new"
  | "cleaning.moved"
  | "cleaning.restored"
  | "cleaning.cancelled"
  | "cleaning.sent"
  | "cleaning.confirmed"
  | "cleaning.declined"
  | "cleaning.suggested"
  | "cleaning.no_response"
  | "cleaning.alert"
  | "cleaning.undeliverable"
  | "cleaning.sync_failed"
  | "cleaning.sync_fixed"
  | "walkthrough.ready"
  | "walkthrough.failed"
  | "listing.optimised"
  | "images.enhanced"
  | "guest.needs_host"
  | "billing.payment_failed"
  | "billing.payment_fixed";

export async function recordActivity(a: {
  userId: string;
  propertyId?: string | null;
  type: ActivityType;
  title: string;
  link: string;
  key: string;
}): Promise<void> {
  try {
    await supabaseRest("activity?on_conflict=user_id,key", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({
        user_id: a.userId,
        property_id: a.propertyId ?? null,
        type: a.type,
        title: a.title.replace(/\s+/g, " ").trim().slice(0, 300),
        link: a.link.startsWith("/") ? a.link.slice(0, 500) : "/dashboard",
        key: a.key.slice(0, 300),
      }),
    });
  } catch (err) {
    console.error(`Activity ${a.type} for ${a.userId} not recorded:`, err);
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The name of one of the host's properties, or null (not theirs, or not an id).
export async function ownedPropertyName(userId: string, propertyId: unknown): Promise<string | null> {
  if (typeof propertyId !== "string" || !UUID_RE.test(propertyId)) return null;
  try {
    const res = await supabaseRest(`properties?id=eq.${propertyId}&user_id=eq.${userId}&select=name`, { method: "GET" });
    const [row] = (await res.json()) as { name: string }[];
    return row ? row.name || "your property" : null;
  } catch {
    return null;
  }
}

// Today in New Zealand, "2026-11-16".
export const nzDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());

// The dashboard page for a tool, on one property.
export const toolLink = (section: string, propertyId?: string | null) =>
  `/dashboard?section=${section}${propertyId ? `&property=${encodeURIComponent(propertyId)}` : ""}`;
