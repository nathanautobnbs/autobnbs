// When a property's calendar sync counts as failing: 3 failures in a row,
// or no successful sync for 12 hours while it keeps failing. Then the host
// is told once (email, a needs-attention notice and an activity row) and the
// property shows "Calendar sync failed" until a sync works again.
// Shared by the server (engine.ts) and the dashboard.
import type { SchedulerProperty } from "./types";

export const SYNC_FAILS_IN_A_ROW = 3;
export const SYNC_STALE_MS = 12 * 3_600_000;
// The sync log (calendar_syncs) keeps this many days.
export const SYNC_LOG_DAYS = 30;

export function syncIsFailing(
  p: Pick<SchedulerProperty, "icalUrl" | "syncFailCount" | "lastSyncedAt">,
  now = Date.now()
): boolean {
  if (!p.icalUrl || p.syncFailCount < 1) return false;
  if (p.syncFailCount >= SYNC_FAILS_IN_A_ROW) return true;
  return !!p.lastSyncedAt && now - Date.parse(p.lastSyncedAt) >= SYNC_STALE_MS;
}

// What the dashboard shows: the server has flagged it (and it still has a link).
export const showsSyncFailed = (p: Pick<SchedulerProperty, "icalUrl" | "syncAlertedAt">) => !!p.icalUrl && !!p.syncAlertedAt;

// A "Calendar sync failed" notice still applies (not fixed or removed since).
export function noticeStillApplies(
  n: { kind: string; propertyId: string | null },
  properties: Pick<SchedulerProperty, "id" | "icalUrl" | "syncAlertedAt">[]
): boolean {
  if (n.kind !== "sync_failing") return true;
  const p = properties.find((x) => x.id === n.propertyId);
  return !!p && showsSyncFailed(p);
}

// How to fix it, in the email and on the property's page.
export const FRESH_LINK_STEPS = [
  "On Airbnb (desktop), go to Listings, open the listing and choose Availability.",
  "Under Connect calendars, copy the Airbnb calendar link (it ends in .ics). If it was reset, Airbnb shows the new one.",
  "In Host Tools, open the property, paste the link into Airbnb iCal link under Details and save. It syncs straight away.",
];
