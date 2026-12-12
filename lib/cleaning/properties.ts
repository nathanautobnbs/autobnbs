"use client";

import { cleaningRepository as repo } from "./repository";
import type { Booking, ISODate, SchedulerProperty } from "./types";

// Saving and syncing a property, shared by the dashboard's Properties tab
// and the Cleaning Scheduler, so both edit the same list the same way.

// The database refuses a property beyond the plan (supabase/billing.sql).
export async function saveProperty(property: SchedulerProperty, previous: SchedulerProperty | undefined): Promise<void> {
  // Cached bookings belong to the old calendar once the link changes.
  if (previous && previous.icalUrl !== property.icalUrl) await repo.replaceBookings(property.id, []);
  await repo.saveProperty(property);
}

// "Sync now": the server fetches the property's Airbnb calendar, saves its
// bookings and updates its cleans (the same as the hourly sync). Throws
// with a message to show the host.
export async function syncPropertyCalendar(property: SchedulerProperty): Promise<void> {
  const res = await fetch("/api/cleaning/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ propertyId: property.id }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || `Sync failed (${res.status}).`);
  const result = (json?.syncs as { propertyId: string; ok: boolean; error?: string }[] | undefined)?.find(
    (s) => s.propertyId === property.id
  );
  if (result && !result.ok) throw new Error(result.error || "Sync failed.");
}

// The next guest check-in on or after `today`, from the synced bookings.
export function nextCheckIn(bookings: Booking[] | undefined, today: ISODate): ISODate | null {
  return (
    (bookings ?? [])
      .filter((b) => b.kind === "reserved" && b.start >= today)
      .map((b) => b.start)
      .sort()[0] ?? null
  );
}
