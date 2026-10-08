import { daysBetween } from "./dates";
import type { Booking, CleaningJob, ISODate, SchedulerProperty, Stay } from "./types";

// Guest stays only — host-blocked periods aren't shown as stays.
export function buildStays(
  properties: SchedulerProperty[],
  bookingsByProperty: Record<string, Booking[]>
): Stay[] {
  return properties.flatMap((p) =>
    (bookingsByProperty[p.id] ?? [])
      .filter((b) => b.kind === "reserved")
      .map((b) => ({ ...b, propertyId: p.id }))
  );
}

// One job per guest checkout. The turnover window runs from that checkout
// to the property's next guest check-in.
export function buildJobs(
  properties: SchedulerProperty[],
  bookingsByProperty: Record<string, Booking[]>
): CleaningJob[] {
  const jobs: CleaningJob[] = [];

  for (const property of properties) {
    const reserved = (bookingsByProperty[property.id] ?? [])
      .filter((b) => b.kind === "reserved")
      .sort((a, b) => a.start.localeCompare(b.start));

    for (const booking of reserved) {
      const next = reserved.find((n) => n !== booking && n.start >= booking.end);
      const nextCheckIn = next?.start ?? null;
      jobs.push({
        id: `${property.id}:${booking.end}`,
        propertyId: property.id,
        checkout: booking.end,
        nextCheckIn,
        turnoverDays: nextCheckIn ? daysBetween(booking.end, nextCheckIn) : null,
        sameDay: nextCheckIn === booking.end,
      });
    }
  }

  return jobs.sort((a, b) => a.checkout.localeCompare(b.checkout));
}

export function describeTurnover(checkout: ISODate, nextCheckIn: ISODate | null): string {
  if (!nextCheckIn) return "No next booking yet";
  const days = daysBetween(checkout, nextCheckIn);
  if (days === 0) return "Same-day turnover";
  return `${days} day${days === 1 ? "" : "s"} until next check-in`;
}
