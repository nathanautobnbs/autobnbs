import { addDays, daysBetween } from "@/lib/cleaning/dates";
import type { ISODate } from "@/lib/cleaning/types";
import type { EventSize, LocalEvent } from "./types";

// How much one event pushes up demand on each day it runs. A large event
// outweighs a few small ones, since that's what fills accommodation.
export const SIZE_WEIGHT: Record<EventSize, number> = { small: 1, medium: 2, large: 4 };

export type DayDemand = { date: ISODate; score: number; events: LocalEvent[] };

// Demand per day within [from, to], counting each day a multi-day event runs.
export function demandByDate(events: LocalEvent[], from: ISODate, to: ISODate): Record<ISODate, DayDemand> {
  const days: Record<ISODate, DayDemand> = {};
  for (const event of events) {
    const first = event.start < from ? from : event.start;
    const last = event.end > to ? to : event.end;
    for (let i = 0; i <= daysBetween(first, last); i++) {
      const date = addDays(first, i);
      const day = (days[date] ??= { date, score: 0, events: [] });
      day.score += SIZE_WEIGHT[event.size];
      day.events.push(event);
    }
  }
  return days;
}

// The highest-demand days, busiest first (earlier date on a tie).
export function busiestDates(days: Record<ISODate, DayDemand>, count: number): DayDemand[] {
  return Object.values(days)
    .sort((a, b) => b.score - a.score || a.date.localeCompare(b.date))
    .slice(0, count);
}

// 0 = quiet … 4 = busiest, for the calendar's shading.
export function demandLevel(score: number): 0 | 1 | 2 | 3 | 4 {
  if (score <= 0) return 0;
  if (score <= 2) return 1;
  if (score <= 4) return 2;
  if (score <= 6) return 3;
  return 4;
}
