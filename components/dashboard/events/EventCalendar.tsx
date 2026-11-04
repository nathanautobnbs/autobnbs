"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  addDays,
  daysInMonth,
  formatDate,
  formatMonthYear,
  monthStart,
  weekdayMondayFirst,
} from "@/lib/cleaning/dates";
import type { ISODate } from "@/lib/cleaning/types";
import { demandLevel, type DayDemand } from "@/lib/events/demand";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Shading by demand level (index 0 = no events). Darker = busier.
export const LEVEL_CLASSES = [
  "border-pink-100 bg-white text-gray-700",
  "border-pink-200 bg-pink-100 text-gray-900",
  "border-pink-300 bg-pink-200 text-gray-900",
  "border-pink-500 bg-pink-400 text-white",
  "border-pink-800 bg-pink-700 text-white",
];
const LEVEL_NAMES = ["No events", "Quiet", "Moderate", "Busy", "Very busy"];

type MonthCursor = { year: number; month: number };
const cursorOf = (iso: ISODate): MonthCursor => ({ year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) - 1 });

export default function EventCalendar({
  days,
  from,
  to,
}: {
  days: Record<ISODate, DayDemand>;
  from: ISODate;
  to: ISODate;
}) {
  const [cursor, setCursor] = useState(() => cursorOf(from));
  const [selected, setSelected] = useState<ISODate | null>(null);

  const first = monthStart(cursor.year, cursor.month);
  const leading = weekdayMondayFirst(first);
  const total = daysInMonth(cursor.year, cursor.month);
  const cells: (ISODate | null)[] = [
    ...Array<null>(leading).fill(null),
    ...Array.from({ length: total }, (_, i) => addDays(first, i)),
  ];

  // Only months the date range touches.
  const canGoBack = first.slice(0, 7) > from.slice(0, 7);
  const canGoForward = first.slice(0, 7) < to.slice(0, 7);
  const shiftMonth = (delta: number) =>
    setCursor(({ year, month }) => {
      const m = month + delta;
      return { year: year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 };
    });

  const selectedDay = selected ? days[selected] : undefined;

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <button
          onClick={() => shiftMonth(-1)}
          disabled={!canGoBack}
          className="p-2 rounded-full text-gray-600 hover:bg-gold-600 disabled:opacity-30 disabled:hover:bg-transparent"
          aria-label="Previous month"
        >
          <ChevronLeft size={18} />
        </button>
        <p className="font-display font-semibold text-gray-900">{formatMonthYear(cursor.year, cursor.month)}</p>
        <button
          onClick={() => shiftMonth(1)}
          disabled={!canGoForward}
          className="p-2 rounded-full text-gray-600 hover:bg-gold-600 disabled:opacity-30 disabled:hover:bg-transparent"
          aria-label="Next month"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-display font-semibold text-gray-500 uppercase tracking-wide mb-1">
        {WEEKDAYS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((date, i) => {
          if (!date) return <div key={`blank-${i}`} />;
          const inRange = date >= from && date <= to;
          const day = days[date];
          const level = inRange && day ? demandLevel(day.score) : 0;
          const count = day?.events.length ?? 0;
          return (
            <button
              key={date}
              onClick={() => setSelected(date === selected ? null : date)}
              disabled={!inRange}
              aria-label={`${formatDate(date)}: ${inRange ? `${count} ${count === 1 ? "event" : "events"}` : "outside the date range"}`}
              className={`min-h-[52px] sm:min-h-[68px] rounded-lg border p-1.5 text-left flex flex-col justify-between transition-shadow ${
                inRange ? LEVEL_CLASSES[level] : "border-transparent bg-gray-900/[0.03] text-gray-300"
              } ${date === selected ? "ring-2 ring-gray-900 ring-offset-1" : inRange ? "hover:ring-1 hover:ring-gray-900/30" : ""}`}
            >
              <span className="text-[11px] font-semibold">{Number(date.slice(8))}</span>
              {inRange && count > 0 && (
                <span className="text-[10px] font-medium leading-tight">
                  {count}
                  <span className="hidden sm:inline"> {count === 1 ? "event" : "events"}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4 text-xs text-gray-500">
        {LEVEL_CLASSES.map((cls, level) => (
          <span key={level} className="inline-flex items-center gap-1.5">
            <span className={`w-3.5 h-3.5 rounded border ${cls}`} aria-hidden />
            {LEVEL_NAMES[level]}
          </span>
        ))}
      </div>

      {selected && (
        <div className="mt-4 rounded-xl border border-pink-200 bg-white p-4">
          <p className="font-display font-semibold text-sm text-gray-900 mb-2">{formatDate(selected)}</p>
          {selectedDay ? (
            <ul className="space-y-1.5 text-sm">
              {selectedDay.events.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline gap-x-2">
                  <a href={e.url} target="_blank" rel="noopener" className="font-medium text-gray-900 hover:underline underline-offset-2">
                    {e.name}
                  </a>
                  <span className="text-gray-500 text-xs">{[e.venue, e.town].filter(Boolean).join(", ")}</span>
                  {e.size === "large" && <HighDemandTag />}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-500">No events on this day (with the current filters).</p>
          )}
        </div>
      )}
    </div>
  );
}

export function HighDemandTag() {
  return (
    <span className="inline-block bg-red-600 text-white font-display font-semibold text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full">
      High demand
    </span>
  );
}
