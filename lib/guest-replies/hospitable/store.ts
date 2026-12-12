// Server-only: the guest_* and hospitable_links tables (supabase/
// guest_replies.sql), written with the secret key. Every write that acts
// for a host filters by their user id as well as the row id.

import { isEntitled } from "@/lib/billing/status";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { defaultSettings, emptyHouseInfo, type AISettings, type FlagReason, type HouseInfo } from "../types";

export type LinkRow = {
  hospitable_property_id: string;
  hospitable_name: string;
  user_id: string;
  property_id: string;
  linked_at: string;
  // Set when the owner's subscription ended, or the host pressed
  // Disconnect; see guest_replies.sql and sync_health.sql.
  needs_unlink_at: string | null;
  needs_unlink_reason?: "ended" | "host" | null;
};

export type ConversationRow = {
  id: string;
  user_id: string;
  property_id: string;
  hospitable_property_id: string;
  guest_name: string;
  check_in: string | null;
  check_out: string | null;
  last_message_at: string | null;
  last_read_at: string | null;
  handled_through: string | null;
  flag_reason: FlagReason | null;
  flag_summary: string | null;
  draft_text: string | null;
  draft_created_at: string | null;
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  user_id: string;
  sender: "guest" | "host" | "ai";
  body: string;
  sent_at: string;
  sent_reference_id: string | null;
  test_mode: boolean;
};

const json = async <T>(res: Response) => (await res.json()) as T;
const enc = encodeURIComponent;
// Quoted values for in.(…) filters.
export const inList = (values: string[]) => `in.(${values.map((v) => `"${v.replace(/["\\]/g, "")}"`).join(",")})`;

// --- Links -------------------------------------------------------------------

export async function listLinks(): Promise<LinkRow[]> {
  return json(await supabaseRest("hospitable_links?select=*&order=linked_at.asc", { method: "GET" }));
}

export async function linkFor(hospitablePropertyId: string): Promise<LinkRow | null> {
  const rows = await json<LinkRow[]>(
    await supabaseRest(`hospitable_links?hospitable_property_id=eq.${enc(hospitablePropertyId)}&select=*`, { method: "GET" })
  );
  return rows[0] ?? null;
}

// Whether the property's owner is paying (active, trialing or past due
// while Stripe retries), the same test as the dashboard. The AI doesn't
// answer guests for anyone else.
export async function ownerIsSubscribed(userId: string): Promise<boolean> {
  const rows = await json<{ subscription_status: string }[]>(
    await supabaseRest(`profiles?id=eq.${enc(userId)}&select=subscription_status`, { method: "GET" })
  );
  return isEntitled(rows[0]?.subscription_status);
}

// All of the host's links.
export async function linksFor(userId: string): Promise<LinkRow[]> {
  return json(await supabaseRest(`hospitable_links?user_id=eq.${enc(userId)}&select=*`, { method: "GET" }));
}

// The host's links not yet marked for unlinking.
export async function unmarkedLinksFor(userId: string): Promise<LinkRow[]> {
  return json(
    await supabaseRest(`hospitable_links?user_id=eq.${enc(userId)}&needs_unlink_at=is.null&select=*`, { method: "GET" })
  );
}

// Marks (or, when they resubscribe, clears) every one of the host's links
// as needing unlinking because the subscription ended. A property the host
// disconnected themselves stays disconnected either way.
export async function setNeedsUnlink(userId: string, needsUnlink: boolean): Promise<void> {
  await supabaseRest(
    needsUnlink
      ? `hospitable_links?user_id=eq.${enc(userId)}&needs_unlink_at=is.null`
      : `hospitable_links?user_id=eq.${enc(userId)}&needs_unlink_at=not.is.null&or=(needs_unlink_reason.is.null,needs_unlink_reason.eq.ended)`,
    {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(
        needsUnlink ? { needs_unlink_at: new Date().toISOString(), needs_unlink_reason: "ended" } : { needs_unlink_at: null, needs_unlink_reason: null }
      ),
    }
  );
}

// The host pressed Disconnect on one property: guest replies stop straight
// away (sync.ts skips marked links) and it waits under "To unlink" until we
// leave the co-host role. Returns the link, or null if it wasn't linked.
export async function disconnectProperty(userId: string, propertyId: string): Promise<LinkRow | null> {
  const rows = await json<LinkRow[]>(
    await supabaseRest(
      `hospitable_links?user_id=eq.${enc(userId)}&property_id=eq.${enc(propertyId)}&select=*`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ needs_unlink_at: new Date().toISOString(), needs_unlink_reason: "host" }),
      }
    )
  );
  return rows[0] ?? null;
}

export async function saveLink(link: Omit<LinkRow, "linked_at" | "needs_unlink_at">): Promise<void> {
  // A scheduler property links to one Hospitable property: clear any other.
  await supabaseRest(
    `hospitable_links?user_id=eq.${link.user_id}&property_id=eq.${link.property_id}&hospitable_property_id=neq.${enc(link.hospitable_property_id)}`,
    { method: "DELETE" }
  );
  await supabaseRest("hospitable_links?on_conflict=hospitable_property_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ ...link, linked_at: new Date().toISOString(), needs_unlink_at: null, needs_unlink_reason: null }),
  });
}

// Unlinking also removes the conversations synced for that property: they
// belong to whoever it's linked to.
export async function removeLink(hospitablePropertyId: string): Promise<void> {
  await supabaseRest(`guest_conversations?hospitable_property_id=eq.${enc(hospitablePropertyId)}`, { method: "DELETE" });
  await supabaseRest(`hospitable_links?hospitable_property_id=eq.${enc(hospitablePropertyId)}`, { method: "DELETE" });
}

