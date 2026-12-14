import type { Booking } from "@/lib/cleaning/types";
import { daysBetween } from "@/lib/cleaning/dates";
import type { Tone } from "./JobDetails";

// Shared by the Calendar's views (CalendarView.tsx, MonthCalendar.tsx) and
// the stay panel.

// Host-blocked dates: grey stripes.
export const BLOCKED_BG = "bg-[repeating-linear-gradient(135deg,#f3f4f6_0,#f3f4f6_4px,#e5e7eb_4px,#e5e7eb_8px)]";

export const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const short = (iso: string) => `${Number(iso.slice(8))} ${MONTH_SHORT[Number(iso.slice(5, 7)) - 1]}`;
export const firstName = (name: string) => name.trim().split(/\s+/)[0];
export const nightsOf = (b: Booking) => daysBetween(b.start, b.end);
export const nightsLabel = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;

// The calendar's three cleaner statuses (plus done/cancelled in grey).
export const CALENDAR_LEGEND: [Tone, string][] = [
  ["green", "Confirmed"],
  ["amber", "Waiting on the cleaner"],
  ["red", "No cleaner (or can't make it)"],
  ["purple", "New time suggested"],
  ["grey", "Done"],
];

// Each property's colour on the calendar, by its place in the full list (so
// it keeps its colour when the switcher shows just one). Kept clear of the
// clean status colours (green, amber, red, purple, grey) and today's pink.
export const PROPERTY_COLOURS = [
  { bar: "bg-sky-100 border-sky-300 text-sky-950", dot: "bg-sky-500" },
  { bar: "bg-blue-100 border-blue-300 text-blue-950", dot: "bg-blue-500" },
  { bar: "bg-teal-100 border-teal-300 text-teal-950", dot: "bg-teal-600" },
  { bar: "bg-indigo-100 border-indigo-300 text-indigo-950", dot: "bg-indigo-500" },
  { bar: "bg-cyan-100 border-cyan-300 text-cyan-950", dot: "bg-cyan-600" },
  { bar: "bg-orange-50 border-orange-300 text-orange-950", dot: "bg-orange-500" },
] as const;
export type PropertyColour = (typeof PROPERTY_COLOURS)[number];

export function monthOf(today: string, offset: number): { year: number; month: number } {
  const m = Number(today.slice(5, 7)) - 1 + offset;
  return { year: Number(today.slice(0, 4)) + Math.floor(m / 12), month: ((m % 12) + 12) % 12 };
}
