import { daysBetween } from "./dates";
import type { Booking, CleaningJob, ISODate, ManualJob, SchedulerProperty, Stay } from "./types";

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

export const manualJobId = (id: string) => `manual:${id}`;

// One job per guest checkout, plus every manual job. The turnover window
// runs from a checkout to the property's next guest check-in; manual jobs
// show the next check-in on or after their date.
export function buildJobs(
  properties: SchedulerProperty[],
  bookingsByProperty: Record<string, Booking[]>,
  manualJobs: ManualJob[]
): CleaningJob[] {
  const jobs: CleaningJob[] = [];
  const reservedByProperty: Record<string, Booking[]> = {};

  for (const property of properties) {
    const reserved = (bookingsByProperty[property.id] ?? [])
      .filter((b) => b.kind === "reserved")
      .sort((a, b) => a.start.localeCompare(b.start));
    reservedByProperty[property.id] = reserved;

    for (const booking of reserved) {
      const next = reserved.find((n) => n !== booking && n.start >= booking.end);
      const nextCheckIn = next?.start ?? null;
      jobs.push({
        id: `${property.id}:${booking.end}`,
        source: "ical",
        manualJobId: null,
        propertyId: property.id,
        date: booking.end,
        time: null,
        cleanerId: property.defaultCleanerId,
        note: "",
        nextCheckIn,
        turnoverDays: nextCheckIn ? daysBetween(booking.end, nextCheckIn) : null,
        sameDay: nextCheckIn === booking.end,
      });
    }
  }

  for (const manual of manualJobs) {
    const reserved = reservedByProperty[manual.propertyId];
    if (!reserved) continue; // property deleted
    const nextCheckIn = reserved.find((b) => b.start >= manual.date)?.start ?? null;
    jobs.push({
      id: manualJobId(manual.id),
      source: "manual",
      manualJobId: manual.id,
      propertyId: manual.propertyId,
      date: manual.date,
      time: manual.time,
      cleanerId: manual.cleanerId,
      note: manual.note,
      nextCheckIn,
      turnoverDays: nextCheckIn ? daysBetween(manual.date, nextCheckIn) : null,
      sameDay: false,
    });
  }

  // Untimed jobs sort before timed ones on the same day.
  return jobs.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
}

export function describeTurnover(checkout: ISODate, nextCheckIn: ISODate | null): string {
  if (!nextCheckIn) return "No next booking yet";
  const days = daysBetween(checkout, nextCheckIn);
  if (days === 0) return "Same-day turnover";
  return `${days} day${days === 1 ? "" : "s"} until next check-in`;
}
