"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  List,
  Loader2,
  MessageCircle,
  Pencil,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  Cleaner,
  CleanerResponse,
  CleaningJob,
  JobStatus,
  ManualJob,
  SchedulerProperty,
  Stay,
  UnreadSummary,
} from "@/lib/cleaning/types";
import {
  addDays,
  daysBetween,
  daysInMonth,
  formatDate,
  formatDateTime,
  formatMonthYear,
  formatTime,
  monthStart,
  todayISO,
  weekdayMondayFirst,
} from "@/lib/cleaning/dates";
import ManualJobForm from "./ManualJobForm";
import { useCleanerResponses } from "./useCleanerResponses";
import { iconButton, secondaryButton, smallButton, sectionHeading } from "./ui";

const UPCOMING_DAYS = 30;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type SendState = { status: "sending" | "error"; error?: string };

type JobActions = {
  properties: Record<string, SchedulerProperty>;
  cleaners: Record<string, Cleaner>;
  statuses: Record<string, JobStatus>;
  responses: Record<string, CleanerResponse>; // latest cleaner response by job id
  unread: Record<string, UnreadSummary>; // unread cleaner messages by job id
  onMessage: (job: CleaningJob) => void; // opens the chat
  send: Record<string, SendState>;
  hostReady: boolean; // host details filled in, so jobs can be sent
  onToggleDone: (job: CleaningJob) => void;
  onSend: (job: CleaningJob) => void;
  onEdit: (job: CleaningJob) => void;
  onDelete: (job: CleaningJob) => Promise<void>;
};

function turnoverLabel(job: CleaningJob): string {
  if (job.turnoverDays === null) return "Open";
  if (job.sameDay) return "Same day";
  return `${job.turnoverDays} day${job.turnoverDays === 1 ? "" : "s"}`;
}

