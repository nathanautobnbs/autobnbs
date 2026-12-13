import { daysBetween, formatDate, formatTime } from "./dates";
import { SOON_MS, dayPossessive, hostAlertDueMs, jobTimes, nzToday, reminderDueMs } from "./schedule";
import { suggestionHeadline } from "./suggestion";
import type { Booking, Cleaner, CleanerSuggestion, CleaningJob, ConfirmStatus, ISODate, ManualJob, SchedulerProperty, Stay } from "./types";

// Guest stays only — host-blocked periods aren't shown as stays.
export function buildStays(
  properties: SchedulerProperty[],
  bookingsByProperty: Record<string, Booking[]>
): Stay[] {
  return properties.flatMap((p) =>
    (bookingsByProperty[p.id] ?? [])
      .filter((b) => b.kind === "reserved")
      .map((b) => ({ ...b, propertyId: p.id }))
  );
}

export const manualJobId = (id: string) => `manual:${id}`;

// ---------- Stored jobs (cleaning_jobs) ----------

export type JobRow = {
  id: string;
  user_id: string;
  job_key: string;
  source: "ical" | "manual";
  booking_uid: string | null;
  property_id: string;
  date: ISODate;
  start_time: string | null;
  duration_minutes: number | null;
  cleaner_id: string | null;
  note: string;
  next_check_in: ISODate | null;
  status: "scheduled" | "cancelled";
  cancelled_reason: CleaningJob["cancelledReason"];
  cancelled_at: string | null;
  urgent: boolean;
  done: boolean;
  sent_at: string | null;
  sent_cleaner_id: string | null;
  sent_date: ISODate | null;
  sent_start_time: string | null;
  confirm_status: ConfirmStatus | null;
  responded_at: string | null;
  reminder_sent_at: string | null;
  chat_at: string | null;
  created_at: string;
};

export const JOB_COLUMNS =
  "id,user_id,job_key,source,booking_uid,property_id,date,start_time,duration_minutes,cleaner_id,note,next_check_in,status,cancelled_reason,cancelled_at,urgent,done,sent_at,sent_cleaner_id,sent_date,sent_start_time,confirm_status,responded_at,reminder_sent_at,chat_at,created_at";

export const propertyTimes = (p: SchedulerProperty) => ({
  checkoutTime: p.checkoutTime,
  checkinTime: p.checkinTime,
  durationMinutes: p.cleanDurationMinutes,
  timeZone: p.timeZone,
});

export function toCleaningJob(row: JobRow, property: SchedulerProperty): CleaningJob {
  const t = jobTimes(
    { date: row.date, startTime: row.start_time, durationMinutes: row.duration_minutes, nextCheckIn: row.next_check_in },
    propertyTimes(property)
  );
  return {
    id: row.job_key,
    rowId: row.id,
    source: row.source,
    manualJobId: row.source === "manual" && row.job_key.startsWith("manual:") ? row.job_key.slice(7) : null,
    bookingUid: row.booking_uid,
    propertyId: row.property_id,
    date: row.date,
    time: t.startTime,
    durationMinutes: t.durationMinutes,
    endTime: t.endTime,
    timeOverridden: row.start_time !== null,
    durationOverridden: row.duration_minutes !== null,
    cleanerId: row.cleaner_id ?? (row.source === "ical" ? property.defaultCleanerId : null),
    cleanerOverridden: row.cleaner_id !== null,
    note: row.note,
    nextCheckIn: row.next_check_in,
    mustBeDoneBy: t.mustBeDoneByMs === null ? null : new Date(t.mustBeDoneByMs).toISOString(),
    fits: t.fits,
    turnoverDays: row.next_check_in ? daysBetween(row.date, row.next_check_in) : null,
    sameDay: row.next_check_in === row.date,
    status: row.status,
    cancelledReason: row.cancelled_reason,
    urgent: row.urgent,
    done: row.done,
    sentAt: row.sent_at,
    sentCleanerId: row.sent_cleaner_id,
    confirmStatus: row.confirm_status,
    respondedAt: row.responded_at,
    reminderSentAt: row.reminder_sent_at,
    startMs: t.startMs,
    endMs: t.endMs,
  };
}

