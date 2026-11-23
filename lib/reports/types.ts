// The Reports page's numbers. Safe to import from the browser.
//
// The server (lib/reports/compute.ts) counts raw totals per property for a
// period: PropertyStats. A saved monthly report is exactly those totals,
// frozen on the 1st. Everything shown (occupancy, averages, income, time
// saved) is worked out from them here, for all properties or one, so the
// live month and saved months are read the same way.
import type { ISODate } from "@/lib/cleaning/types";
import { TIME_SAVED_LINES, type TimeSavedRates } from "./timeSaved";

export type PropertyStats = {
  propertyId: string;
  name: string;
  // Days in the period (the whole month, or the 1st to today).
  days: number;
  // Reserved and blocked nights in the period (from the Airbnb calendar).
  nightsBooked: number;
  nightsBlocked: number;
  // Stays checking in during the period, and their total length in nights.
  stays: number;
  stayNights: number;
  // Cleans whose day has passed (not cancelled).
  cleansCompleted: number;
  // Cleans in the period sent to a cleaner, and confirmed; the minutes from
  // sending to confirming, over the `confirmTimed` confirmed ones.
  cleansSent: number;
  cleansConfirmed: number;
  confirmMinutes: number;
  confirmTimed: number;
  // Problems caught and flagged to the host.
  noCleaner: number;
  declines: number;
  doubleBookings: number;
  // Guest messages answered by the AI (sent to guests, not test mode), and
  // the minutes from the guest's message to the AI's reply.
  aiAnswered: number;
  aiReplyMinutes: number;
  aiReplyTimed: number;
  // Guest messages the AI handed to the host.
  handedToHost: number;
  photosEnhanced: number;
  videosMade: number;
  listingOptimisations: number;
  // Eventfinda events within EVENTS_RADIUS_KM during the month. Null when
  // the property has no address we could place, or Eventfinda was down.
  eventsNearby: number | null;
  // The host's optional average nightly rate (NZD), when the report was made.
  nightlyRate: number | null;
  // Real payouts for the period (NZD), when a connected platform reports
  // them. Null: none (then the nightly rate, if any, gives an estimate).
  payout: number | null;
};

export type Report = {
  month: string; // "2026-10"
  from: ISODate;
  to: ISODate; // inclusive: the month's last day, or today for the live month
  live: boolean;
  properties: PropertyStats[];
  // Minutes per task, as they were when the report was made.
  rates: TimeSavedRates;
  savedAt?: string;
};

export type ReportsResponse = { live: Report; saved: Report[] };

export const EVENTS_RADIUS_KM = 10;

// --- Months ------------------------------------------------------------------

export const monthOf = (iso: ISODate) => iso.slice(0, 7);
export function monthStart(month: string): ISODate {
  return `${month}-01`;
}
export function monthEnd(month: string): ISODate {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
export function monthLabel(month: string, withYear = true): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-NZ", { month: "long", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, 1))
  );
}

// --- Summary -----------------------------------------------------------------

export type Income = {
  amount: number;
  // "payout": every property's real payouts; "estimate": at least one
  // property's figure is nights booked × its average nightly rate.
  kind: "payout" | "estimate";
  // How many of the properties have a figure.
  covered: number;
  of: number;
};

export type TimeSavedLine = { label: string; count: number; minutesEach: number; minutes: number };

export type Summary = {
  properties: number;
  nightsBooked: number;
  occupancy: number | null; // 0–1
  stays: number;
  averageStay: number | null; // nights
  cleansCompleted: number;
  confirmRate: number | null; // 0–1
  averageConfirmMinutes: number | null;
  noCleaner: number;
  declines: number;
  doubleBookings: number;
  problems: number;
  aiAnswered: number;
  averageReplyMinutes: number | null;
  handedToHost: number;
  photosEnhanced: number;
  videosMade: number;
  listingOptimisations: number;
  // Per property (events near two properties in the same town would be
  // counted twice in a total, so "All properties" lists each).
  events: { name: string; count: number }[];
  income: Income | null;
  timeSaved: { minutes: number; lines: TimeSavedLine[] };
};