export default function JobsPanel({
  jobs,
  stays,
  manualJobs,
  onSaveManual,
  onDeleteManual,
  onSaveAndSendManual,
  ...actions
}: {
  jobs: CleaningJob[];
  stays: Stay[];
  manualJobs: ManualJob[];
  onSaveManual: (job: ManualJob) => Promise<void>;
  onDeleteManual: (id: string) => Promise<void>;
  onSaveAndSendManual: (job: ManualJob) => Promise<boolean>;
} & Omit<JobActions, "onEdit" | "onDelete" | "responses">) {
  const [view, setView] = useState<"list" | "calendar">("list");
  // null = closed, "new" = scheduling, otherwise the job being edited.
  const [editing, setEditing] = useState<ManualJob | "new" | null>(null);
  const formAnchor = useRef<HTMLDivElement>(null);
  const today = todayISO();
  const propertyList = Object.values(actions.properties);

  const upcoming = useMemo(() => {
    const until = addDays(today, UPCOMING_DAYS);
    return jobs.filter((j) => j.date >= today && j.date <= until);
  }, [jobs, today]);
  const sameDayCount = upcoming.filter((j) => j.sameDay).length;

  // The calendar's month lives here so the panel knows which jobs are on screen.
  const [cursor, setCursor] = useState(() => {
    const [y, m] = today.split("-").map(Number);
    return { year: y, month: m - 1 };
  });

  // Only jobs on screen that have been emailed can have a response.
  const visibleSentIds = useMemo(() => {
    const monthPrefix = monthStart(cursor.year, cursor.month).slice(0, 7);
    const visible = view === "list" ? upcoming : jobs.filter((j) => j.date.startsWith(monthPrefix));
    return visible.filter((j) => actions.statuses[j.id]?.sentAt).map((j) => j.id);
  }, [view, upcoming, jobs, cursor, actions.statuses]);
  const { responses, notConfigured } = useCleanerResponses(visibleSentIds);

  const openForm = (target: ManualJob | "new") => {
    setEditing(target);
    requestAnimationFrame(() => formAnchor.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  const rowActions: JobActions = {
    ...actions,
    responses,
    onEdit: (job) => {
      const manual = manualJobs.find((m) => m.id === job.manualJobId);
      if (manual) openForm(manual);
    },
    onDelete: async (job) => {
      if (!job.manualJobId) return;
      if (editing !== "new" && editing?.id === job.manualJobId) setEditing(null);
      await onDeleteManual(job.manualJobId);
    },
  };

  return (
    <div className="glass-card rounded-2xl p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h3 className={sectionHeading}>Cleaning jobs</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            {upcoming.length} in the next {UPCOMING_DAYS} days
            {sameDayCount > 0 && <span className="text-red-700 font-semibold"> · {sameDayCount} same-day</span>}
          </p>
          {notConfigured && (
            <p className="text-xs text-gray-400 mt-0.5">Cleaner responses aren&apos;t connected yet (Supabase keys missing).</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => openForm("new")}
            disabled={propertyList.length === 0 || editing !== null}
            title={propertyList.length === 0 ? "Add a property first" : undefined}
            className={secondaryButton}
          >
            <CalendarPlus size={15} /> Schedule a clean
          </button>
          <div className="inline-flex rounded-full bg-gray-900/8 p-1">
            {(
              [
                ["list", List, "List"],
                ["calendar", CalendarDays, "Calendar"],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                onClick={() => setView(id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-display font-semibold transition-colors ${
                  view === id ? "bg-gray-900 text-white" : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={formAnchor} className="scroll-mt-28">
        {editing && (
          <ManualJobForm
            key={editing === "new" ? "new" : editing.id}
            initial={editing === "new" ? null : editing}
            properties={propertyList}
            cleaners={Object.values(actions.cleaners)}
            hostReady={actions.hostReady}
            onSave={async (job) => {
              await onSaveManual(job);
              setEditing(null);
            }}
            onSaveAndSend={async (job) => {
              if (await onSaveAndSendManual(job)) setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </div>

      {view === "list" ? (
        upcoming.length === 0 ? (
          <div className="text-center py-10 text-gray-500 text-sm">
            <Sparkles size={24} className="mx-auto mb-2 text-gray-400" />
            No cleans in the next {UPCOMING_DAYS} days. Sync a property&apos;s iCal link, or schedule a clean yourself.
          </div>
        ) : (
          <div className="space-y-3">
            {upcoming.map((job) => (
              <JobRow key={job.id} job={job} {...rowActions} />
            ))}
          </div>
        )
      ) : (
        <MonthCalendar jobs={jobs} stays={stays} today={today} cursor={cursor} setCursor={setCursor} {...rowActions} />
      )}
    </div>
  );
}

const tagClass = "text-[10px] font-display font-bold uppercase tracking-wide px-2 py-0.5 rounded-full";

function JobRow({
  job,
  properties,
  cleaners,
  statuses,
  send,
  hostReady,
  responses,
  unread,
  onMessage,
  onToggleDone,
  onSend,
  onEdit,
  onDelete,
}: { job: CleaningJob } & JobActions) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const property = properties[job.propertyId];
  const cleaner = job.cleanerId ? cleaners[job.cleanerId] : undefined;
  const status = statuses[job.id];
  const sending = send[job.id];
  const done = status?.done ?? false;
  const response = responses[job.id];
  const unreadCount = unread[job.id]?.count ?? 0;
  const manual = job.source === "manual";
  const noCleanerHint = manual
    ? "Edit this clean to assign a cleaner"
    : "Assign a default cleaner to this property first";

  return (
    <div
      className={`rounded-xl border px-4 py-3.5 transition-opacity ${
        job.sameDay && !done ? "bg-red-50 border-red-200" : "bg-white border-pink-200"
      } ${done ? "opacity-60" : ""}`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className={`font-semibold text-sm text-gray-900 ${done ? "line-through" : ""}`}>{property?.name}</p>
            {manual && <span className={`${tagClass} border border-gray-900/30 text-gray-700`}>Manual</span>}
            {job.sameDay && (
              <span className={`${tagClass} inline-flex items-center gap-1 bg-red-600 text-white`}>
                <AlertTriangle size={10} /> Same-day turnover
              </span>
            )}
            {done && <span className={`${tagClass} bg-gray-900 text-white`}>Done</span>}
            {response && (
              <span
                className={`${tagClass} inline-flex items-center gap-1 ${
                  response.action === "confirm" ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
                }`}
                title={`${response.cleanerName}, ${formatDateTime(response.respondedAt)}`}
              >
                {response.action === "confirm" ? <Check size={10} /> : <X size={10} />}
                {response.action === "confirm" ? "Confirmed" : "Can't make it"}
              </span>
            )}
          </div>
          <dl className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-xs">
            <div>
              <dt className="text-gray-500">{manual ? "Clean on" : "Checkout"}</dt>
              <dd className="text-gray-900 font-medium">{formatDate(job.date)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Next check-in</dt>
              <dd className="text-gray-900 font-medium">{job.nextCheckIn ? formatDate(job.nextCheckIn) : "None booked"}</dd>
            </div>
            {manual ? (
              <div>
                <dt className="text-gray-500">Time</dt>
                <dd className="text-gray-900 font-medium">{job.time ? formatTime(job.time) : "Any time"}</dd>
              </div>
            ) : (
              <div>
                <dt className="text-gray-500">Turnover window</dt>
                <dd className={`font-medium ${job.sameDay ? "text-red-700" : "text-gray-900"}`}>{turnoverLabel(job)}</dd>
              </div>
            )}
            <div>
              <dt className="text-gray-500">Cleaner</dt>
              <dd className={cleaner ? "text-gray-900 font-medium" : "text-gray-400"}>{cleaner?.name ?? "Not assigned"}</dd>
            </div>
          </dl>
          {job.note && <p className="mt-1.5 text-xs text-gray-700">Note: {job.note}</p>}
          {response && (
            <p
              className={`mt-1.5 text-xs whitespace-pre-line ${
                response.action === "confirm" ? "text-emerald-800" : "text-red-800"
              }`}
            >
              {response.action === "confirm"
                ? response.message
                  ? `${response.cleanerName}: ${response.message}`
                  : `${response.cleanerName} confirmed ${formatDateTime(response.respondedAt)}`
                : `Reason: ${response.message || "none given"} (${response.cleanerName}, ${formatDateTime(response.respondedAt)})`}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <button
            onClick={() => onToggleDone(job)}
            className={`${smallButton} ${
              done ? "bg-gray-900/8 text-gray-700 hover:bg-gray-900/15" : "bg-gray-900 text-white hover:bg-gray-800"
            }`}
          >
            <Check size={13} /> {done ? "Undo" : "Mark done"}
          </button>
          <button
            onClick={() => onSend(job)}
            disabled={!cleaner || !property?.address || !hostReady || sending?.status === "sending"}
            title={
              !cleaner
                ? noCleanerHint
                : !property?.address
                  ? "Add this property's street address first"
                  : !hostReady
                    ? "Add your details under Your details first"
                    : `Email ${cleaner.email}`
            }
            className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}
          >
            {sending?.status === "sending" ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            {status?.sentAt ? "Resend" : "Send to cleaner"}
          </button>
          <button
            onClick={() => onMessage(job)}
            disabled={!cleaner || !hostReady}
            title={
              !cleaner ? noCleanerHint : !hostReady ? "Add your details under Your details first" : `Chat with ${cleaner.name}`
            }
            className={`${smallButton} relative ${
              unreadCount > 0
                ? "bg-red-600 text-white hover:bg-red-700"
                : "bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15"
            }`}
          >
            <MessageCircle size={13} /> Message
            {unreadCount > 0 && (
              <span className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-red-700 text-[10px] font-bold flex items-center justify-center">
                {unreadCount}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </button>
          {manual &&
            (confirmDelete ? (
              <>
                <button
                  onClick={() => onDelete(job).catch(() => setConfirmDelete(false))}
                  className={`${smallButton} bg-red-600 text-white hover:bg-red-700`}
                >
                  Delete
                </button>
                <button onClick={() => setConfirmDelete(false)} className={`${smallButton} text-gray-600 hover:bg-gold-600`}>
                  Keep
                </button>
              </>
            ) : (
              <span className="flex">
                <button onClick={() => onEdit(job)} className={iconButton} aria-label="Edit this clean">
                  <Pencil size={14} />
                </button>
                <button onClick={() => setConfirmDelete(true)} className={iconButton} aria-label="Delete this clean">
                  <Trash2 size={14} />
                </button>
              </span>
            ))}
        </div>
      </div>

      {sending?.status === "error" ? (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-red-700">
          <AlertTriangle size={13} className="shrink-0 mt-px" /> {sending.error}
        </p>
      ) : status?.sentAt ? (
        <p className="mt-2 text-xs text-gray-500">
          Sent to {cleaner?.name ?? "cleaner"}{" "}
          {formatDateTime(status.sentAt)}
        </p>
      ) : null}
      {/* Why sending is blocked, shown even if the job was sent before. */}
      {!cleaner ? (
        <p className="mt-2 text-xs text-gray-500">{noCleanerHint} to send the job.</p>
      ) : !property?.address ? (
        <p className="mt-2 text-xs text-gray-500">Add this property&apos;s street address to send the job.</p>
      ) : !hostReady ? (
        <p className="mt-2 text-xs text-gray-500">Add your name, email and phone under Your details to send the job.</p>
      ) : null}
    </div>
  );
}

// Stay bars run from midday of check-in to midday of checkout, so the
// grid behind them has two columns per day. That lets a same-day
// turnover's outgoing and incoming stays share a lane without overlapping.
const BAR_PX = 16;
const LANE_PX = 18;
const STAY_COLOURS = [
  "bg-pink-200/80 text-pink-950",
  "bg-sky-100 text-sky-900",
  "bg-emerald-100 text-emerald-900",
  "bg-amber-100 text-amber-900",
  "bg-violet-100 text-violet-900",
  "bg-teal-100 text-teal-900",
];

type StaySegment = {
  stay: Stay;
  from: number; // half-day column, inclusive
  to: number; // half-day column, exclusive
  startsHere: boolean;
  endsHere: boolean;
  lane: number;
};

// Clips each stay to the in-month days of one week and stacks overlapping
// ones into lanes.
function weekSegments(week: string[], inMonth: (d: string) => boolean, stays: Stay[]) {
  const lo = week.findIndex(inMonth);
  const hi = week.length - 1 - [...week].reverse().findIndex(inMonth);
  const segments: StaySegment[] = [];

  for (const stay of stays) {
    if (stay.end < week[lo] || stay.start > week[hi]) continue;
    const startsHere = stay.start >= week[lo];
    const endsHere = stay.end <= week[hi];
    const from = startsHere ? daysBetween(week[0], stay.start) * 2 + 1 : lo * 2;
    const to = endsHere ? daysBetween(week[0], stay.end) * 2 + 1 : hi * 2 + 2;
    if (to > from) segments.push({ stay, from, to, startsHere, endsHere, lane: 0 });
  }

  const laneEnds: number[] = [];
  segments.sort((a, b) => a.from - b.from || b.to - a.to);
  for (const seg of segments) {
    const lane = laneEnds.findIndex((end) => end <= seg.from);
    seg.lane = lane === -1 ? laneEnds.length : lane;
    laneEnds[seg.lane] = seg.to;
  }
  return { segments, lanes: laneEnds.length };
}

type MonthCursor = { year: number; month: number }; // month is 0-based

function MonthCalendar({
  jobs,
  stays,
  today,
  cursor,
  setCursor,
  ...actions
}: {
  jobs: CleaningJob[];
  stays: Stay[];
  today: string;
  cursor: MonthCursor;
  setCursor: React.Dispatch<React.SetStateAction<MonthCursor>>;
} & JobActions) {
  const [selected, setSelected] = useState(today);

  const first = monthStart(cursor.year, cursor.month);
  const leading = weekdayMondayFirst(first);
  const total = daysInMonth(cursor.year, cursor.month);
  const inMonth = (d: string) => d.slice(0, 7) === first.slice(0, 7);
  const weeks: string[][] = [];
  for (let i = 0; i < Math.ceil((leading + total) / 7) * 7; i++) {
    if (i % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1].push(addDays(first, i - leading));
  }

  const byDate = useMemo(() => {
    const map: Record<string, CleaningJob[]> = {};
    for (const job of jobs) (map[job.date] ??= []).push(job);
    return map;
  }, [jobs]);

  const colourFor = useMemo(() => {
    const ids = Object.keys(actions.properties);
    return (propertyId: string) => STAY_COLOURS[Math.max(0, ids.indexOf(propertyId)) % STAY_COLOURS.length];
  }, [actions.properties]);

  const shiftMonth = (delta: number) =>
    setCursor(({ year, month }) => {
      const m = month + delta;
      return { year: year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 };
    });

  const monthLabel = formatMonthYear(cursor.year, cursor.month);
  const selectedJobs = byDate[selected] ?? [];

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <button onClick={() => shiftMonth(-1)} className="p-2 rounded-full text-gray-600 hover:bg-gold-600" aria-label="Previous month">
          <ChevronLeft size={18} />
        </button>
        <p className="font-display font-semibold text-gray-900">{monthLabel}</p>
        <button onClick={() => shiftMonth(1)} className="p-2 rounded-full text-gray-600 hover:bg-gold-600" aria-label="Next month">
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-display font-semibold text-gray-500 uppercase tracking-wide mb-1">
        {WEEKDAYS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="space-y-1">
        {weeks.map((week) => {
          const { segments, lanes } = weekSegments(week, inMonth, stays);
          return (
            <div key={week[0]} className="relative">
              <div className="grid grid-cols-7 gap-1">
                {week.map((date) => {
                  if (!inMonth(date)) return <div key={date} />;
                  const dayJobs = byDate[date] ?? [];
                  const isToday = date === today;
                  const isSelected = date === selected;
                  return (
                    <button
                      key={date}
                      onClick={() => setSelected(date)}
                      className={`min-h-[64px] sm:min-h-[84px] rounded-lg border p-1.5 text-left flex flex-col gap-1 transition-colors ${
                        isSelected ? "border-gray-900 bg-gold-600/40" : "border-pink-100 hover:bg-navy-800"
                      }`}
                    >
                      <span
                        className={`text-[11px] font-semibold w-5 h-5 shrink-0 rounded-full flex items-center justify-center ${
                          isToday ? "bg-gray-900 text-white" : "text-gray-700"
                        }`}
                      >
                        {Number(date.slice(8))}
                      </span>
                      {lanes > 0 && <span className="shrink-0" style={{ height: lanes * LANE_PX - 4 }} />}
                      {dayJobs.slice(0, 2).map((job) => {
                        const done = actions.statuses[job.id]?.done;
                        return (
                          <span
                            key={job.id}
                            className={`hidden sm:block truncate text-[10px] font-medium px-1.5 py-0.5 rounded ${
                              done
                                ? "bg-gray-900/8 text-gray-500 line-through"
                                : job.sameDay
                                  ? "bg-red-600 text-white"
                                  : job.source === "manual"
                                    ? "bg-white border border-gray-900 text-gray-900"
                                    : "bg-gray-900 text-white"
                            }`}
                          >
                            {job.time && `${formatTime(job.time)} `}
                            {actions.properties[job.propertyId]?.name}
                          </span>
                        );
                      })}
                      {dayJobs.length > 0 && (
                        <span className="sm:hidden flex gap-0.5">
                          {dayJobs.map((job) => (
                            <span
                              key={job.id}
                              className={`w-1.5 h-1.5 rounded-full ${
                                job.sameDay ? "bg-red-600" : job.source === "manual" ? "border border-gray-900" : "bg-gray-900"
                              }`}
                            />
                          ))}
                        </span>
                      )}
                      {dayJobs.length > 2 && <span className="hidden sm:block text-[10px] text-gray-500">+{dayJobs.length - 2} more</span>}
                    </button>
                  );
                })}
              </div>

              {segments.length > 0 && (
                // Sits just under the day numbers (1px border + 6px padding +
                // 20px number + 4px gap); clicks pass through to the days.
                <div
                  aria-hidden
                  className="absolute inset-x-0 top-[31px] grid pointer-events-none"
                  style={{
                    gridTemplateColumns: "repeat(14, minmax(0, 1fr))",
                    gridAutoRows: `${BAR_PX}px`,
                    rowGap: LANE_PX - BAR_PX,
                  }}
                >
                  {segments.map((seg) => (
                    <div
                      key={`${seg.stay.propertyId}:${seg.stay.uid}`}
                      style={{ gridColumn: `${seg.from + 1} / ${seg.to + 1}`, gridRow: seg.lane + 1 }}
                      className={`truncate text-[10px] font-medium leading-4 px-1.5 ${colourFor(seg.stay.propertyId)} ${
                        seg.startsHere ? "rounded-l-full ml-px" : ""
                      } ${seg.endsHere ? "rounded-r-full mr-px" : ""}`}
                    >
                      {actions.properties[seg.stay.propertyId]?.name}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500">
        <span className="flex items-center gap-1.5">
          <span className="w-5 h-2.5 rounded-full bg-pink-200/80" /> Guest stay (check-in to checkout)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-gray-900" /> Checkout clean
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-gray-900 bg-white" /> Manual clean
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-600" /> Same-day turnover
        </span>
      </div>

      <div className="mt-5">
        <p className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest mb-2">
          {formatDate(selected)}
        </p>
        {selectedJobs.length === 0 ? (
          <p className="text-sm text-gray-500">No cleans on this day.</p>
        ) : (
          <div className="space-y-3">
            {selectedJobs.map((job) => (
              <JobRow key={job.id} job={job} {...actions} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
