import { addDays } from "./dates";
import type { Booking, ISODate } from "./types";

// Minimal VEVENT parser for Airbnb's export feed: only DTSTART, DTEND,
// SUMMARY and UID are read. DESCRIPTION is skipped on purpose — it holds
// the reservation link and part of the guest's phone number.
export function parseICal(text: string): Booking[] {
  // Unfold continuation lines (RFC 5545 §3.1) before splitting.
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");

  const bookings: Booking[] = [];
  let event: Record<string, string> | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "BEGIN:VEVENT") {
      event = {};
    } else if (trimmed === "END:VEVENT") {
      const booking = event && toBooking(event);
      if (booking) bookings.push(booking);
      event = null;
    } else if (event) {
      const colon = line.indexOf(":");
      if (colon <= 0) continue;
      const name = line.slice(0, colon).split(";")[0].toUpperCase();
      if (!(name in event)) event[name] = line.slice(colon + 1).trim();
    }
  }

  return bookings.sort((a, b) => a.start.localeCompare(b.start));
}

// Takes the date part of both DATE ("20261010") and DATE-TIME
// ("20261010T150000Z") values. Airbnb only sends DATE.
function icalDate(value: string | undefined): ISODate | null {
  const m = value?.match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function toBooking(event: Record<string, string>): Booking | null {
  const start = icalDate(event.DTSTART);
  if (!start) return null;
  const end = icalDate(event.DTEND) ?? addDays(start, 1);
  if (end <= start) return null;
  return {
    uid: event.UID || `${start}_${end}`,
    start,
    end,
    kind: /not available|blocked/i.test(event.SUMMARY ?? "") ? "blocked" : "reserved",
  };
}
