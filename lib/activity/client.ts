"use client";

import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";

// The host's activity feed (supabase/activity.sql), read and marked read in
// the browser as the host: RLS only returns their own rows.

export type ActivityItem = {
  id: number;
  propertyId: string | null;
  type: string;
  title: string;
  link: string;
  createdAt: string;
  readAt: string | null;
};

type Row = { id: number; property_id: string | null; type: string; title: string; link: string; created_at: string; read_at: string | null };

const COLUMNS = "id,property_id,type,title,link,created_at,read_at";
const toItem = (r: Row): ActivityItem => ({
  id: r.id,
  propertyId: r.property_id,
  type: r.type,
  title: r.title,
  link: r.link,
  createdAt: r.created_at,
  readAt: r.read_at,
});

// Unread is counted up to this many (the badge shows "9+" past 9).
export const UNREAD_COUNT_LIMIT = 10;

export const activityRepository = {
  // Newest first. `propertyId` limits it to one property's rows.
  async list(opts: { limit: number; offset?: number; propertyId?: string | null }): Promise<ActivityItem[]> {
    const userId = await currentUserId();
    let q = browserSupabase().from("activity").select(COLUMNS).eq("user_id", userId);
    if (opts.propertyId) q = q.eq("property_id", opts.propertyId);
    const offset = opts.offset ?? 0;
    const rows = check(await q.order("created_at", { ascending: false }).range(offset, offset + opts.limit - 1), "load your activity") as
      | Row[]
      | null;
    return (rows ?? []).map(toItem);
  },

  async unreadCount(): Promise<number> {
    const userId = await currentUserId();
    const rows = check(
      await browserSupabase().from("activity").select("id").eq("user_id", userId).is("read_at", null).limit(UNREAD_COUNT_LIMIT),
      "load your activity"
    ) as unknown[] | null;
    return rows?.length ?? 0;
  },

  async markRead(id: number): Promise<void> {
    const userId = await currentUserId();
    check(
      await browserSupabase().from("activity").update({ read_at: new Date().toISOString() }).eq("user_id", userId).eq("id", id).is("read_at", null),
      "mark it read"
    );
  },

  async markAllRead(): Promise<void> {
    const userId = await currentUserId();
    check(
      await browserSupabase().from("activity").update({ read_at: new Date().toISOString() }).eq("user_id", userId).is("read_at", null),
      "mark your activity read"
    );
  },
};
