"use client";

import { useMemo, useState } from "react";
import { Ban, BedDouble, LogIn, LogOut, Sparkles } from "lucide-react";
import type { Booking, Cleaner, CleaningJob, SchedulerProperty } from "@/lib/cleaning/types";
import { addDays, daysBetween, formatDate, formatTime, weekdayMondayFirst } from "@/lib/cleaning/dates";
import { TONE_CLASS, TONE_DOT, jobStatus } from "./JobDetails";
import { BLOCKED_BG, PROPERTY_COLOURS, WEEKDAY, firstName, nightsLabel, nightsOf, short, type PropertyColour } from "./calendarShared";

// The Calendar's Month view: a normal month calendar, Monday to Sunday.
// Each stay is a bar from check-in afternoon to checkout morning (wrapping
// onto the next week), host-blocked days are striped, and each clean is a
// chip on its day. Tap a day for everything on it. Phones get the same
// grid with dots, and the chosen day listed underneath.

const MAX_LANES = 3; // stay bars per week row before "+N more"
const MAX_CLEANS = 2; // clean chips per day before "+N more"

type Props = {
  days: string[]; // the month
  properties: SchedulerProperty[]; // shown (the switcher)
  allProperties: SchedulerProperty[]; // for colours
  stays: Record<string, Booking[]>;
  jobs: CleaningJob[]; // not cancelled
  cleaners: Record<string, Cleaner>;
  today: string;
  onOpenJob: (job: CleaningJob) => void;
  onOpenStay: (property: SchedulerProperty, stay: Booking) => void;
  onOpenDay: (date: string) => void;
};

type Segment = { property: SchedulerProperty; stay: Booking; start: number; end: number; lane: number }; // grid lines (half-days)

export function colourOf(allProperties: SchedulerProperty[], propertyId: string): PropertyColour {
  const i = Math.max(0, allProperties.findIndex((p) => p.id === propertyId));
  return PROPERTY_COLOURS[i % PROPERTY_COLOURS.length];
}

// Monday on or before the 1st to Sunday on or after the last day.
function weeksOf(days: string[]): string[][] {
  const first = addDays(days[0], -weekdayMondayFirst(days[0]));
  const last = days[days.length - 1];
  const weeks: string[][] = [];
  for (let monday = first; monday <= last; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
  }
  return weeks;
}

// A night is blocked if a host block covers it (start <= day < end).
const blockedOn = (stays: Booking[], d: string) => stays.some((b) => b.kind === "blocked" && b.start <= d && d < b.end);

