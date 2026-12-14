"use client";

import { AlertCircle, Loader2, LogIn, LogOut, MessageCircle, Plus, RefreshCw } from "lucide-react";
import type { Booking, Cleaner, CleaningJob, SchedulerProperty, UnreadSummary } from "@/lib/cleaning/types";
import { formatTime } from "@/lib/cleaning/dates";
import { areaOf } from "@/lib/properties/labels";
import { showsSyncFailed } from "@/lib/cleaning/syncHealth";
import CoverPhoto from "../properties/CoverPhoto";
import { TONE_CLASS, TONE_DOT, jobStatus, type Tone } from "./JobDetails";
import { syncedAgo, type SyncState } from "./PropertySettings";

const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayNum = (iso: string) => Number(iso.slice(8));
const monthOf = (iso: string) => MONTH[Number(iso.slice(5, 7)) - 1];
const firstName = (name: string) => name.trim().split(/\s+/)[0];

type Day = {
  date: string;
  jobs: CleaningJob[];
  checkouts: number;
  checkins: number;
};

// One property's week: who cleans, its settings, and a column per day with
// its cleans (as status chips) and guest checkouts and check-ins.
export function PropertyWeek({
  property,
  jobs,
  bookings,
  week,
  today,
  cleaners,
  sync,
  unread,
  conflicts,
  doubleBooked,
  onOpenJob,
  onAddClean,
  onSettings,
  onSync,
}: {
  property: SchedulerProperty;
  jobs: CleaningJob[];
  bookings: Booking[];
  week: string[];
  today: string;
  cleaners: Record<string, Cleaner>;
  sync: SyncState | undefined;
  unread: Record<string, UnreadSummary>;
  conflicts: Record<string, CleaningJob[]>;
  doubleBooked: Set<string>;
  onOpenJob: (job: CleaningJob) => void;
  onAddClean: (propertyId: string, date: string) => void;
  onSettings: (property: SchedulerProperty) => void;
  onSync: (property: SchedulerProperty) => void;
}) {
  const reserved = bookings.filter((b) => b.kind === "reserved");
  const days: Day[] = week.map((date) => ({
    date,
    jobs: jobs.filter((j) => j.date === date).sort((a, b) => a.time.localeCompare(b.time)),
    checkouts: reserved.filter((b) => b.end === date).length,
    checkins: reserved.filter((b) => b.start === date).length,
  }));
  const busyDays = days.filter((d) => d.jobs.length || d.checkouts || d.checkins);
  const cleaner = property.defaultCleanerId ? cleaners[property.defaultCleanerId] : undefined;
  const backup = property.backupCleanerId ? cleaners[property.backupCleanerId] : undefined;
  const syncing = sync?.status === "syncing";
  // A "Sync now" that just failed says why straight away; otherwise only a
  // sync that has really failed (lib/cleaning/syncHealth.ts) shows.
  const failing = showsSyncFailed(property) && !syncing;
  const syncError = sync?.status === "error" ? sync.error : failing ? property.lastSyncError : null;
  const area = areaOf(property);
  const chipProps = { cleaners, unread, conflicts, doubleBooked, onOpen: onOpenJob };
  const canAdd = (date: string) => date >= today;

  return (
    <section
      aria-label={property.name}
      data-property-week={property.id}
      className="rounded-2xl border border-gray-200 bg-white overflow-hidden xl:flex"
    >
      {/* About the property */}
      <div className="p-4 xl:w-72 xl:shrink-0 xl:border-r border-b xl:border-b-0 border-gray-100 flex gap-3">
        <CoverPhoto propertyId={property.id} name={property.name} className="w-12 h-12 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-display font-bold text-gray-900 leading-snug">{property.name}</p>
          <div className="flex items-center gap-2 min-w-0">
            {area && <p className="text-gray-500 truncate min-w-0">{area}</p>}
            <span
              className={`shrink-0 text-[10px] font-display font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${
                property.bookingMode === "automatic" ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700"
              }`}
              title={
                property.bookingMode === "automatic"
                  ? "New cleans are emailed to the default cleaner straight away"
                  : "You review and send each new clean"
              }
            >
              {property.bookingMode === "automatic" ? "Automatic" : "Manual"}
            </span>
          </div>
          <p className={`mt-1.5 truncate ${cleaner ? "text-gray-700" : "text-red-700 font-medium"}`}>
            {cleaner ? `Cleaner: ${cleaner.name}` : "No default cleaner"}
          </p>
          {backup && <p className="text-gray-500 truncate">Backup: {backup.name}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-gray-500">
            {!property.icalUrl ? (
              <span className="text-amber-800">No calendar link (add it on the Properties page)</span>
            ) : syncing ? (
              <span className="flex items-center gap-1">
                <Loader2 size={12} className="animate-spin" /> Syncing…
              </span>
            ) : property.lastSyncedAt ? (
              <span>Synced {syncedAgo(property.lastSyncedAt)}</span>
            ) : (
              <span>Not synced yet</span>
            )}
            <span aria-hidden>·</span>
            <button type="button" onClick={() => onSettings(property)} className="font-semibold text-gray-900 underline-offset-2 hover:underline">
              Settings
            </button>
            {property.icalUrl && (
              <>
                <button
                  type="button"
                  onClick={() => onSync(property)}
                  disabled={syncing}
                  title="Sync now"
                  aria-label={`Sync ${property.name} now`}
                  className="-my-2 w-8 h-8 inline-flex items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  <RefreshCw size={13} />
                </button>
              </>
            )}
          </div>
          {(failing || syncError) && (
            <p className="mt-1 flex items-start gap-1 text-xs text-red-700">
              <AlertCircle size={12} className="shrink-0 mt-px" />
              <span>
                {failing && <strong className="font-semibold">Calendar sync failed. </strong>}
                {syncError}
                {failing && " Paste a fresh calendar link on the property's page."}
              </span>
            </p>
          )}
        </div>
      </div>

      {/* The week, as columns (md and up) */}
      <div className="hidden md:grid grid-cols-7 flex-1 min-w-0 divide-x divide-gray-100">
        {days.map((d) => {
          const isToday = d.date === today;
          return (
            <div key={d.date} className={`min-w-0 flex flex-col ${isToday ? "bg-gold-600/50" : ""}`}>
              <div className="px-2 pt-2 pb-1 flex items-baseline gap-1">
                <span className={`text-[11px] font-semibold uppercase tracking-wide ${isToday ? "text-gray-900" : "text-gray-500"}`}>
                  {WEEKDAY[week.indexOf(d.date)]}
                </span>
                <span className={`text-sm font-display font-bold ${isToday ? "text-gray-900" : "text-gray-700"}`}>{dayNum(d.date)}</span>
                {isToday && <span className="sr-only">(today)</span>}
              </div>
              <Markers day={d} className="px-2" />
              <div className="px-1.5 pb-1.5 pt-1 flex-1 flex flex-col gap-1.5 min-h-[7.5rem]">
                {d.jobs.map((job) => (
                  <JobChip key={job.id} job={job} {...chipProps} />
                ))}
                {canAdd(d.date) && (
                  <button
                    type="button"
                    onClick={() => onAddClean(property.id, d.date)}
                    aria-label={`Add a clean at ${property.name} on ${WEEKDAY[week.indexOf(d.date)]} ${dayNum(d.date)} ${monthOf(d.date)}`}
                    className="group flex-1 min-h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-50 hover:text-gray-700 focus-visible:bg-gray-50"
                  >
                    <Plus size={14} className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Phones: only the days with something on */}
      <div className="md:hidden px-4 pb-4">
        {busyDays.length === 0 ? (
          <p className="text-sm text-gray-500 py-2">Nothing on this week.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {busyDays.map((d) => (
              <li key={d.date} className={`py-3 ${d.date === today ? "-mx-4 px-4 bg-gold-600/50" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-gray-900">
                    {WEEKDAY[week.indexOf(d.date)]} {dayNum(d.date)} {monthOf(d.date)}
                    {d.date === today && <span className="ml-1.5 text-xs font-normal text-gray-600">Today</span>}
                  </p>
                  <Markers day={d} />
                </div>
                {d.jobs.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {d.jobs.map((job) => (
                      <JobChip key={job.id} job={job} {...chipProps} />
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => onAddClean(property.id, today >= week[0] && today <= week[6] ? today : week.find((d) => d >= today) ?? today)}
          className="mt-2 inline-flex items-center gap-1.5 min-h-10 text-sm font-semibold text-gray-900"
        >
          <Plus size={15} /> Add clean
        </button>
      </div>
    </section>
  );
}

function Markers({ day, className = "" }: { day: Day; className?: string }) {
  if (!day.checkouts && !day.checkins) return null;
  return (
    <div className={`flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] font-medium text-gray-600 ${className}`}>
      {day.checkouts > 0 && (
        <span className="inline-flex items-center gap-0.5" title="Guests check out">
          <LogOut size={10} /> Checkout
        </span>
      )}
      {day.checkins > 0 && (
        <span className="inline-flex items-center gap-0.5" title="Guests check in">
          <LogIn size={10} /> Check-in
        </span>
      )}
    </div>
  );
}

function JobChip({
  job,
  cleaners,
  unread,
  conflicts,
  doubleBooked,
  onOpen,
}: {
  job: CleaningJob;
  cleaners: Record<string, Cleaner>;
  unread: Record<string, UnreadSummary>;
  conflicts: Record<string, CleaningJob[]>;
  doubleBooked: Set<string>;
  onOpen: (job: CleaningJob) => void;
}) {
  const status = jobStatus(job);
  const live = job.status !== "cancelled" && !job.done;
  const cleaner = job.cleanerId ? cleaners[job.cleanerId] : undefined;
  const unreadCount = unread[job.id]?.count ?? 0;
  const labels = live
    ? [
        job.urgent && "Urgent",
        job.sameDay && "Same-day turnover",
        doubleBooked.has(job.id) && "Double booking",
        (conflicts[job.id]?.length ?? 0) > 0 && "Cleaner double-booked",
      ].filter((l): l is string => !!l)
    : [];

  return (
    <button
      type="button"
      onClick={() => onOpen(job)}
      data-job={job.id}
      aria-label={`${formatTime(job.time)} clean, ${cleaner?.name ?? "no cleaner"}, ${status.label}${labels.length ? `, ${labels.join(", ")}` : ""}${unreadCount ? `, ${unreadCount} unread` : ""}`}
      className={`relative w-full text-left rounded-lg border px-2 py-1.5 text-[11px] leading-tight hover:shadow-sm ${TONE_CLASS[status.tone]} ${
        live ? "" : "line-through decoration-gray-400"
      }`}
    >
      <span className="flex items-center gap-1 font-semibold">
        {formatTime(job.time)}
        {unreadCount > 0 && (
          <span className="ml-auto inline-flex items-center gap-0.5 text-red-700 no-underline" aria-hidden>
            <MessageCircle size={10} />
            <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
          </span>
        )}
      </span>
      <span className="block truncate">{cleaner ? firstName(cleaner.name) : "No cleaner"}</span>
      <span className="flex items-center gap-1 mt-0.5 font-semibold">
        <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden />
        <span>{status.label}</span>
      </span>
      {labels.map((l) => (
        <span
          key={l}
          className={`mt-1 block rounded px-1 py-px text-[9px] leading-tight font-bold uppercase tracking-wide ${
            l === "Urgent" ? "bg-amber-500 text-white" : l === "Cleaner double-booked" ? "bg-amber-200 text-amber-950" : "bg-red-600 text-white"
          }`}
        >
          {l}
        </span>
      ))}
    </button>
  );
}

const LEGEND: [Tone, string][] = [
  ["green", "Confirmed"],
  ["amber", "Waiting, not sent or no response"],
  ["red", "No cleaner, can't make it or won't finish in time"],
  ["purple", "New time suggested"],
  ["grey", "Done or cancelled"],
];

export function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-600">
      {LEGEND.map(([tone, label]) => (
        <span key={tone} className="inline-flex items-center gap-1.5">
          <span className={`w-3 h-3 rounded border ${TONE_CLASS[tone]}`} aria-hidden /> {label}
        </span>
      ))}
      <span className="inline-flex items-center gap-1">
        <LogOut size={12} /> Guests check out
      </span>
      <span className="inline-flex items-center gap-1">
        <LogIn size={12} /> Guests check in
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-3 h-3 rounded bg-gold-600 border border-pink-200" aria-hidden /> Today
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-red-600" aria-hidden /> Unread message from the cleaner
      </span>
    </div>
  );
}