const sum = (list: PropertyStats[], key: keyof PropertyStats) => list.reduce((n, p) => n + ((p[key] as number | null) ?? 0), 0);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

// A report's numbers for all its properties, or just one (null if that
// property isn't in this report).
export function summarise(report: Report, propertyId: string | null): Summary | null {
  const list = propertyId ? report.properties.filter((p) => p.propertyId === propertyId) : report.properties;
  if (propertyId && list.length === 0) return null;

  const available = sum(list, "days") - sum(list, "nightsBlocked");
  const problems = { noCleaner: sum(list, "noCleaner"), declines: sum(list, "declines"), doubleBookings: sum(list, "doubleBookings") };

  // Income: real payouts where there are some, else the estimate.
  let amount = 0;
  let covered = 0;
  let estimated = false;
  for (const p of list) {
    if (p.payout != null) {
      amount += p.payout;
      covered++;
    } else if (p.nightlyRate != null) {
      amount += p.nightsBooked * p.nightlyRate;
      covered++;
      estimated = true;
    }
  }

  const counts: Record<keyof TimeSavedRates, number> = {
    cleanScheduled: sum(list, "cleansCompleted"),
    guestMessage: sum(list, "aiAnswered"),
    walkthroughVideo: sum(list, "videosMade"),
    listingOptimisation: sum(list, "listingOptimisations"),
    photoEnhanced: sum(list, "photosEnhanced"),
  };
  const lines = TIME_SAVED_LINES.filter((l) => counts[l.key] > 0).map((l) => ({
    label: counts[l.key] === 1 ? l.one : l.many,
    count: counts[l.key],
    minutesEach: report.rates[l.key],
    minutes: counts[l.key] * report.rates[l.key],
  }));

  return {
    properties: list.length,
    nightsBooked: sum(list, "nightsBooked"),
    occupancy: ratio(sum(list, "nightsBooked"), available),
    stays: sum(list, "stays"),
    averageStay: ratio(sum(list, "stayNights"), sum(list, "stays")),
    cleansCompleted: sum(list, "cleansCompleted"),
    confirmRate: ratio(sum(list, "cleansConfirmed"), sum(list, "cleansSent")),
    averageConfirmMinutes: ratio(sum(list, "confirmMinutes"), sum(list, "confirmTimed")),
    ...problems,
    problems: problems.noCleaner + problems.declines + problems.doubleBookings,
    aiAnswered: sum(list, "aiAnswered"),
    averageReplyMinutes: ratio(sum(list, "aiReplyMinutes"), sum(list, "aiReplyTimed")),
    handedToHost: sum(list, "handedToHost"),
    photosEnhanced: sum(list, "photosEnhanced"),
    videosMade: sum(list, "videosMade"),
    listingOptimisations: sum(list, "listingOptimisations"),
    events: list.filter((p) => p.eventsNearby != null).map((p) => ({ name: p.name, count: p.eventsNearby! })),
    income: covered > 0 ? { amount: Math.round(amount), kind: estimated ? "estimate" : "payout", covered, of: list.length } : null,
    timeSaved: { minutes: lines.reduce((n, l) => n + l.minutes, 0), lines },
  };
}

// "3 h 20 min", "45 min", "2 days 4 h" for longer waits.
export function formatMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) {
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest ? `${h} h ${rest} min` : `${h} h`;
  }
  const d = Math.floor(m / 1440);
  const h = Math.round((m % 1440) / 60);
  return h ? `${d} days ${h} h` : `${d} days`;
}

export const formatMoney = (n: number) =>
  new Intl.NumberFormat("en-NZ", { style: "currency", currency: "NZD", maximumFractionDigits: 0 }).format(n);
