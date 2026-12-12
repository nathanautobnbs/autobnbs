import type { ISODate } from "./types";

// Date arithmetic is done in UTC on plain YYYY-MM-DD strings so a DST
// change can never shift a day.
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, "0");

function toUTC(iso: ISODate): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): ISODate {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// Every host is in New Zealand (properties.time_zone): "today" there,
// never the browser's or the server's own time zone (Vercel runs in UTC).
const NZ = "Pacific/Auckland";

export function todayISO(now: Date | number = Date.now()): ISODate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: NZ }).format(new Date(now));
}

export function addDays(iso: ISODate, days: number): ISODate {
  return fromUTC(toUTC(iso) + days * DAY_MS);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((toUTC(to) - toUTC(from)) / DAY_MS);
}

export function isISODate(value: unknown): value is ISODate {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUTC(toUTC(value)) === value;
}

// Dates are formatted by hand, not with toLocaleDateString, so the output
// is always NZ style whatever the browser's or server's language settings.
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// e.g. "Sat 17 Oct 2026"
export function formatDate(iso: ISODate): string {
  const d = new Date(toUTC(iso));
  return `${WEEKDAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

// A timestamp in New Zealand time, e.g. "Sat 17 Oct 2026, 9:05 am"
export function formatDateTime(timestamp: string | number | Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: NZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(timestamp));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${formatDate(`${get("year")}-${get("month")}-${get("day")}`)}, ${formatTime(`${get("hour")}:${get("minute")}`)}`;
}

// e.g. "October 2026" (month is 0-based)
export function formatMonthYear(year: number, month: number): string {
  return `${MONTH_NAMES_LONG[month]} ${year}`;
}

// "2026-10-17" -> "17/10/2026"
export function toNZNumeric(iso: ISODate): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

// "17/10/2026" (also accepts 1-digit day/month and . or - separators)
// -> "2026-10-17", or null if it isn't a real date.
export function parseNZNumeric(text: string): ISODate | null {
  const m = text.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  return isISODate(iso) ? iso : null;
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// "14:30" -> "2:30 pm"
export function formatTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export function monthStart(year: number, month: number): ISODate {
  return `${year}-${pad(month + 1)}-01`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

// 0 = Monday … 6 = Sunday
export function weekdayMondayFirst(iso: ISODate): number {
  return (new Date(toUTC(iso)).getUTCDay() + 6) % 7;
}