// The manual cleans, in the shape the edit form uses.
export function manualJobsOf(jobs: CleaningJob[]): ManualJob[] {
  return jobs
    .filter((j) => j.source === "manual" && j.manualJobId && j.status === "scheduled")
    .map((j) => ({
      id: j.manualJobId!,
      propertyId: j.propertyId,
      date: j.date,
      time: j.timeOverridden ? j.time : null,
      cleanerId: j.cleanerOverridden ? j.cleanerId : null,
      note: j.note,
    }));
}

// The next guest check-in on or after `date` (not the booking that's
// checking out).
export function nextCheckInAfter(bookings: Booking[], date: ISODate, exceptUid?: string | null): ISODate | null {
  return (
    bookings
      .filter((b) => b.kind === "reserved" && b.uid !== exceptUid && b.start >= date)
      .map((b) => b.start)
      .sort()[0] ?? null
  );
}

// ---------- Problems to flag ----------

// Pairs of guest stays at one property that overlap: two bookings for the
// same nights is almost always a double booking. (A checkout and check-in
// on the same day is a normal turnover, not an overlap.)
export function overlappingStays(bookings: Booking[]): [Booking, Booking][] {
  const reserved = bookings.filter((b) => b.kind === "reserved").sort((a, b) => a.start.localeCompare(b.start));
  const pairs: [Booking, Booking][] = [];
  for (let i = 0; i < reserved.length; i++) {
    for (let j = i + 1; j < reserved.length && reserved[j].start < reserved[i].end; j++) {
      pairs.push([reserved[i], reserved[j]]);
    }
  }
  return pairs;
}

const live = (j: CleaningJob) => j.status === "scheduled" && !j.done;

// For each job, the other jobs its cleaner is booked for at the same time
// at a different property.
export function cleanerConflicts(jobs: CleaningJob[]): Record<string, CleaningJob[]> {
  const out: Record<string, CleaningJob[]> = {};
  const active = jobs.filter((j) => live(j) && j.cleanerId);
  for (const a of active) {
    for (const b of active) {
      if (a === b || a.cleanerId !== b.cleanerId || a.propertyId === b.propertyId) continue;
      if (a.startMs < b.endMs && b.startMs < a.endMs) (out[a.id] ??= []).push(b);
    }
  }
  return out;
}

// Would assigning `cleanerId` to `job` clash with their other cleans?
export function conflictsFor(job: CleaningJob, cleanerId: string, jobs: CleaningJob[]): CleaningJob[] {
  return jobs.filter(
    (o) =>
      o.id !== job.id &&
      live(o) &&
      o.cleanerId === cleanerId &&
      o.propertyId !== job.propertyId &&
      job.startMs < o.endMs &&
      o.startMs < job.endMs
  );
}

export type CleaningAlert = {
  key: string;
  kind:
    | "declined"
    | "no_response"
    | "unconfirmed_soon"
    | "unassigned"
    | "not_sent"
    | "doesnt_fit"
    | "double_booking"
    | "cleaner_conflict"
    | "urgent";
  severity: "danger" | "warning";
  jobKey: string | null;
  propertyId: string;
  message: string;
  // What the host can do about it, straight from the alert.
  // suggestion: the cleaner suggested another time (accept, backup or ignore).
  action?: "backup" | "send" | "assign" | "suggestion";
};

// How far ahead the dashboard warns about cleans with no cleaner or not sent.
export const UNASSIGNED_WARN_DAYS = 7;
const DAY_MS = 86_400_000;