export default function MonthCalendar(props: Props) {
  const { days, properties, allProperties, today } = props;
  const weeks = useMemo(() => weeksOf(days), [days]);
  const many = properties.length > 1;
  const inMonth = (d: string) => d >= days[0] && d <= days[days.length - 1];
  // Phones: the chosen day (today if it's this month, else the 1st).
  const [picked, setPicked] = useState(inMonth(today) ? today : days[0]);

  return (
    <div data-month-calendar>
      {many && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-700" aria-label="Property colours">
          {properties.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1.5">
              <span className={`w-3 h-3 rounded-full ${colourOf(allProperties, p.id).dot}`} aria-hidden /> {p.name}
            </span>
          ))}
        </div>
      )}

      {/* md and up: the month grid with bars */}
      <div className="hidden md:block rounded-2xl border border-gray-200 bg-white overflow-hidden">
        <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50/60">
          {WEEKDAY.map((w) => (
            <div key={w} className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              {w}
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <WeekRow key={week[0]} week={week} inMonth={inMonth} many={many} {...props} />
        ))}
      </div>

      {/* Phones: the grid with dots, and the chosen day underneath */}
      <div className="md:hidden">
        <div className="rounded-2xl border border-gray-200 bg-white p-2">
          <div className="grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-gray-500 pb-1">
            {WEEKDAY.map((w) => (
              <div key={w}>{w.slice(0, 1)}</div>
            ))}
          </div>
          {weeks.map((week) => (
            <div key={week[0]} className="grid grid-cols-7">
              {week.map((d) => (
                <PhoneDay key={d} date={d} picked={picked === d} onPick={() => setPicked(d)} inMonth={inMonth(d)} {...props} />
              ))}
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-4" data-day-details={picked}>
          <p className="font-display font-bold text-gray-900 mb-3">
            {formatDate(picked)}
            {picked === today && <span className="ml-2 text-xs font-normal text-gray-600">Today</span>}
          </p>
          <DayDetails date={picked} {...props} />
        </div>
      </div>
    </div>
  );
}

function WeekRow({
  week,
  inMonth,
  many,
  properties,
  allProperties,
  stays,
  jobs,
  cleaners,
  today,
  onOpenJob,
  onOpenStay,
  onOpenDay,
}: Props & { week: string[]; inMonth: (d: string) => boolean; many: boolean }) {
  const from = week[0];
  const to = week[6];
  const index = (d: string) => daysBetween(from, d);

  // Each stay's piece in this week, as half-day grid lines: from midday
  // on check-in to midday on checkout, clipped to the week.
  const segments: Segment[] = [];
  const pieces = properties
    .flatMap((p) => (stays[p.id] ?? []).filter((b) => b.kind === "reserved" && b.start <= to && b.end > from).map((b) => ({ p, b })))
    .map(({ p, b }) => ({
      property: p,
      stay: b,
      start: b.start < from ? 1 : index(b.start) * 2 + 2,
      end: b.end > to ? 15 : index(b.end) * 2 + 2,
    }))
    .filter((x) => x.end > x.start)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const laneEnds: number[] = [];
  for (const piece of pieces) {
    let lane = laneEnds.findIndex((end) => end <= piece.start);
    if (lane < 0) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = piece.end;
    segments.push({ ...piece, lane });
  }
  const shownLanes = Math.max(1, Math.min(MAX_LANES, laneEnds.length));
  const hidden = segments.filter((s) => s.lane >= MAX_LANES);

  return (
    <div
      className="grid border-b border-gray-100 last:border-b-0"
      style={{
        gridTemplateColumns: "repeat(14, minmax(0, 1fr))",
        gridTemplateRows: `1.75rem repeat(${shownLanes}, 1.5rem) minmax(3.25rem, auto)`,
        rowGap: "0.2rem",
      }}
    >
      {/* The day squares (tap for the day) */}
      {week.map((d, i) => {
        const isToday = d === today;
        const blocked = properties.some((p) => blockedOn(stays[p.id] ?? [], d));
        return (
          <button
            key={d}
            type="button"
            data-calendar-date={d}
            onClick={() => onOpenDay(d)}
            aria-label={`${formatDate(d)}${isToday ? ", today" : ""}${blocked ? ", blocked" : ""}. Show the day`}
            style={{ gridColumn: `${i * 2 + 1} / span 2`, gridRow: "1 / -1" }}
            className={`relative min-h-[7.5rem] text-left border-gray-100 hover:bg-gray-50/80 focus-visible:z-20 ${i > 0 ? "border-l" : ""} ${
              isToday ? "bg-gold-600/70" : blocked ? BLOCKED_BG : !inMonth(d) ? "bg-gray-50" : ""
            }`}
          >
            <span
              className={`absolute top-1.5 left-2 text-xs font-display font-bold ${
                isToday ? "inline-flex items-center justify-center w-6 h-6 -mt-0.5 -ml-1 rounded-full bg-pink-400 text-white" : inMonth(d) ? "text-gray-900" : "text-gray-400"
              }`}
            >
              {Number(d.slice(8))}
            </span>
          </button>
        );
      })}

      {/* Stay bars */}
      {segments
        .filter((s) => s.lane < MAX_LANES)
        .map((s) => {
          const colour = colourOf(allProperties, s.property.id);
          const nights = nightsOf(s.stay);
          const label = `${many ? s.property.name : "Guest stay"} · ${nightsLabel(nights)}`;
          const startsHere = s.stay.start >= from;
          const endsHere = s.stay.end <= to;
          return (
            <button
              key={`${s.property.id}:${s.stay.uid}`}
              type="button"
              data-stay={s.stay.uid}
              data-past={s.stay.end < today ? "" : undefined}
              onClick={() => onOpenStay(s.property, s.stay)}
              style={{ gridColumn: `${s.start} / ${s.end}`, gridRow: s.lane + 2 }}
              aria-label={`${s.property.name}: guest stay ${short(s.stay.start)} to ${short(s.stay.end)}, ${nightsLabel(nights)}`}
              title={`${s.property.name}: ${short(s.stay.start)} – ${short(s.stay.end)} · ${nightsLabel(nights)}`}
              className={`relative z-10 min-w-0 px-1.5 border text-left text-[11px] font-semibold truncate hover:shadow-sm ${colour.bar} ${
                s.stay.end < today ? "opacity-60" : ""
              } ${startsHere ? "rounded-l-md ml-0.5" : "rounded-l-none border-l-0"} ${endsHere ? "rounded-r-md mr-0.5" : "rounded-r-none border-r-0"}`}
            >
              {label}
            </button>
          );
        })}

      {/* Cleans, and "+N more" */}
      {week.map((d, i) => {
        const dayJobs = jobs
          .filter((j) => j.date === d && properties.some((p) => p.id === j.propertyId))
          .sort((a, b) => a.time.localeCompare(b.time));
        const hiddenBars = hidden.filter((s) => s.start <= i * 2 + 2 && s.end >= i * 2 + 2).length;
        const more = Math.max(0, dayJobs.length - MAX_CLEANS) + hiddenBars;
        if (dayJobs.length === 0 && more === 0) return null;
        return (
          <div
            key={d}
            style={{ gridColumn: `${i * 2 + 1} / span 2`, gridRow: shownLanes + 2 }}
            className="relative z-10 min-w-0 px-1 pb-1 flex flex-col gap-0.5 self-start"
          >
            {dayJobs.slice(0, MAX_CLEANS).map((job) => {
              const status = jobStatus(job);
              const cleaner = job.cleanerId ? cleaners[job.cleanerId] : undefined;
              const property = properties.find((p) => p.id === job.propertyId);
              return (
                <button
                  key={job.id}
                  type="button"
                  data-calendar-job={job.id}
                  onClick={() => onOpenJob(job)}
                  aria-label={`Clean at ${property?.name ?? ""}, ${short(job.date)} ${formatTime(job.time)}, ${cleaner?.name ?? "no cleaner"}, ${status.label}`}
                  title={`${property?.name ?? ""} clean · ${formatTime(job.time)} · ${cleaner?.name ?? "No cleaner"} · ${status.label}`}
                  className={`w-full min-w-0 flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-tight hover:shadow-sm ${TONE_CLASS[status.tone]}`}
                >
                  <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden />
                  <span className="truncate">
                    {formatTime(job.time).replace(":00", "")} {cleaner ? firstName(cleaner.name) : "No cleaner"}
                  </span>
                </button>
              );
            })}
            {more > 0 && (
              <button
                type="button"
                onClick={() => onOpenDay(d)}
                data-more={d}
                className="text-left px-1.5 text-[10px] font-semibold text-gray-600 hover:text-gray-900 hover:underline"
              >
                +{more} more
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PhoneDay({
  date,
  picked,
  onPick,
  inMonth,
  properties,
  allProperties,
  stays,
  jobs,
  today,
}: Props & { date: string; picked: boolean; onPick: () => void; inMonth: boolean }) {
  // A dot per property with guests that night (or checking out that
  // morning), then one for the day's cleans in the most urgent status.
  const staying = properties.filter((p) =>
    (stays[p.id] ?? []).some((b) => b.kind === "reserved" && b.start <= date && date < b.end)
  );
  const dayJobs = jobs.filter((j) => j.date === date && properties.some((p) => p.id === j.propertyId));
  const order = ["red", "purple", "amber", "green", "grey"] as const;
  const cleanTone = dayJobs.length ? order.find((t) => dayJobs.some((j) => jobStatus(j).tone === t)) : undefined;
  const blocked = properties.some((p) => blockedOn(stays[p.id] ?? [], date));
  const isToday = date === today;
  return (
    <button
      type="button"
      onClick={onPick}
      data-calendar-date={date}
      aria-pressed={picked}
      aria-label={`${formatDate(date)}${isToday ? ", today" : ""}${staying.length ? `, ${staying.length} with guests` : ""}${dayJobs.length ? `, ${dayJobs.length} clean${dayJobs.length === 1 ? "" : "s"}` : ""}${blocked ? ", blocked" : ""}`}
      className={`h-14 flex flex-col items-center justify-start pt-1 gap-1 rounded-lg ${blocked && !isToday ? BLOCKED_BG : ""}`}
    >
      <span
        className={`w-7 h-7 flex items-center justify-center rounded-full text-sm font-display font-semibold ${
          picked ? "bg-gray-900 text-white" : isToday ? "bg-pink-400 text-white" : inMonth ? "text-gray-900" : "text-gray-300"
        }`}
      >
        {Number(date.slice(8))}
      </span>
      <span className="flex items-center gap-0.5 h-1.5">
        {staying.slice(0, 3).map((p) => (
          <span key={p.id} className={`w-1.5 h-1.5 rounded-full ${colourOf(allProperties, p.id).dot}`} aria-hidden />
        ))}
        {cleanTone && <span className={`w-1.5 h-1.5 rounded-sm ${TONE_DOT[cleanTone]}`} aria-hidden />}
      </span>
    </button>
  );
}

// Everything on one day: check-outs, cleans, check-ins, guests staying and
// blocked dates, per property. Used in the day panel and on phones.
export function DayDetails({
  date,
  properties,
  allProperties,
  stays,
  jobs,
  cleaners,
  onOpenJob,
  onOpenStay,
}: Pick<Props, "properties" | "allProperties" | "stays" | "jobs" | "cleaners" | "onOpenJob" | "onOpenStay"> & { date: string }) {
  const many = properties.length > 1;
  const groups = properties
    .map((p) => {
      const list = stays[p.id] ?? [];
      const out = list.filter((b) => b.kind === "reserved" && b.end === date);
      const into = list.filter((b) => b.kind === "reserved" && b.start === date);
      const staying = list.filter((b) => b.kind === "reserved" && b.start < date && date < b.end);
      const blocked = list.filter((b) => b.kind === "blocked" && b.start <= date && date < b.end);
      const cleans = jobs.filter((j) => j.propertyId === p.id && j.date === date).sort((a, b) => a.time.localeCompare(b.time));
      return { p, out, into, staying, blocked, cleans };
    })
    .filter((g) => g.out.length || g.into.length || g.staying.length || g.blocked.length || g.cleans.length);

  if (groups.length === 0) return <p className="text-sm text-gray-500">Nothing on this day.</p>;

  return (
    <div className="space-y-5">
      {groups.map(({ p, out, into, staying, blocked, cleans }) => (
        <section key={p.id} aria-label={p.name} data-day-property={p.id} className="space-y-2">
          {many && (
            <h4 className="flex items-center gap-2 text-sm font-display font-semibold text-gray-900">
              <span className={`w-2.5 h-2.5 rounded-full ${colourOf(allProperties, p.id).dot}`} aria-hidden /> {p.name}
            </h4>
          )}
          {out.map((b) => (
            <Line key={`out:${b.uid}`} icon={<LogOut size={15} />} onClick={() => onOpenStay(p, b)}>
              Check-out at {formatTime(p.checkoutTime)} <span className="text-gray-500">· {nightsLabel(nightsOf(b))} from {short(b.start)}</span>
            </Line>
          ))}
          {cleans.map((job) => {
            const status = jobStatus(job);
            const cleaner = job.cleanerId ? cleaners[job.cleanerId] : undefined;
            return (
              <button
                key={job.id}
                type="button"
                data-calendar-job={job.id}
                onClick={() => onOpenJob(job)}
                className={`w-full text-left rounded-xl border px-3 py-2.5 text-sm flex items-center gap-2 hover:shadow-sm ${TONE_CLASS[status.tone]}`}
              >
                <Sparkles size={15} className="shrink-0" />
                <span className="flex-1 min-w-0 truncate">
                  Clean {formatTime(job.time)} · {cleaner?.name ?? "No cleaner"}
                </span>
                <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold">
                  <span className={`w-1.5 h-1.5 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden /> {status.label}
                </span>
              </button>
            );
          })}
          {into.map((b) => (
            <Line key={`in:${b.uid}`} icon={<LogIn size={15} />} onClick={() => onOpenStay(p, b)}>
              Check-in at {formatTime(p.checkinTime)} <span className="text-gray-500">· {nightsLabel(nightsOf(b))}, until {short(b.end)}</span>
            </Line>
          ))}
          {staying.map((b) => (
            <Line key={`stay:${b.uid}`} icon={<BedDouble size={15} />} onClick={() => onOpenStay(p, b)}>
              Guests staying <span className="text-gray-500">· night {daysBetween(b.start, date) + 1} of {nightsOf(b)}, until {short(b.end)}</span>
            </Line>
          ))}
          {blocked.map((b) => (
            <Line key={`b:${b.uid}`} icon={<Ban size={15} />} onClick={() => onOpenStay(p, b)}>
              Blocked by you <span className="text-gray-500">· until {short(b.end)}</span>
            </Line>
          ))}
        </section>
      ))}
    </div>
  );
}

function Line({ icon, onClick, children }: { icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="w-full text-left flex items-start gap-2.5 min-h-9 py-1 text-sm text-gray-800 hover:text-gray-900">
      <span className="shrink-0 mt-0.5 text-gray-500">{icon}</span>
      <span className="flex-1 min-w-0">{children}</span>
    </button>
  );
}
