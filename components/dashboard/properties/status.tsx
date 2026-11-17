"use client";

import { Check } from "lucide-react";
import type { SchedulerProperty } from "@/lib/cleaning/types";
import type { GuestRepliesSnapshot } from "@/lib/guest-replies/types";
import { syncedAgo } from "../cleaning/PropertySettings";

// A property's at-a-glance status lines, shared by its card on the
// Properties page and the top of its own page.

export type Status = { ok: boolean; label: string };

export function guestStatus(id: string, snapshot: GuestRepliesSnapshot | null): Status | null {
  if (!snapshot) return null;
  if (snapshot.connections[id] !== "connected") return { ok: false, label: "Guest replies not connected" };
  return snapshot.testMode ? { ok: false, label: "Guest replies in test mode" } : { ok: true, label: "Guest replies on" };
}

export function calendarStatus(p: SchedulerProperty): Status {
  if (!p.icalUrl) return { ok: false, label: "No calendar link" };
  if (p.lastSyncError) return { ok: false, label: "Sync failed" };
  if (!p.lastSyncedAt) return { ok: false, label: "Calendar not synced yet" };
  return { ok: true, label: `Calendar synced ${syncedAgo(p.lastSyncedAt)}` };
}

// Green tick for OK, amber "!" for something that needs the host.
export function StatusDot({ ok }: { ok: boolean }) {
  return ok ? (
    <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center" aria-label="OK">
      <Check size={12} strokeWidth={3} />
    </span>
  ) : (
    <span
      className="shrink-0 w-5 h-5 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-xs font-bold leading-none"
      aria-label="Needs attention"
    >
      !
    </span>
  );
}