// --- Conversations -------------------------------------------------------------

export async function getConversation(id: string, userId?: string): Promise<ConversationRow | null> {
  const owner = userId ? `&user_id=eq.${userId}` : "";
  const rows = await json<ConversationRow[]>(
    await supabaseRest(`guest_conversations?id=eq.${enc(id)}${owner}&select=*`, { method: "GET" })
  );
  return rows[0] ?? null;
}

// Creates the conversation or refreshes its reservation details, keeping
// the host's and the AI's state (read, flag, draft) as it is.
export async function upsertConversation(row: Pick<
  ConversationRow,
  "id" | "user_id" | "property_id" | "hospitable_property_id" | "guest_name" | "check_in" | "check_out" | "last_message_at"
>): Promise<void> {
  await supabaseRest("guest_conversations?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ ...row, updated_at: new Date().toISOString() }),
  });
}

export async function updateConversation(id: string, userId: string, values: Partial<ConversationRow>): Promise<void> {
  await supabaseRest(`guest_conversations?id=eq.${enc(id)}&user_id=eq.${userId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ ...values, updated_at: new Date().toISOString() }),
  });
}

// Takes the job of answering guest messages up to `through`. Only one
// caller wins (the webhook and a sync can arrive together); returns
// whether it was this one.
export async function claimConversation(id: string, through: string): Promise<boolean> {
  const res = await supabaseRest(
    `guest_conversations?id=eq.${enc(id)}&or=(handled_through.is.null,handled_through.lt.${enc(through)})&select=id`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ handled_through: through, updated_at: new Date().toISOString() }),
    }
  );
  return (await json<unknown[]>(res)).length > 0;
}

// --- Messages ----------------------------------------------------------------

export async function sentReferenceIds(conversationId: string): Promise<Set<string>> {
  const rows = await json<{ sent_reference_id: string | null }[]>(
    await supabaseRest(
      `guest_messages?conversation_id=eq.${enc(conversationId)}&sent_reference_id=not.is.null&select=sent_reference_id`,
      { method: "GET" }
    )
  );
  return new Set(rows.map((r) => r.sent_reference_id!).filter(Boolean));
}

// Adds synced messages; ones already stored are left as they are.
export async function insertMessages(rows: MessageRow[]): Promise<void> {
  if (rows.length === 0) return;
  await supabaseRest("guest_messages?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
}

export async function recentMessages(conversationId: string, limit = 30): Promise<MessageRow[]> {
  const rows = await json<MessageRow[]>(
    await supabaseRest(`guest_messages?conversation_id=eq.${enc(conversationId)}&select=*&order=sent_at.desc&limit=${limit}`, {
      method: "GET",
    })
  );
  return rows.reverse();
}

// --- Unanswered questions --------------------------------------------------------

export async function addUnanswered(
  rows: { user_id: string; property_id: string; conversation_id: string; guest_name: string; question: string }[]
): Promise<void> {
  if (rows.length === 0) return;
  await supabaseRest("guest_unanswered", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(rows.map((r) => ({ ...r, question: r.question.slice(0, 1000) }))),
  });
}

export async function dismissUnanswered(id: string, userId: string): Promise<void> {
  await supabaseRest(`guest_unanswered?id=eq.${enc(id)}&user_id=eq.${userId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ dismissed_at: new Date().toISOString() }),
  });
}

// --- The host's house info and AI settings (accounts.sql) ---------------------------

export async function loadHouseInfo(userId: string, propertyId: string): Promise<HouseInfo> {
  const rows = await json<Record<string, string | null>[]>(
    await supabaseRest(`house_info?user_id=eq.${userId}&property_id=eq.${enc(propertyId)}&select=*`, { method: "GET" })
  );
  const r = rows[0];
  if (!r) return emptyHouseInfo(propertyId);
  return {
    propertyId,
    wifiName: r.wifi_name ?? "",
    wifiPassword: r.wifi_password ?? "",
    checkInTime: r.check_in_time ?? "",
    checkInSteps: r.check_in_steps ?? "",
    checkOutTime: r.check_out_time ?? "",
    checkOutSteps: r.check_out_steps ?? "",
    parking: r.parking ?? "",
    houseRules: r.house_rules ?? "",
    appliances: r.appliances ?? "",
    rubbish: r.rubbish ?? "",
    emergencyContacts: r.emergency_contacts ?? "",
    localTips: r.local_tips ?? "",
    otherNotes: r.other_notes ?? "",
    updatedAt: r.updated_at,
  };
}

export async function loadSettings(userId: string, propertyId: string): Promise<AISettings> {
  const rows = await json<
    {
      auto_reply: boolean;
      approve_first: boolean;
      tone: AISettings["tone"];
      quiet_hours_enabled: boolean;
      quiet_hours_from: string;
      quiet_hours_to: string;
    }[]
  >(await supabaseRest(`ai_settings?user_id=eq.${userId}&property_id=eq.${enc(propertyId)}&select=*`, { method: "GET" }));
  const r = rows[0];
  if (!r) return defaultSettings(propertyId);
  return {
    propertyId,
    autoReply: r.auto_reply,
    approveFirst: r.approve_first,
    tone: r.tone,
    quietHours: { enabled: r.quiet_hours_enabled, from: r.quiet_hours_from, to: r.quiet_hours_to },
  };
}

export async function propertyName(userId: string, propertyId: string): Promise<string> {
  const rows = await json<{ name: string }[]>(
    await supabaseRest(`properties?user_id=eq.${userId}&id=eq.${propertyId}&select=name`, { method: "GET" })
  );
  return rows[0]?.name ?? "the property";
}