// Everything about the host's upcoming cleans that needs them, most urgent
// first. The server emails about the same problems (lib/cleaning/server).
export function cleaningAlerts(input: {
  jobs: CleaningJob[];
  properties: SchedulerProperty[];
  cleaners: Cleaner[];
  bookings: Record<string, Booking[]>;
  suggestions?: Record<string, CleanerSuggestion>;
  now?: number;
}): CleaningAlert[] {
  const now = input.now ?? Date.now();
  const props = Object.fromEntries(input.properties.map((p) => [p.id, p]));
  const cleaners = Object.fromEntries(input.cleaners.map((c) => [c.id, c]));
  const alerts: CleaningAlert[] = [];

  for (const job of input.jobs) {
    const p = props[job.propertyId];
    if (!p || !live(job) || job.endMs < now) continue;
    const at = p.name;
    const day = dayPossessive(job.date, now);
    const sentTo = job.sentCleanerId ? cleaners[job.sentCleanerId] : undefined;
    const backup = p.backupCleanerId && p.backupCleanerId !== job.sentCleanerId ? cleaners[p.backupCleanerId] : undefined;
    const soon = job.startMs - now <= SOON_MS;

    if (job.confirmStatus === "declined") {
      const suggested = input.suggestions?.[job.id];
      alerts.push({
        key: `declined:${job.id}`,
        kind: "declined",
        severity: "danger",
        jobKey: job.id,
        propertyId: p.id,
        message: suggested
          ? `${suggestionHeadline(sentTo?.name ?? suggested.cleanerName, job.date, suggested)} (${at}).`
          : `${sentTo?.name ?? "Your cleaner"} can't do ${day} clean at ${at}.`,
        action: suggested ? "suggestion" : backup ? "backup" : "assign",
      });
      continue;
    }
    if (job.confirmStatus === "sent" || job.confirmStatus === "no_response") {
      const sentMs = Date.parse(job.sentAt ?? "");
      const reminderMs = job.reminderSentAt ? Date.parse(job.reminderSentAt) : null;
      const overdue =
        job.confirmStatus === "no_response" ||
        (reminderMs !== null && now >= hostAlertDueMs(reminderMs, job.startMs)) ||
        (reminderMs === null && now >= reminderDueMs(sentMs, job.startMs, p.confirmWithinHours) + 3 * 3_600_000);
      if (overdue || soon) {
        alerts.push({
          key: `unconfirmed:${job.id}`,
          kind: soon ? "unconfirmed_soon" : "no_response",
          severity: "danger",
          jobKey: job.id,
          propertyId: p.id,
          message: `${sentTo?.name ?? "Your cleaner"} hasn't confirmed ${day} clean at ${at}.`,
          action: backup ? "backup" : undefined,
        });
      }
    }
    const withinWarn = job.startMs - now <= UNASSIGNED_WARN_DAYS * DAY_MS;
    const within48 = job.startMs - now <= 48 * 3_600_000;
    if (!job.cleanerId && withinWarn) {
      alerts.push({
        key: `unassigned:${job.id}`,
        kind: "unassigned",
        severity: within48 ? "danger" : "warning",
        jobKey: job.id,
        propertyId: p.id,
        message: `No cleaner is assigned to ${day} clean at ${at}.`,
        action: "assign",
      });
    } else if (job.cleanerId && !job.sentAt && job.confirmStatus !== "confirmed" && withinWarn) {
      alerts.push({
        key: `not_sent:${job.id}`,
        kind: "not_sent",
        severity: within48 ? "danger" : "warning",
        jobKey: job.id,
        propertyId: p.id,
        message: `${day.charAt(0).toUpperCase()}${day.slice(1)} clean at ${at} hasn't been sent to ${cleaners[job.cleanerId]?.name ?? "the cleaner"} yet.`,
        action: "send",
      });
    }
    if (!job.fits) {
      alerts.push({
        key: `fit:${job.id}`,
        kind: "doesnt_fit",
        severity: "danger",
        jobKey: job.id,
        propertyId: p.id,
        message: `${day.charAt(0).toUpperCase()}${day.slice(1)} clean at ${at} (${formatTime(job.time)} to ${formatTime(job.endTime)}) won't finish before the next check-in.`,
      });
    }
    if (job.urgent && job.confirmStatus !== "confirmed") {
      alerts.push({
        key: `urgent:${job.id}`,
        kind: "urgent",
        severity: "warning",
        jobKey: job.id,
        propertyId: p.id,
        message: `Last-minute booking: ${at} needs a clean ${describeDay(job.date, now)}.`,
      });
    }
  }

  const today = nzToday(now);
  for (const p of input.properties) {
    for (const [a, b] of overlappingStays(input.bookings[p.id] ?? [])) {
      if (a.end < today && b.end < today) continue;
      alerts.push({
        key: `double:${p.id}:${a.uid}:${b.uid}`,
        kind: "double_booking",
        severity: "danger",
        jobKey: null,
        propertyId: p.id,
        message: `Likely double booking at ${p.name}: stays ${formatDate(a.start)}–${formatDate(a.end)} and ${formatDate(b.start)}–${formatDate(b.end)} overlap.`,
      });
    }
  }

  const conflicts = cleanerConflicts(input.jobs.filter((j) => j.endMs >= now));
  const seen = new Set<string>();
  for (const [jobKey, others] of Object.entries(conflicts)) {
    const job = input.jobs.find((j) => j.id === jobKey)!;
    for (const other of others) {
      const pair = [jobKey, other.id].sort().join("|");
      if (seen.has(pair)) continue;
      seen.add(pair);
      alerts.push({
        key: `conflict:${pair}`,
        kind: "cleaner_conflict",
        severity: "warning",
        jobKey,
        propertyId: job.propertyId,
        message: `${cleaners[job.cleanerId!]?.name ?? "A cleaner"} is booked at ${props[job.propertyId]?.name} and ${props[other.propertyId]?.name} at the same time on ${formatDate(job.date)}.`,
      });
    }
  }

  const rank = (a: CleaningAlert) => (a.severity === "danger" ? 0 : 1);
  return alerts.sort((a, b) => rank(a) - rank(b));
}

