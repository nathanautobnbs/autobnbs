import { addDays, formatDate, formatTime, isISODate, isTime } from "./dates";
import type { ISODate } from "./types";

// A cleaner who can't make a clean can suggest another time. It's kept as
// a cleaning_notices row (kind "suggestion", one per send of the clean,
// the details as JSON in its message) until the host accepts or ignores
// it, or the clean changes. Shared by the server and the dashboard.

export const SUGGESTION_KIND = "suggestion";
// How far after the clean's day a cleaner can suggest.
export const SUGGEST_WITHIN_DAYS = 14;

export type SuggestedTime = { date: ISODate; time: string; note: string; cleanerName: string };

// "Sun 27 Dec" and "Sun 27 Dec 10:00 am".
export const shortDay = (date: ISODate) => formatDate(date).replace(/ \d{4}$/, "");
export const shortWhen = (date: ISODate, time: string) => `${shortDay(date)} ${formatTime(time)}`;

// "Sat 26, 10am" or "Sat 26, 10:30am": short, for the status on a clean.
export function suggestedShort(date: ISODate, time: string): string {
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 || 12;
  return `${formatDate(date).split(" ").slice(0, 2).join(" ")}, ${hour}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

// A suggestion for a clean on `cleanDate` is from that day to two weeks after.
export function suggestionProblem(cleanDate: ISODate, date: unknown, time: unknown): string | null {
  if (!isISODate(date) || !isTime(time)) return "Pick a day and a start time to suggest.";
  if (date < cleanDate) return "Suggest a time on or after the clean's day.";
  if (date > addDays(cleanDate, SUGGEST_WITHIN_DAYS)) return "Suggest a time within two weeks of the clean.";
  return null;
}

export const suggestionMessage = (s: SuggestedTime) => JSON.stringify(s);

export function parseSuggestion(message: string): SuggestedTime | null {
  try {
    const s = JSON.parse(message) as Partial<SuggestedTime>;
    if (!isISODate(s.date) || !isTime(s.time)) return null;
    return { date: s.date, time: s.time, note: typeof s.note === "string" ? s.note : "", cleanerName: typeof s.cleanerName === "string" ? s.cleanerName : "" };
  } catch {
    return null;
  }
}

// "tommy can't do Sat 26 Dec, but suggested Sun 27 Dec 10:00 am"
export const suggestionHeadline = (cleanerName: string, cleanDate: ISODate, s: Pick<SuggestedTime, "date" | "time">) =>
  `${cleanerName} can't do ${shortDay(cleanDate)}, but suggested ${shortWhen(s.date, s.time)}`;
