"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { ISODate } from "@/lib/cleaning/types";
import {
  addDays,
  daysInMonth,
  formatDate,
  formatMonthYear,
  monthStart,
  parseNZNumeric,
  toNZNumeric,
  todayISO,
  weekdayMondayFirst,
} from "@/lib/cleaning/dates";
import { inputClass } from "./ui";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

// Replaces <input type="date">, whose display format follows the
// browser's language. Shows and accepts DD/MM/YYYY; the value passed in
// and out stays YYYY-MM-DD ("" when empty or not a real date).
export default function DatePicker({
  value,
  onChange,
  id,
  required,
}: {
  value: ISODate | "";
  onChange: (value: ISODate | "") => void;
  id?: string;
  required?: boolean;
}) {
  const [text, setText] = useState(value ? toNZNumeric(value) : "");
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState<ISODate>(value || todayISO());
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const popupId = useId();

  // Keep the text in step when the value changes from outside.
  useEffect(() => {
    if (value && parseNZNumeric(text) !== value) setText(toNZNumeric(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to the value
  }, [value]);

  // Close when clicking anywhere outside the picker.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Move keyboard focus to the highlighted day whenever it changes.
  useEffect(() => {
    if (open) gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  }, [open, focused]);

  const commitText = (raw: string) => {
    const parsed = parseNZNumeric(raw);
    if (parsed) {
      setText(toNZNumeric(parsed));
      onChange(parsed);
    } else {
      onChange("");
    }
  };

  const pick = (iso: ISODate) => {
    setText(toNZNumeric(iso));
    onChange(iso);
    setOpen(false);
  };

  const openPopup = () => {
    setFocused(parseNZNumeric(text) ?? (value || todayISO()));
    setOpen(true);
  };

  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in moves) {
      e.preventDefault();
      setFocused((f) => addDays(f, moves[e.key]));
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      setFocused((f) => shiftMonth(f, e.key === "PageUp" ? -1 : 1));
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  const [year, month] = focused.split("-").map(Number);
  const first = monthStart(year, month - 1);
  const leading = weekdayMondayFirst(first);
  const total = daysInMonth(year, month - 1);
  const today = todayISO();
  const invalid = text.trim() !== "" && !parseNZNumeric(text);

  return (
    <div ref={rootRef} className="relative">
      <div className="relative">
        <input
          id={id}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            // Update live once the typed text is a full, real date.
            const parsed = parseNZNumeric(e.target.value);
            if (parsed) onChange(parsed);
          }}
          onBlur={(e) => commitText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitText(text);
            if (e.key === "ArrowDown" && e.altKey) {
              e.preventDefault();
              openPopup();
            }
          }}
          placeholder="DD/MM/YYYY"
          inputMode="numeric"
          autoComplete="off"
          required={required}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${popupId}-error` : undefined}
          className={`${inputClass} pr-11 ${invalid ? "border-red-400 focus:ring-red-200" : ""}`}
        />
        <button
          type="button"
          onClick={() => (open ? setOpen(false) : openPopup())}
          aria-label="Choose date from calendar"
          aria-expanded={open}
          aria-controls={popupId}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-500 hover:bg-gold-600 hover:text-gray-900 transition-colors"
        >
          <CalendarDays size={17} />
        </button>
      </div>
      {invalid && (
        <p id={`${popupId}-error`} className="text-xs text-red-700 mt-1">
          Use DD/MM/YYYY, e.g. 17/10/2026.
        </p>
      )}

      {open && (
        <div
          id={popupId}
          role="dialog"
          aria-label="Choose a date"
          className="absolute z-20 mt-2 w-72 rounded-2xl bg-white border border-pink-200 shadow-xl p-3"
        >
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => setFocused((f) => shiftMonth(f, -1))}
              className="p-1.5 rounded-full text-gray-600 hover:bg-gold-600"
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
            <p className="font-display font-semibold text-sm text-gray-900" aria-live="polite">
              {formatMonthYear(year, month - 1)}
            </p>
            <button
              type="button"
              onClick={() => setFocused((f) => shiftMonth(f, 1))}
              className="p-1.5 rounded-full text-gray-600 hover:bg-gold-600"
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-[10px] font-display font-semibold text-gray-500 uppercase mb-1">
            {WEEKDAYS.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div ref={gridRef} role="grid" onKeyDown={onGridKeyDown} className="grid grid-cols-7 gap-0.5">
            {Array.from({ length: leading }, (_, i) => (
              <div key={`pad-${i}`} />
            ))}
            {Array.from({ length: total }, (_, i) => {
              const date = addDays(first, i);
              const selected = date === value;
              return (
                <button
                  key={date}
                  type="button"
                  data-date={date}
                  tabIndex={date === focused ? 0 : -1}
                  onClick={() => pick(date)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      pick(date);
                    }
                  }}
                  aria-label={formatDate(date)}
                  aria-pressed={selected}
                  className={`h-8 rounded-lg text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-gray-900/30 ${
                    selected
                      ? "bg-gray-900 text-white"
                      : date === today
                        ? "border border-gray-900 text-gray-900 hover:bg-gold-600"
                        : "text-gray-700 hover:bg-gold-600"
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>

          <div className="flex justify-between mt-2 pt-2 border-t border-pink-100">
            <button
              type="button"
              onClick={() => pick(today)}
              className="text-xs font-display font-semibold text-gray-700 px-2 py-1 rounded-full hover:bg-gold-600"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-display font-semibold text-gray-500 px-2 py-1 rounded-full hover:bg-gold-600"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Same day in the next/previous month, clamped (31 Jan + 1 month -> 28/29 Feb).
function shiftMonth(iso: ISODate, delta: number): ISODate {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + delta, 1));
  const ty = target.getUTCFullYear();
  const tm = target.getUTCMonth();
  return `${ty}-${String(tm + 1).padStart(2, "0")}-${String(Math.min(d, daysInMonth(ty, tm))).padStart(2, "0")}`;
}