function describeDay(date: ISODate, now: number): string {
  const possessive = dayPossessive(date, now);
  return possessive === "today's" ? "today" : possessive === "tomorrow's" ? "tomorrow" : `on ${formatDate(date)}`;
}

export function describeTurnover(checkout: ISODate, nextCheckIn: ISODate | null): string {
  if (!nextCheckIn) return "No next booking yet";
  const days = daysBetween(checkout, nextCheckIn);
  if (days === 0) return "Same-day turnover";
  return `${days} day${days === 1 ? "" : "s"} until next check-in`;
}

// ---------- Moving a clean ----------

// A clean as it would be at `date` and `time`: when it starts and ends,
// and whether it's done before the next guests arrive. A booking's clean
// is due by the check-in after its checkout, wherever it moves to.
export function previewMove(
  job: CleaningJob,
  property: SchedulerProperty,
  bookings: Booking[],
  date: ISODate,
  time: string,
  durationMinutes = job.durationMinutes
): CleaningJob {
  const booking = job.bookingUid ? bookings.find((b) => b.uid === job.bookingUid) : undefined;
  const nextCheckIn = booking
    ? nextCheckInAfter(bookings, booking.end, booking.uid)
    : job.source === "ical"
      ? job.nextCheckIn
      : nextCheckInAfter(bookings, date, null);
  const t = jobTimes({ date, startTime: time, durationMinutes, nextCheckIn }, propertyTimes(property));
  return {
    ...job,
    date,
    time: t.startTime,
    durationMinutes: t.durationMinutes,
    endTime: t.endTime,
    nextCheckIn,
    mustBeDoneBy: t.mustBeDoneByMs === null ? null : new Date(t.mustBeDoneByMs).toISOString(),
    fits: t.fits,
    startMs: t.startMs,
    endMs: t.endMs,
  };
}

// What to tell the host before moving a clean: `blocked` if it can't go
// there (another clean that day at the property, or before the guests
// leave), and warnings they can accept (won't finish before the next
// check-in, the cleaner is booked elsewhere then).
export function moveWarnings(input: {
  job: CleaningJob;
  moved: CleaningJob;
  cleanerId: string | null;
  allJobs: CleaningJob[];
  properties: Record<string, SchedulerProperty>;
  cleaners: Record<string, Cleaner>;
  bookings: Booking[];
}): { blocked: string | null; warnings: string[] } {
  const { job, moved } = input;
  const property = input.properties[job.propertyId];
  const booking = job.bookingUid ? input.bookings.find((b) => b.uid === job.bookingUid) : undefined;
  if (booking && moved.date < booking.end) {
    return { blocked: `The guests don't check out until ${formatDate(booking.end)}.`, warnings: [] };
  }
  const sameDay = input.allJobs.find((o) => o.id !== job.id && live(o) && o.propertyId === job.propertyId && o.date === moved.date);
  if (sameDay && moved.date !== job.date) {
    return {
      blocked: `There's already a clean at ${property?.name ?? "this property"} on ${formatDate(moved.date)}. Cancel or move that one first.`,
      warnings: [],
    };
  }
  const warnings: string[] = [];
  if (!moved.fits && moved.nextCheckIn) {
    warnings.push(`It won't finish before the next guests arrive (${formatDate(moved.nextCheckIn)}, ${formatTime(property?.checkinTime ?? "15:00")}).`);
  }
  if (input.cleanerId) {
    for (const c of conflictsFor(moved, input.cleanerId, input.allJobs)) {
      warnings.push(
        `${input.cleaners[input.cleanerId]?.name ?? "The cleaner"} is also booked at ${input.properties[c.propertyId]?.name ?? "another property"}, ${formatTime(c.time)} to ${formatTime(c.endTime)} that day.`
      );
    }
  }
  return { blocked: null, warnings };
}
