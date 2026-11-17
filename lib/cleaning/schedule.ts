// When each clean happens, and the rules for chasing confirmations. Pure
// functions shared by the server (the hourly cron, emails) and the
// dashboard, so both always agree.
//
// Times are New Zealand wall-clock times ("10:00") on calendar dates; they
// become instants with Pacific/Auckland's offset on that date, so daylight
// saving is handled.

import { addDays, formatDate, formatTime } from "./dates";
import type { ISODate } from "./types";

export const CLEANING_DEFAULTS = {
  checkoutTime: "10:00",
  checkinTime: "15:00",
  durationMinutes: 180,
  confirmWithinHours: 12,
  bookingMode: "manual" as const,
};

export const TIME_ZONE = "Pacific/Auckland";

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

// The UTC offset (ms) of `tz` at instant `ms`.
function offsetAt(ms: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(ms / 1000) * 1000;
}

// "2026-12-24" + "10:00" in New Zealand -> epoch ms.
export function zonedMs(date: ISODate, time: string, tz = TIME_ZONE): number {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, h, min);
  // Two passes settle the offset even across a daylight-saving change.
  let ms = wall - offsetAt(wall, tz);
  ms = wall - offsetAt(ms, tz);
  return ms;
}

// Today's date in a time zone (never the server's own: Vercel runs in UTC).
export function todayIn(tz: string, now = Date.now()): ISODate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(now));
}

// Today's date in New Zealand.
export function nzToday(now = Date.now()): ISODate {
  return todayIn(TIME_ZONE, now);
}

// "14:30" + 90 minutes -> { date, time } (may run past midnight).
export function addMinutes(date: ISODate, time: string, minutes: number): { date: ISODate; time: string } {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + minutes;
  const days = Math.floor(total / 1440);
  const rest = total - days * 1440;
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: addDays(date, days), time: `${pad(Math.floor(rest / 60))}:${pad(rest % 60)}` };
}

export type PropertyTimes = {
  checkoutTime: string;
  checkinTime: string;
  durationMinutes: number;
  // The property's time zone; New Zealand when not given.
  timeZone?: string;
};

export type JobTimes = {
  startTime: string;
  durationMinutes: number;
  endDate: ISODate;
  endTime: string;
  startMs: number;
  endMs: number;
  // The next guest check-in (date and the property's check-in time).
  mustBeDoneByMs: number | null;
  // False when the clean can't finish before the next check-in.
  fits: boolean;
};

// A job's start (its own time, else the property's checkout time), end
// (start + duration) and the next check-in it has to be finished by.
export function jobTimes(
  job: { date: ISODate; startTime: string | null; durationMinutes: number | null; nextCheckIn: ISODate | null },
  property: PropertyTimes
): JobTimes {
  const startTime = job.startTime ?? property.checkoutTime;
  const durationMinutes = job.durationMinutes ?? property.durationMinutes;
  const end = addMinutes(job.date, startTime, durationMinutes);
  const tz = property.timeZone || TIME_ZONE;
  const startMs = zonedMs(job.date, startTime, tz);
  const endMs = startMs + durationMinutes * MINUTE_MS;
  const mustBeDoneByMs = job.nextCheckIn ? zonedMs(job.nextCheckIn, property.checkinTime, tz) : null;
  return {
    startTime,
    durationMinutes,
    endDate: end.date,
    endTime: end.time,
    startMs,
    endMs,
    mustBeDoneByMs,
    fits: mustBeDoneByMs === null || endMs <= mustBeDoneByMs,
  };
}

// ---------- Chasing a confirmation ----------

// When to remind a cleaner who hasn't confirmed: `confirmWithinHours` after
// sending, but never later than 24 hours before the clean. A job sent less
// than a day before the clean gets an hour.
export function reminderDueMs(sentMs: number, startMs: number, confirmWithinHours: number): number {
  const due = Math.min(sentMs + confirmWithinHours * HOUR_MS, startMs - 24 * HOUR_MS);
  return Math.max(due, sentMs + HOUR_MS);
}

// After the reminder, the host is told if there's still no answer: 3 hours
// later, or straight away once the clean is less than 24 hours off.
export function hostAlertDueMs(reminderMs: number, startMs: number): number {
  return Math.min(reminderMs + 3 * HOUR_MS, Math.max(reminderMs, startMs - 24 * HOUR_MS));
}

// Last-minute: a clean starting within 48 hours.
export const URGENT_WITHIN_MS = 48 * HOUR_MS;
// Unconfirmed or unassigned cleans this close get the strongest alerts.
export const SOON_MS = 24 * HOUR_MS;

// "Sat 19 Dec, 10:00 am" for messages and emails.
export function describeWhen(date: ISODate, time: string): string {
  return `${formatDate(date).replace(/ \d{4}$/, "")}, ${formatTime(time)}`;
}

// "Saturday's" (within a week) or "Sat 19 Dec's", for "Aroha hasn't
// confirmed Saturday's clean".
export function dayPossessive(date: ISODate, now = Date.now()): string {
  const today = nzToday(now);
  if (date === today) return "today's";
  if (date === addDays(today, 1)) return "tomorrow's";
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (days > 1 && days < 7) {
    const name = new Intl.DateTimeFormat("en-NZ", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
    return `${name}'s`;
  }
  return `${formatDate(date).replace(/ \d{4}$/, "")}'s`;
}
