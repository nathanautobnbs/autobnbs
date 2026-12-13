"use client";

import { useMemo, useState } from "react";
import { Ban, ChevronLeft, ChevronRight, LogIn, LogOut, Sparkles } from "lucide-react";
import type { Booking, Cleaner, CleaningJob, SchedulerProperty } from "@/lib/cleaning/types";
import { addDays, daysBetween, daysInMonth, formatMonthYear, formatTime, monthStart, weekdayMondayFirst } from "@/lib/cleaning/dates";
import { TONE_CLASS, TONE_DOT, jobStatus, type Tone } from "./JobDetails";

// The Calendar tab: each property's stays (from the Airbnb calendar and the
// booking history) as bars from check-in to checkout, host-blocked dates
// greyed, and each clean on its day coloured by the cleaner's status.
// Month (the default) or Week; on phones, a list by day.

export type CalendarMode = "month" | "week";

// Host-blocked dates: grey stripes.
const BLOCKED_BG = "bg-[repeating-linear-gradient(135deg,#f3f4f6_0,#f3f4f6_4px,#e5e7eb_4px,#e5e7eb_8px)]";

const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTH[Number(iso.slice(5, 7)) - 1]}`;
const firstName = (name: string) => name.trim().split(/\s+/)[0];
export const nightsOf = (b: Booking) => daysBetween(b.start, b.end);
export const nightsLabel = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;

// The calendar's three cleaner statuses (plus done/cancelled in grey).
const CALENDAR_LEGEND: [Tone, string][] = [
  ["green", "Confirmed"],
  ["amber", "Waiting on the cleaner"],
  ["red", "No cleaner (or can't make it)"],
  ["grey", "Done"],
];

function rangeFor(mode: CalendarMode, today: string, offset: number): string[] {
  if (mode === "week") {
    const monday = addDays(today, -weekdayMondayFirst(today) + offset * 7);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1 + offset;
  const year = y + Math.floor(m / 12);
  const month = ((m % 12) + 12) % 12;
  const first = monthStart(year, month);
  return Array.from({ length: daysInMonth(year, month) }, (_, i) => addDays(first, i));
}

// Stays (and blocks) that touch the range, each on the first lane where it
// doesn't overlap another, so a double booking shows as two rows.
function lanesFor(stays: Booking[], from: string, to: string): Booking[][] {
  const lanes: Booking[][] = [];
  for (const b of stays.filter((s) => s.start <= to && s.end >= from).sort((a, b) => a.start.localeCompare(b.start))) {
    const lane = lanes.find((l) => l[l.length - 1].end <= b.start);
    if (lane) lane.push(b);
    else lanes.push([b]);
  }
  return lanes.length ? lanes : [[]];
}

export default function CalendarView({
  properties,
  stays,
  jobs,
  cleaners,
  today,
  onOpenJob,
  onOpenStay,
}: {
  properties: SchedulerProperty[];
  stays: Record<string, Booking[]>;
  jobs: CleaningJob[];
  cleaners: Record<string, Cleaner>;
  today: string;
  onOpenJob: (job: CleaningJob) => void;
  onOpenStay: (property: SchedulerProperty, stay: Booking) => void;
}) {
  const [mode, setMode] = useState<CalendarMode>("month");
  const [offset, setOffset] = useState(0);
  const days = useMemo(() => rangeFor(mode, today, offset), [mode, today, offset]);
  const from = days[0];
  const to = days[days.length - 1];
  const liveJobs = useMemo(() => jobs.filter((j) => j.status !== "cancelled" && j.date >= from && j.date <= to), [jobs, from, to]);

  const label =
    mode === "month"
      ? formatMonthYear(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1)
      : `${short(from)} – ${short(to)} ${to.slice(0, 4)}`;
  const navButton = "w-10 h-10 flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100";
  const setModeKeepingDate = (next: CalendarMode) => {
    setMode(next);
    setOffset(0);
  };

  return (
    <div className="space-y-4" data-calendar={mode}>
      {/* Range and Week | Month */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full border border-gray-200 bg-white">
            <button type="button" onClick={() => setOffset((o) => o - 1)} className={navButton} aria-label={mode === "month" ? "Previous month" : "Previous week"}>
              <ChevronLeft size={18} />
            </button>
            <span className="min-w-[9rem] text-center text-sm font-display font-semibold text-gray-900" aria-live="polite">
              {label}
            </span>
            <button type="button" onClick={() => setOffset((o) => o + 1)} className={navButton} aria-label={mode === "month" ? "Next month" : "Next week"}>
              <ChevronRight size={18} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setOffset(0)}
            disabled={offset === 0}
            className="min-h-10 px-4 rounded-full border border-gray-200 bg-white text-sm font-display font-semibold text-gray-900 hover:bg-gray-50 disabled:opacity-40"
          >
            Today
          </button>
        </div>
        <div role="group" aria-label="Calendar view" className="inline-flex rounded-full border border-gray-200 bg-white p-1">
          {(["week", "month"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModeKeepingDate(m)}
              aria-pressed={mode === m}
              className={`min-h-9 px-4 rounded-full text-sm font-display font-semibold ${mode === m ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
            >
              {m === "week" ? "Week" : "Month"}
            </button>
          ))}
        </div>
      </div>

      {properties.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
          No properties yet. Add one on the Properties page, with its Airbnb iCal link, to see its stays here.
        </div>
      ) : (
        <>
          {/* md and up: a row per property, a column per day */}
          <div className="hidden md:block rounded-2xl border border-gray-200 bg-white overflow-x-auto">
            <div className={mode === "month" ? "min-w-[60rem]" : ""}>
              <Grid days={days} today={today} mode={mode} header />
              {properties.map((p) => (
                <PropertyRow
                  key={p.id}
                  property={p}
                  stays={stays[p.id] ?? []}
                  jobs={liveJobs.filter((j) => j.propertyId === p.id)}
                  days={days}
                  today={today}
                  mode={mode}
                  cleaners={cleaners}
                  onOpenJob={onOpenJob}
                  onOpenStay={onOpenStay}
                />
              ))}
            </div>
          </div>

          {/* Phones: a list by day */}
          <DayList
            properties={properties}
            stays={stays}
            jobs={liveJobs}
            days={days}
            today={today}
            cleaners={cleaners}
            onOpenJob={onOpenJob}
            onOpenStay={onOpenStay}
          />
        </>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-5 h-3 rounded bg-sky-100 border border-sky-300" aria-hidden /> Guest stay (nights)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className={`w-5 h-3 rounded ${BLOCKED_BG} border border-gray-300`} aria-hidden /> Blocked by you
        </span>
        {CALENDAR_LEGEND.map(([tone, text]) => (
          <span key={tone} className="inline-flex items-center gap-1.5">
            <span className={`w-3 h-3 rounded border ${TONE_CLASS[tone]}`} aria-hidden /> {text}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-gold-600 border border-pink-200" aria-hidden /> Today
        </span>
      </div>
    </div>
  );
}

// The day columns as a grid of half-days, so a stay's bar can start at
// midday on check-in and end at midday on checkout (back-to-back stays
// meet on the turnover day).
const gridStyle = (n: number) => ({ gridTemplateColumns: `repeat(${n * 2}, minmax(0, 1fr))` });
const NAME_COL = "w-40 lg:w-48 shrink-0";

function Grid({ days, today, mode, header }: { days: string[]; today: string; mode: CalendarMode; header?: boolean }) {
  return (
    <div className="flex border-b border-gray-200 bg-gray-50/60">
      <div className={`${NAME_COL} px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 border-r border-gray-100`}>
        {header ? "Property" : ""}
      </div>
      <div className="grid flex-1 min-w-0" style={gridStyle(days.length)}>
        {days.map((d, i) => {
          const weekday = weekdayMondayFirst(d);
          const isToday = d === today;
          return (
            <div
              key={d}
              style={{ gridColumn: `${i * 2 + 1} / span 2` }}
              className={`py-1.5 text-center leading-tight ${isToday ? "bg-gold-600 text-gray-900" : weekday >= 5 ? "text-gray-700" : "text-gray-500"}`}
            >
              <span className="block text-[10px] font-semibold uppercase">{mode === "month" ? WEEKDAY[weekday].slice(0, 1) : WEEKDAY[weekday]}</span>
              <span className="block text-xs font-display font-bold">{Number(d.slice(8))}</span>
              {isToday && <span className="sr-only">(today)</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PropertyRow({
  property,
  stays,
  jobs,
  days,
  today,
  mode,
  cleaners,
  onOpenJob,
  onOpenStay,
}: {
  property: SchedulerProperty;
  stays: Booking[];
  jobs: CleaningJob[];
  days: string[];
  today: string;
  mode: CalendarMode;
  cleaners: Record<string, Cleaner>;
  onOpenJob: (job: CleaningJob) => void;
  onOpenStay: (property: SchedulerProperty, stay: Booking) => void;
}) {
  const from = days[0];
  const to = days[days.length - 1];
  const lanes = lanesFor(stays, from, to);
  const index = (d: string) => daysBetween(from, d);
  const rows = lanes.length + 1; // the stay lanes, then the cleans

  return (
    <section aria-label={property.name} data-calendar-property={property.id} className="flex border-b border-gray-100 last:border-b-0">
      <div className={`${NAME_COL} px-3 py-3 border-r border-gray-100 text-sm font-display font-semibold text-gray-900 leading-snug`}>
        {property.name}
      </div>
      <div
        className="grid flex-1 min-w-0 py-1.5"
        style={{ ...gridStyle(days.length), gridTemplateRows: `repeat(${lanes.length}, 1.75rem) ${mode === "week" ? "3rem" : "1.75rem"}`, rowGap: "0.25rem" }}
      >
        {/* Day backgrounds: today and weekends */}
        {days.map((d, i) => (
          <div
            key={d}
            aria-hidden
            style={{ gridColumn: `${i * 2 + 1} / span 2`, gridRow: `1 / ${rows + 1}` }}
            className={`${d === today ? "bg-gold-600/60" : weekdayMondayFirst(d) >= 5 ? "bg-gray-50" : ""} ${i > 0 ? "border-l border-gray-100" : ""} -my-1.5`}
          />
        ))}

        {lanes.map((lane, li) =>
          lane.map((b) => {
            // Midday check-in to midday checkout, clipped to the range.
            const startLine = b.start < from ? 1 : index(b.start) * 2 + 2;
            const endLine = b.end > to ? days.length * 2 + 1 : index(b.end) * 2 + 2;
            const nights = nightsOf(b);
            const blocked = b.kind === "blocked";
            // Short ("2n") when the bar is narrow on screen: a short stay, or one cut off by the month's edge.
            const shown = (endLine - startLine) / 2;
            const text = blocked ? "Blocked" : mode === "month" && shown < 3 ? `${nights}n` : nightsLabel(nights);
            const what = blocked ? "Blocked" : "Stay";
            return (
              <button
                key={b.uid}
                type="button"
                data-stay={b.uid}
                data-past={b.end < today ? "" : undefined}
                onClick={() => onOpenStay(property, b)}
                style={{ gridColumn: `${startLine} / ${endLine}`, gridRow: li + 1 }}
                aria-label={`${what} at ${property.name}, ${short(b.start)} to ${short(b.end)}${blocked ? "" : `, ${nightsLabel(nights)}`}`}
                title={`${what}: ${short(b.start)} – ${short(b.end)}${blocked ? "" : ` · ${nightsLabel(nights)}`}`}
                className={`relative z-10 min-w-0 mx-px px-1.5 rounded-md border text-left text-[11px] font-semibold truncate hover:shadow-sm ${
                  blocked
                    ? `${BLOCKED_BG} border-gray-300 text-gray-500`
                    : b.end <= today
                      ? "bg-sky-50 border-sky-200 text-sky-800/80"
                      : "bg-sky-100 border-sky-300 text-sky-950"
                } ${b.start < from ? "rounded-l-none border-l-0" : ""} ${b.end > to ? "rounded-r-none border-r-0" : ""}`}
              >
                {text}
              </button>
            );
          })
        )}

        {/* Cleans on their day */}
        {days.map((d, i) => {
          const dayJobs = jobs.filter((j) => j.date === d).sort((a, b) => a.time.localeCompare(b.time));
          if (dayJobs.length === 0) return null;
          return (
            <div key={d} style={{ gridColumn: `${i * 2 + 1} / span 2`, gridRow: rows }} className="relative z-10 min-w-0 flex flex-col gap-0.5 px-px">
              {dayJobs.map((job) => (
                <CleanChip key={job.id} job={job} cleaners={cleaners} mode={mode} property={property} onOpen={onOpenJob} />
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CleanChip({
  job,
  cleaners,
  mode,
  property,
  onOpen,
}: {
  job: CleaningJob;
  cleaners: Record<string, Cleaner>;
  mode: CalendarMode;
  property: SchedulerProperty;
  onOpen: (job: CleaningJob) => void;
}) {
  const status = jobStatus(job);
  const cleaner = job.cleanerId ? cleaners[job.cleanerId] : undefined;
  return (
    <button
      type="button"
      data-calendar-job={job.id}
      onClick={() => onOpen(job)}
      aria-label={`Clean at ${property.name}, ${short(job.date)} ${formatTime(job.time)}, ${cleaner?.name ?? "no cleaner"}, ${status.label}`}
      title={`Clean ${formatTime(job.time)} · ${cleaner?.name ?? "No cleaner"} · ${status.label}`}
      className={`w-full min-w-0 rounded-md border px-1 text-[10px] font-semibold leading-tight truncate hover:shadow-sm ${TONE_CLASS[status.tone]} ${
        mode === "week" ? "py-1 text-left" : "h-full flex items-center justify-center"
      }`}
    >
      {mode === "week" ? (
        <>
          <span className="flex items-center gap-1">
            <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden />
            {formatTime(job.time)}
          </span>
          <span className="block truncate font-normal">{cleaner ? firstName(cleaner.name) : "No cleaner"}</span>
        </>
      ) : (
        <span className={`w-2 h-2 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden />
      )}
    </button>
  );
}

// Phones: each day that has something on, with check-ins, checkouts,
// blocked dates and cleans.
function DayList({
  properties,
  stays,
  jobs,
  days,
  today,
  cleaners,
  onOpenJob,
  onOpenStay,
}: {
  properties: SchedulerProperty[];
  stays: Record<string, Booking[]>;
  jobs: CleaningJob[];
  days: string[];
  today: string;
  cleaners: Record<string, Cleaner>;
  onOpenJob: (job: CleaningJob) => void;
  onOpenStay: (property: SchedulerProperty, stay: Booking) => void;
}) {
  const many = properties.length > 1;
  const byId = Object.fromEntries(properties.map((p) => [p.id, p]));
  const entries = days.map((d) => {
    const items: { key: string; node: React.ReactNode }[] = [];
    for (const p of properties) {
      for (const b of stays[p.id] ?? []) {
        const nights = nightsOf(b);
        const where = many ? ` · ${p.name}` : "";
        if (b.kind === "blocked" && b.start === d) {
          items.push({ key: `b:${b.uid}`, node: <Row icon={<Ban size={14} />} tone="text-gray-500" text={`Blocked until ${short(b.end)}${where}`} onClick={() => onOpenStay(p, b)} /> });
        } else if (b.kind === "reserved" && b.start === d) {
          items.push({ key: `in:${b.uid}`, node: <Row icon={<LogIn size={14} />} tone="text-sky-800" text={`Check-in, ${nightsLabel(nights)} (until ${short(b.end)})${where}`} onClick={() => onOpenStay(p, b)} /> });
        } else if (b.kind === "reserved" && b.end === d) {
          items.push({ key: `out:${b.uid}`, node: <Row icon={<LogOut size={14} />} tone="text-sky-800" text={`Checkout${where}`} onClick={() => onOpenStay(p, b)} /> });
        }
      }
    }
    for (const job of jobs.filter((j) => j.date === d).sort((a, b) => a.time.localeCompare(b.time))) {
      const status = jobStatus(job);
      const cleaner = job.cleanerId ? cleaners[job.cleanerId] : undefined;
      items.push({
        key: `job:${job.id}`,
        node: (
          <button
            type="button"
            data-calendar-job={job.id}
            onClick={() => onOpenJob(job)}
            className={`w-full text-left rounded-lg border px-3 py-2 text-sm flex items-center gap-2 ${TONE_CLASS[status.tone]}`}
          >
            <Sparkles size={14} className="shrink-0" />
            <span className="flex-1 min-w-0 truncate">
              Clean {formatTime(job.time)} · {cleaner ? firstName(cleaner.name) : "No cleaner"}
              {many && byId[job.propertyId] ? ` · ${byId[job.propertyId].name}` : ""}
            </span>
            <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold">
              <span className={`w-1.5 h-1.5 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden /> {status.label}
            </span>
          </button>
        ),
      });
    }
    return { date: d, items };
  });
  const busy = entries.filter((e) => e.items.length > 0);

  return (
    <div className="md:hidden rounded-2xl border border-gray-200 bg-white px-4">
      {busy.length === 0 ? (
        <p className="text-sm text-gray-500 py-4">No stays or cleans in this period.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {busy.map((e) => (
            <li key={e.date} data-calendar-day={e.date} className={`py-3 ${e.date === today ? "-mx-4 px-4 bg-gold-600/50" : ""}`}>
              <p className="text-sm font-semibold text-gray-900 mb-1.5">
                {WEEKDAY[weekdayMondayFirst(e.date)]} {short(e.date)}
                {e.date === today && <span className="ml-1.5 text-xs font-normal text-gray-600">Today</span>}
              </p>
              <div className="space-y-1.5">
                {e.items.map((i) => (
                  <div key={i.key}>{i.node}</div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ icon, tone, text, onClick }: { icon: React.ReactNode; tone: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`w-full text-left flex items-center gap-2 min-h-9 text-sm ${tone}`}>
      <span className="shrink-0">{icon}</span>
      <span className="flex-1 min-w-0">{text}</span>
    </button>
  );
}
