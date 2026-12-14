// Server-only: keeps every host's cleans right without the dashboard open.
// Run hourly by /api/cron/cleaning, and for one host by "Sync now"
// (/api/cleaning/sync). Job actions (send, cancel, edit) and cleaner
// responses use it too, so every path behaves the same.
//
// 1. Sync: fetch each property's Airbnb calendar, save its bookings, and
//    turn them into cleaning jobs: new checkouts get a clean, cancelled
//    bookings cancel theirs, moved bookings move theirs. Never two cleans on
//    one day (a manual clean on a checkout day becomes that booking's clean).
// 2. Process: send new cleans in Automatic mode, remind cleaners who
//    haven't confirmed, and alert the host about anything that needs them.
//
// Every email is recorded in cleaning_notices before it's sent, so a
// retried run or two runs at once can't send it twice.

import { recordActivity, toolLink, type ActivityType } from "@/lib/activity/record";
import { takeUsage } from "@/lib/billing/serverUsage";
import type { EmailCategory } from "@/lib/email/categories";
import { EmailSendError, sendEmail, type Audience } from "@/lib/email/send";
import { formatDate, formatTime } from "../dates";
import {
  buildCleanerBookedEmail,
  buildCleanerBookedText,
  buildCleanerNoticeEmail,
  buildCleanerNoticeText,
  buildHostAlertEmail,
  buildHostAlertText,
  buildJobEmail,
  buildJobEmailText,
  cleanerBookedSubject,
  cleanerNoticeSubject,
  type HostAlertInput,
} from "../jobEmail";
import { moveWarnings, nextCheckInAfter, overlappingStays, previewMove, toCleaningJob, type JobRow } from "../jobs";
import { responseExpiry, signResponseToken } from "../responseToken";
import {
  SOON_MS,
  URGENT_WITHIN_MS,
  dayPossessive,
  describeWhen,
  hostAlertDueMs,
  reminderDueMs,
  TIME_ZONE,
  todayIn,
} from "../schedule";
import { FRESH_LINK_STEPS, syncIsFailing } from "../syncHealth";
import { calendarPlatformOf } from "../icalUrl";
import type { Booking, Cleaner, CleaningJob, SchedulerProperty } from "../types";
import { supabaseRest } from "../supabase";
import { SUGGESTION_KIND, parseSuggestion, shortWhen, suggestionHeadline, suggestionMessage, type SuggestedTime } from "../suggestion";
import { fetchBookings, ICalFetchError, type SyncErrorType } from "./icalFetch";
import {
  claimNotice,
  dismissJobNotices,
  dismissNotices,
  logSync,
  insertJob,
  jobOf,
  loadContext,
  markNoticeEmailed,
  patchJob,
  patchProperty,
  releaseNotice,
  replaceBookings,
  type HostContext,
  type NoticeInput,
} from "./store";

const HOUR_MS = 3_600_000;
// Booking cleans are only created for checkouts from this many days ago on.
const KEEP_PAST_DAYS = 30;

export type Ctx = HostContext & { siteUrl: string; now: number; log: string[] };

export async function hostContext(userId: string, siteUrl: string, now = Date.now()): Promise<Ctx> {
  return { ...(await loadContext(userId)), siteUrl, now, log: [] };
}

const propertyOf = (ctx: Ctx, id: string) => ctx.properties.find((p) => p.id === id);
// The Cleaning Scheduler with this clean open (activity items, alert emails).
const cleanLink = (propertyId: string | null | undefined, jobKey: string | null | undefined) =>
  `${toolLink("cleaning", propertyId)}${jobKey ? `&clean=${encodeURIComponent(jobKey)}` : ""}`;
const jobKeyOf = (ctx: Ctx, jobId: string | null | undefined) => (jobId ? ctx.rows.find((r) => r.id === jobId)?.job_key : undefined);
const dashboardUrl = (ctx: Ctx) => `${ctx.siteUrl}/dashboard?section=cleaning`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- Email ----------

// Through lib/email/send.ts (settings, the log, one retry). Each email
// here is already once-only through cleaning_notices.
async function mail(
  ctx: Ctx,
  m: { to: string; replyTo?: string; subject: string; html: string; text: string; key: string; kind: string; audience: Audience; category?: EmailCategory; cleanerId?: string }
): Promise<void> {
  try {
    await sendEmail({
      to: m.to,
      replyTo: m.replyTo,
      subject: m.subject,
      html: m.html,
      text: m.text,
      kind: `cleaning.${m.kind}`,
      audience: m.audience,
      userId: ctx.userId,
      category: m.category ?? "essential",
      cleanerId: m.cleanerId,
      idempotencyKey: m.key,
      siteUrl: ctx.siteUrl,
    });
  } catch (err) {
    if (err instanceof EmailSendError) throw new EmailError(err.message.replace(/^The [w.]+ email couldn't be sent: /, "Email couldn't be sent: "));
    throw err;
  }
}

// Host alerts a host can turn off (Account settings > Email settings); the rest always go.
const ROUTINE_ALERTS = new Set(["moved", "restored"]);

export class EmailError extends Error {}
// Why a job can't be sent, in words for the host.
export class SendBlockedError extends Error {
  constructor(message: string, public code = "blocked") {
    super(message);
  }
}

// Records the notice, then runs `send` (if any). If sending fails the
// record is removed so the next run tries again. Returns false if it had
// already been done.
async function once(ctx: Ctx, n: NoticeInput, send?: () => Promise<void>): Promise<boolean> {
  if (!(await claimNotice(ctx.userId, n))) return false;
  if (!send) return true;
  try {
    await send();
    await markNoticeEmailed(ctx.userId, n.kind, n.ref).catch(() => {});
    return true;
  } catch (err) {
    await releaseNotice(ctx.userId, n.kind, n.ref).catch(() => {});
    throw err;
  }
}

// Alert kinds as the activity feed groups them.
const ACTIVITY_TYPES: Record<string, ActivityType> = {
  declined: "cleaning.declined",
  no_response: "cleaning.no_response",
  unconfirmed_24h: "cleaning.no_response",
  cancelled: "cleaning.cancelled",
  moved: "cleaning.moved",
  restored: "cleaning.restored",
  sync_failing: "cleaning.sync_failed",
};

// The host alert email (and dashboard notice when `dashboard`), once per
// kind and ref. Every alert also goes in the activity feed, with the same key.
async function alertHost(
  ctx: Ctx,
  n: Omit<NoticeInput, "audience"> & { dashboard?: boolean; activity?: ActivityType },
  email: Omit<HostAlertInput, "hostName"> | null
): Promise<void> {
  const notice = { ...n, audience: "host" as const, showOnDashboard: n.dashboard ?? false };
  await recordActivity({
    userId: ctx.userId,
    propertyId: n.propertyId,
    type: n.activity ?? ACTIVITY_TYPES[n.kind] ?? "cleaning.alert",
    title: email?.headline ?? n.message ?? "Cleaning update",
    link: cleanLink(n.propertyId, jobKeyOf(ctx, n.jobId)),
    key: `cleaning.${n.kind}:${n.ref}`,
  });
  if (!email || !ctx.alertEmail) {
    await once(ctx, notice);
    return;
  }
  const to = ctx.alertEmail;
  const full: HostAlertInput = { ...email, hostName: ctx.alertName || "there" };
  const sent = await once(ctx, notice, () =>
    mail(ctx, {
      to,
      subject: full.headline,
      html: buildHostAlertEmail(full),
      text: buildHostAlertText(full),
      key: `host-${n.kind}-${n.ref}`,
      kind: n.kind,
      audience: "host",
      category: ROUTINE_ALERTS.has(n.kind) ? "cleaning_updates" : "essential",
    })
  ).catch((err) => {
    console.error(`Cleaning alert ${n.kind} for ${ctx.userId} failed:`, err);
    return false;
  });
  if (sent) ctx.log.push(`host:${n.kind}:${n.ref}`);
}

function jobDetails(job: CleaningJob, p: SchedulerProperty, cleaner?: Cleaner): [string, string][] {
  return [
    ["Property", p.name],
    ["Clean", `${describeWhen(job.date, job.time)} to ${formatTime(job.endTime)}`],
    ["Next check-in", job.nextCheckIn ? `${formatDate(job.nextCheckIn)}, ${formatTime(p.checkinTime)}` : "None booked"],
    ...(cleaner ? ([["Cleaner", `${cleaner.name}${cleaner.phone ? `, ${cleaner.phone}` : ""}`]] as [string, string][]) : []),
  ];
}

// ---------- Sending a job to a cleaner ----------

type SendVariant = "new" | "reminder" | "moved";

// Emails the job to `cleanerId` (default: its current cleaner) with fresh
// confirm/decline links, and records it as sent. Reminders keep the sent
// state but note the reminder. Throws SendBlockedError (missing details,
// monthly email limit) or EmailError.
export async function sendJob(
  ctx: Ctx,
  row: JobRow,
  opts: { cleanerId?: string | null; variant?: SendVariant; previousWhen?: string; countUsage?: "required" | "best_effort" }
): Promise<JobRow> {
  const variant = opts.variant ?? "new";
  const p = propertyOf(ctx, row.property_id);
  if (!p) throw new SendBlockedError("This property no longer exists.");
  const job = toCleaningJob(row, p);
  const cleanerId = opts.cleanerId ?? (variant === "new" ? job.cleanerId : (row.sent_cleaner_id ?? job.cleanerId));
  const cleaner = cleanerId ? ctx.cleaners[cleanerId] : undefined;
  if (!cleaner) throw new SendBlockedError("Assign a cleaner to this clean first.", "no_cleaner");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaner.email)) {
    throw new SendBlockedError(`${cleaner.name} doesn't have a valid email address.`, "no_email");
  }
  if (!p.address) throw new SendBlockedError("Add this property's street address before sending jobs to a cleaner.", "no_address");
  if (!ctx.host) throw new SendBlockedError("Add your name, email and phone under Your details before sending jobs.", "no_host");

  // Each email to a cleaner counts towards the month's cleaning emails. A
  // reminder or a moved clean still goes when the allowance is used up.
  if (opts.countUsage !== undefined || variant === "new") {
    const taken = await takeUsage(ctx.userId, "emails").catch(() => null);
    if (taken && "error" in taken && (opts.countUsage ?? "required") === "required") {
      throw new SendBlockedError("You've used this month's cleaning emails. More are available next month or on a bigger plan.", "usage_limit");
    }
  }

  const shared = {
    jobId: row.job_key,
    propertyName: p.name,
    address: p.address,
    date: job.date,
    time: job.time,
    cleanerName: cleaner.name,
    cleanerEmail: cleaner.email,
    hostName: ctx.host.name,
    hostEmail: ctx.host.email,
    exp: responseExpiry(job.date, ctx.now),
  };
  const confirmUrl = `${ctx.siteUrl}/cleaning/respond?t=${signResponseToken({ ...shared, action: "confirm" })}`;
  const declineUrl = `${ctx.siteUrl}/cleaning/respond?t=${signResponseToken({ ...shared, action: "decline" })}`;
  const email = {
    cleanerName: cleaner.name,
    propertyName: p.name,
    address: p.address,
    notes: p.notes,
    kind: job.source,
    date: job.date,
    time: job.time,
    endTime: job.endTime,
    mustBeDoneBy: job.nextCheckIn ? describeWhen(job.nextCheckIn, p.checkinTime) : null,
    jobNote: job.note,
    nextCheckIn: job.nextCheckIn,
    host: ctx.host,
    confirmUrl,
    declineUrl,
    variant,
    previousWhen: opts.previousWhen,
  } as const;
  const label = { new: "Cleaning job", reminder: "Reminder: please confirm", moved: "Clean moved" }[variant];
  await mail(ctx, {
    to: cleaner.email,
    replyTo: `${ctx.host.name.replace(/[<>",]/g, "")} <${ctx.host.email}>`,
    subject: `${label}: ${p.name}, ${describeWhen(job.date, job.time)}`,
    html: buildJobEmail(email),
    text: buildJobEmailText(email),
    key: `cleaner-${variant}-${row.id}-${job.date}-${job.time}-${cleaner.id}-${variant === "new" ? ctx.now : (row.sent_at ?? "")}`,
    kind: `cleaner_${variant}`,
    audience: "cleaner",
    cleanerId: cleaner.id,
  });
  ctx.log.push(`cleaner:${variant}:${row.job_key}:${cleaner.email}`);
  if (variant === "new") {
    await recordActivity({
      userId: ctx.userId,
      propertyId: p.id,
      type: "cleaning.sent",
      title: `Clean at ${p.name}, ${describeWhen(job.date, job.time)}, sent to ${cleaner.name}`,
      link: cleanLink(p.id, row.job_key),
      key: `cleaning.sent:${row.id}:${ctx.now}`,
    });
  }
  // Every email to a cleaner is on record (cleaning_notices).
  await claimNotice(ctx.userId, {
    kind: `cleaner_${variant}`,
    ref: `${row.id}:${cleaner.id}:${ctx.now}`,
    audience: "cleaner",
    jobId: row.id,
    propertyId: p.id,
  })
    .then(() => markNoticeEmailed(ctx.userId, `cleaner_${variant}`, `${row.id}:${cleaner.id}:${ctx.now}`))
    .catch(() => {});

  const nowIso = new Date(ctx.now).toISOString();
  if (variant === "reminder") return patchJob(ctx, row, { reminder_sent_at: nowIso });
  // A new send replaces any time the cleaner suggested for the old one.
  await dismissJobNotices(ctx.userId, row.id, SUGGESTION_KIND).catch(() => {});
  return patchJob(ctx, row, {
    sent_at: nowIso,
    sent_cleaner_id: cleaner.id,
    sent_date: job.date,
    sent_start_time: job.time,
    confirm_status: "sent",
    responded_at: null,
    reminder_sent_at: null,
  });
}

// Tells the cleaner a sent clean is off (cancelled, or given to someone else).
async function noticeCleaner(ctx: Ctx, row: JobRow, kind: "cancelled" | "reassigned", ref: string): Promise<void> {
  const p = propertyOf(ctx, row.property_id);
  const cleaner = row.sent_cleaner_id ? ctx.cleaners[row.sent_cleaner_id] : undefined;
  if (!p || !cleaner?.email || !ctx.host) return;
  const host = ctx.host;
  const n = {
    kind,
    cleanerName: cleaner.name,
    propertyName: p.name,
    address: p.address,
    date: row.sent_date ?? row.date,
    time: row.sent_start_time,
    host,
  } as const;
  const sent = await once(ctx, { kind: `cleaner_${kind}`, ref, audience: "cleaner", jobId: row.id, propertyId: p.id }, () =>
    mail(ctx, {
      to: cleaner.email,
      replyTo: `${host.name.replace(/[<>",]/g, "")} <${host.email}>`,
      subject: cleanerNoticeSubject(n),
      html: buildCleanerNoticeEmail(n),
      text: buildCleanerNoticeText(n),
      key: `cleaner-${kind}-${ref}`,
      kind: `cleaner_${kind}`,
      audience: "cleaner",
      cleanerId: cleaner.id,
    })
  );
  if (sent) ctx.log.push(`cleaner:${kind}:${row.job_key}:${cleaner.email}`);
}

// ---------- Host actions ----------

export async function cancelJob(ctx: Ctx, row: JobRow, reason: "host" | "booking_cancelled" | "merged"): Promise<JobRow> {
  const updated = await patchJob(ctx, row, {
    status: "cancelled",
    cancelled_reason: reason,
    cancelled_at: new Date(ctx.now).toISOString(),
  });
  const agreed = row.confirm_status === "confirmed" && row.sent_cleaner_id;
  if ((row.sent_at || agreed) && row.confirm_status !== "declined") {
    await noticeCleaner(ctx, row, "cancelled", `${row.id}:${row.sent_at ?? row.responded_at}`);
  }
  return updated;
}

// A property's upcoming cleans that came from its calendar (not the ones
// the host added): what replacing or removing the calendar link affects.
export function upcomingCalendarCleans(ctx: Ctx, p: SchedulerProperty): JobRow[] {
  const today = todayIn(p.timeZone, ctx.now);
  return ctx.rows.filter((r) => r.property_id === p.id && r.source === "ical" && r.status === "scheduled" && !!r.booking_uid && r.date >= today);
}

// After the host replaced or removed a property's calendar link:
//   cancel  the old calendar's upcoming cleans are cancelled and any cleaner
//           they were sent to is told. Marked as the booking having gone, so
//           if the new link is the same calendar (a reset link), the next
//           sync brings back the cleans whose bookings are still there.
//   keep    they stay as they are, no longer tied to the old calendar's
//           bookings, so no sync cancels them; a booking in the new
//           calendar checking out that day takes the clean over.
// Cleans the host added themselves are never touched.
export async function settleCalendarCleans(ctx: Ctx, p: SchedulerProperty, decision: "cancel" | "keep"): Promise<number> {
  const rows = upcomingCalendarCleans(ctx, p);
  for (const row of rows) {
    if (decision === "cancel") await cancelJob(ctx, row, "booking_cancelled");
    else await patchJob(ctx, row, { booking_uid: null });
  }
  return rows.length;
}

// Sends the clean to the property's backup cleaner (or `cleanerId`). The
// cleaner it was with is told they're not needed, unless they declined.
export async function sendToOther(ctx: Ctx, row: JobRow, cleanerId: string): Promise<JobRow> {
  const previous = row;
  const assigned = await patchJob(ctx, row, { cleaner_id: cleanerId });
  const sent = await sendJob(ctx, assigned, { cleanerId, variant: "new" });
  if (previous.sent_at && previous.sent_cleaner_id && previous.sent_cleaner_id !== cleanerId && previous.confirm_status !== "declined") {
    await noticeCleaner(ctx, previous, "reassigned", `${previous.id}:${previous.sent_at}`).catch((err) =>
      console.error("Telling the previous cleaner failed:", err)
    );
  }
  return sent;
}

// A clean moving to `date`: never before its guests check out, and never
// onto a day that already has a clean at the property (one a day).
function checkNewDate(ctx: Ctx, p: SchedulerProperty, row: JobRow, date: string): void {
  const booking = row.booking_uid ? (ctx.bookings[p.id] ?? []).find((b) => b.uid === row.booking_uid) : undefined;
  if (booking && date < booking.end) {
    throw new SendBlockedError(`This clean can't be before the guests check out (${formatDate(booking.end)}).`, "before_checkout");
  }
  const other = ctx.rows.find((r) => r.property_id === p.id && r.status === "scheduled" && r.date === date && r.id !== row.id);
  if (other) {
    throw new SendBlockedError(`There's already a clean at ${p.name} on ${formatDate(date)}. Cancel or move that one first.`, "day_taken");
  }
}

// The next check-in a clean has to be done by: for a booking's clean, the
// one after its checkout (so moving the clean past it shows it won't be
// done in time); for one the host added, the next after its day.
function nextCheckInFor(ctx: Ctx, p: SchedulerProperty, row: JobRow, date: string): string | null {
  const bookings = ctx.bookings[p.id] ?? [];
  const booking = row.booking_uid ? bookings.find((b) => b.uid === row.booking_uid) : undefined;
  return booking ? nextCheckInAfter(bookings, booking.end, booking.uid) : nextCheckInAfter(bookings, date, row.booking_uid);
}

// The host edits a clean's date, time, duration, cleaner or note.
//  - Already agreed with the cleaner (`agreed`): it's confirmed straight
//    away and the cleaner is emailed the booking.
//  - Otherwise, if it had been sent: a new time goes to the cleaner to
//    confirm again, and a new cleaner gets the job (the old one is told).
// Either way a new date, time or cleaner clears a cleaner's "can't make
// it": that answer was about the old one.
export async function updateJob(
  ctx: Ctx,
  row: JobRow,
  patch: Partial<Pick<JobRow, "date" | "start_time" | "duration_minutes" | "cleaner_id" | "note">>,
  opts: { agreed?: boolean } = {}
): Promise<{ row: JobRow; emailed?: boolean }> {
  const p = propertyOf(ctx, row.property_id);
  if (!p) throw new SendBlockedError("This property no longer exists.");
  const values: Partial<JobRow> = { ...patch };
  if (patch.date && patch.date !== row.date) {
    checkNewDate(ctx, p, row, patch.date);
    values.next_check_in = nextCheckInFor(ctx, p, row, patch.date);
  }
  const before = toCleaningJob(row, p);
  if (opts.agreed && !toCleaningJob({ ...row, ...values } as JobRow, p).cleanerId) {
    throw new SendBlockedError("Choose the cleaner you agreed it with.", "no_cleaner");
  }
  let updated = await patchJob(ctx, row, values);
  const after = toCleaningJob(updated, p);
  const moved = after.date !== before.date || after.time !== before.time;
  const changed = moved || after.cleanerId !== before.cleanerId;
  const previousWhen = describeWhen(row.sent_date ?? before.date, row.sent_start_time ?? before.time);
  if (changed) await dismissJobNotices(ctx.userId, row.id, SUGGESTION_KIND).catch(() => {});

  const sentTo = row.sent_cleaner_id;
  const tellOldCleaner = async () => {
    if (sentTo && sentTo !== after.cleanerId && (row.sent_at || row.confirm_status === "confirmed") && row.confirm_status !== "declined") {
      await noticeCleaner(ctx, row, "reassigned", `${row.id}:${row.sent_at ?? row.responded_at}`).catch(() => {});
    }
  };

  if (opts.agreed) {
    await tellOldCleaner();
    return confirmJob(ctx, updated, changed ? "agreed" : "marked", moved ? previousWhen : undefined);
  }
  if (!row.sent_at) {
    // Never emailed, but marked confirmed or declined: a new date, time or
    // cleaner isn't agreed yet.
    if (changed && row.confirm_status) {
      await tellOldCleaner();
      updated = await patchJob(ctx, updated, { confirm_status: null, responded_at: null });
    }
    return { row: updated };
  }
  const declined = row.confirm_status === "declined";
  if (after.cleanerId && after.cleanerId !== sentTo && (!declined || changed)) {
    // A new cleaner: send it to them and let the old one know.
    updated = await sendJob(ctx, updated, { cleanerId: after.cleanerId, variant: "new" });
    await tellOldCleaner();
  } else if (after.cleanerId && (moved || (!declined && after.durationMinutes !== before.durationMinutes))) {
    updated = await sendJob(ctx, updated, { variant: "moved", previousWhen, countUsage: "best_effort" });
  } else if (declined && changed) {
    // No cleaner to send it to now: the old "can't make it" no longer applies.
    updated = await patchJob(ctx, updated, { confirm_status: null, responded_at: null });
  }
  return { row: updated };
}

// Marks a clean confirmed without the cleaner pressing anything:
//   marked     the host agreed it with them by phone or chat (no email)
//   agreed     as marked, after changing it: the cleaner is emailed the booking
//   suggested  the host accepted the time the cleaner suggested: emailed too
export async function confirmJob(
  ctx: Ctx,
  row: JobRow,
  how: "marked" | "agreed" | "suggested",
  previousWhen?: string
): Promise<{ row: JobRow; emailed?: boolean }> {
  const p = propertyOf(ctx, row.property_id);
  if (!p) throw new SendBlockedError("This property no longer exists.");
  const job = toCleaningJob(row, p);
  const cleaner = job.cleanerId ? ctx.cleaners[job.cleanerId] : undefined;
  if (!cleaner) throw new SendBlockedError("Assign a cleaner to this clean first.", "no_cleaner");
  const nowIso = new Date(ctx.now).toISOString();
  const updated = await patchJob(ctx, row, {
    confirm_status: "confirmed",
    responded_at: nowIso,
    sent_cleaner_id: cleaner.id,
    sent_date: job.date,
    sent_start_time: job.time,
    reminder_sent_at: null,
  });
  await dismissJobNotices(ctx.userId, row.id, SUGGESTION_KIND).catch(() => {});
  const when = describeWhen(job.date, job.time);
  await recordActivity({
    userId: ctx.userId,
    propertyId: p.id,
    type: "cleaning.confirmed",
    title:
      how === "suggested"
        ? `You accepted ${cleaner.name}'s suggested time: clean at ${p.name} moved to ${when}, confirmed`
        : how === "agreed"
          ? `Clean at ${p.name}, ${when}, confirmed with ${cleaner.name} (agreed with them)`
          : `You marked the clean at ${p.name}, ${when}, as confirmed with ${cleaner.name}`,
    link: cleanLink(p.id, row.job_key),
    key: `cleaning.confirmed:${row.id}:${nowIso}`,
  });
  if (how === "marked") return { row: updated };

  let emailed = false;
  if (ctx.host && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaner.email)) {
    const host = ctx.host;
    const b = {
      how,
      cleanerName: cleaner.name,
      propertyName: p.name,
      address: p.address,
      notes: p.notes,
      date: job.date,
      time: job.time,
      endTime: job.endTime,
      mustBeDoneBy: job.nextCheckIn ? describeWhen(job.nextCheckIn, p.checkinTime) : null,
      previousWhen,
      host,
    } as const;
    try {
      await mail(ctx, {
        to: cleaner.email,
        replyTo: `${host.name.replace(/[<>",]/g, "")} <${host.email}>`,
        subject: cleanerBookedSubject(b),
        html: buildCleanerBookedEmail(b),
        text: buildCleanerBookedText(b),
        key: `cleaner-booked-${row.id}-${job.date}-${job.time}-${cleaner.id}-${ctx.now}`,
        kind: "cleaner_booked",
        audience: "cleaner",
        cleanerId: cleaner.id,
      });
      emailed = true;
      ctx.log.push(`cleaner:booked:${row.job_key}:${cleaner.email}`);
    } catch (err) {
      console.error(`The booked email for clean ${row.id} failed:`, err);
    }
  }
  return { row: updated, emailed };
}

// The time the cleaner suggested when they said they can't make it, if the
// host hasn't dealt with it yet.
export async function openSuggestion(ctx: Ctx, row: JobRow): Promise<SuggestedTime | null> {
  if (row.confirm_status !== "declined") return null;
  const res = await supabaseRest(
    `cleaning_notices?user_id=eq.${ctx.userId}&job_id=eq.${row.id}&kind=eq.${SUGGESTION_KIND}&dismissed_at=is.null&select=message&order=created_at.desc&limit=1`,
    { method: "GET" }
  );
  const rows = (await res.json()) as { message: string }[];
  return rows[0] ? parseSuggestion(rows[0].message) : null;
}

// What accepting the suggested time would mean: blocked (it can't go
// there) or warnings the host should see first (won't finish before the
// next check-in, the cleaner is booked elsewhere then). The same checks
// as the dashboard's, so the bell's Accept warns too.
export async function checkSuggestion(
  ctx: Ctx,
  row: JobRow
): Promise<{ suggestion: SuggestedTime | null; blocked: string | null; warnings: string[] }> {
  const p = propertyOf(ctx, row.property_id);
  const s = await openSuggestion(ctx, row);
  if (!p || !s) return { suggestion: s, blocked: null, warnings: [] };
  const job = toCleaningJob(row, p);
  const bookings = ctx.bookings[p.id] ?? [];
  const moved = previewMove(job, p, bookings, s.date, s.time);
  const allJobs = ctx.rows.flatMap((r) => (r.id === row.id ? [] : jobOf(ctx, r) ?? []));
  const check = moveWarnings({
    job,
    moved,
    cleanerId: row.sent_cleaner_id ?? job.cleanerId,
    allJobs,
    properties: Object.fromEntries(ctx.properties.map((x) => [x.id, x])),
    cleaners: ctx.cleaners,
    bookings,
  });
  return { suggestion: s, ...check };
}

// The host accepts the cleaner's suggested time: the clean moves there and
// is confirmed (the cleaner proposed it), and they're emailed the booking.
export async function acceptSuggestion(ctx: Ctx, row: JobRow): Promise<{ row: JobRow; emailed?: boolean }> {
  const p = propertyOf(ctx, row.property_id);
  if (!p) throw new SendBlockedError("This property no longer exists.");
  const s = await openSuggestion(ctx, row);
  if (!s) throw new SendBlockedError("There's no suggested time to accept any more. It may already have been dealt with.", "no_suggestion");
  const before = toCleaningJob(row, p);
  const values: Partial<JobRow> = { start_time: s.time };
  if (s.date !== row.date) {
    checkNewDate(ctx, p, row, s.date);
    values.date = s.date;
    values.next_check_in = nextCheckInFor(ctx, p, row, s.date);
  }
  // The cleaner who suggested it does it.
  if (row.sent_cleaner_id && before.cleanerId !== row.sent_cleaner_id) values.cleaner_id = row.sent_cleaner_id;
  const moved = await patchJob(ctx, row, values);
  return confirmJob(ctx, moved, "suggested", describeWhen(before.date, before.time));
}

// ---------- Calendar sync ----------

export type SyncResult = { propertyId: string; ok: boolean; error?: string; errorType?: SyncErrorType; bookings?: number };

export async function syncProperty(
  ctx: Ctx,
  p: SchedulerProperty,
  fetcher: (url: string) => Promise<Booking[]> = fetchBookings
): Promise<SyncResult> {
  if (!p.icalUrl) return { propertyId: p.id, ok: true, bookings: 0 };
  const attemptAt = new Date(ctx.now).toISOString();
  let bookings: Booking[];
  try {
    bookings = await fetcher(p.icalUrl);
  } catch (err) {
    const error = err instanceof Error ? err.message : "Sync failed.";
    const type: SyncErrorType = err instanceof ICalFetchError ? err.type : "other";
    return syncFailed(ctx, p, attemptAt, type, error);
  }

  const previous = ctx.bookings[p.id] ?? [];
  const today = todayIn(p.timeZone, ctx.now);
  const futureJobs = ctx.rows.filter((r) => r.property_id === p.id && r.status === "scheduled" && r.booking_uid && r.date >= today);
  const reserved = bookings.filter((b) => b.kind === "reserved");
  // A calendar that suddenly comes back empty is more likely an Airbnb
  // hiccup than every booking being cancelled at once: keep the cleans.
  if (reserved.filter((b) => b.end >= today).length === 0 && futureJobs.length >= 2) {
    const error = "The calendar came back empty, so your cleans were left as they were. If your bookings really were all cancelled, cancel the cleans yourself.";
    return syncFailed(ctx, p, attemptAt, "empty", error);
  }

  await replaceBookings(ctx.userId, p.id, bookings);
  ctx.bookings[p.id] = bookings;
  // The first sync of a property only sets up its cleans: no "new" or
  // "cancelled" alerts about bookings that were there all along.
  const firstSync = !p.lastSyncedAt && !ctx.rows.some((r) => r.property_id === p.id && r.source === "ical");
  await reconcile(ctx, p, bookings, previous, firstSync);
  await patchProperty(ctx.userId, p.id, {
    last_synced_at: attemptAt,
    last_sync_attempt_at: attemptAt,
    last_sync_error: null,
    sync_fail_count: 0,
    sync_alerted_at: null,
  });
  await logSync(ctx.userId, { propertyId: p.id, at: attemptAt, ok: true, bookings: bookings.length }).catch((err) =>
    console.error(`Sync log for ${p.id} failed:`, err)
  );
  if (p.syncAlertedAt) await syncRecovered(ctx, p, attemptAt);
  p.lastSyncedAt = attemptAt;
  p.lastSyncError = null;
  p.syncFailCount = 0;
  p.syncAlertedAt = null;
  return { propertyId: p.id, ok: true, bookings: bookings.length };
}

// A failed sync: logged, counted, and once it counts as failing
// (lib/cleaning/syncHealth.ts) the host is told once.
async function syncFailed(ctx: Ctx, p: SchedulerProperty, attemptAt: string, type: SyncErrorType, error: string): Promise<SyncResult> {
  p.syncFailCount += 1;
  p.lastSyncError = error;
  await patchProperty(ctx.userId, p.id, { last_sync_error: error, last_sync_attempt_at: attemptAt, sync_fail_count: p.syncFailCount }).catch(() => {});
  await logSync(ctx.userId, { propertyId: p.id, at: attemptAt, ok: false, errorType: type, error }).catch((err) =>
    console.error(`Sync log for ${p.id} failed:`, err)
  );
  if (!p.syncAlertedAt && syncIsFailing(p, ctx.now)) {
    p.syncAlertedAt = attemptAt;
    await patchProperty(ctx.userId, p.id, { sync_alerted_at: attemptAt }).catch(() => {});
    const site = calendarPlatformOf(p.icalUrl) === "vrbo" ? "VRBO" : "Airbnb";
    const why =
      type === "link_invalid"
        ? `${site} doesn't recognise the calendar link any more (it may have been reset).`
        : type === "unreachable"
          ? `${site} hasn't answered for a while.`
          : type === "not_calendar"
            ? "The calendar link doesn't return a calendar."
            : error;
    await alertHost(
      ctx,
      {
        kind: "sync_failing",
        ref: `${p.id}:${attemptAt}`,
        propertyId: p.id,
        message: `Calendar sync failed for ${p.name}: ${why} New bookings won't get cleans until it's fixed. Paste a fresh calendar link on the property's page.`,
        dashboard: true,
      },
      {
        tone: "danger",
        badge: "Calendar sync failed",
        headline: `We can't sync ${p.name}'s calendar`,
        body: `${why} Until it's fixed, new bookings won't get cleans scheduled and changes won't reach your cleaners. Getting a fresh link from ${site} usually fixes it:`,
        details: [
          ["Property", p.name],
          ["Last good sync", p.lastSyncedAt ? describeInstant(p.lastSyncedAt) : "Never"],
          ...FRESH_LINK_STEPS.map((s, i): [string, string] => [`Step ${i + 1}`, s]),
        ],
        buttons: [{ label: "Open the property", url: `${ctx.siteUrl}/dashboard/properties/${p.id}` }],
      }
    );
  }
  return { propertyId: p.id, ok: false, error, errorType: type };
}

// Syncing works again: the "failed" notice goes, and the feed says so.
async function syncRecovered(ctx: Ctx, p: SchedulerProperty, at: string): Promise<void> {
  await dismissNotices(ctx.userId, p.id, "sync_failing").catch(() => {});
  await recordActivity({
    userId: ctx.userId,
    propertyId: p.id,
    type: "cleaning.sync_fixed",
    title: `Calendar sync for ${p.name} is working again`,
    link: toolLink("cleaning", p.id),
    key: `cleaning.sync_fixed:${p.id}:${at}`,
  });
}

// "Tue 17 Nov 2026, 9:05 pm" in New Zealand, for emails.
const describeInstant = (iso: string) =>
  new Intl.DateTimeFormat("en-NZ", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE }).format(new Date(iso));

// A property whose link was removed: nothing to sync, so nothing is failing.
async function clearSyncHealth(ctx: Ctx, p: SchedulerProperty): Promise<void> {
  if (!p.syncFailCount && !p.syncAlertedAt) return;
  await patchProperty(ctx.userId, p.id, { sync_fail_count: 0, sync_alerted_at: null, last_sync_error: null }).catch(() => {});
  await dismissNotices(ctx.userId, p.id, "sync_failing").catch(() => {});
  p.syncFailCount = 0;
  p.syncAlertedAt = null;
}

async function reconcile(ctx: Ctx, p: SchedulerProperty, bookings: Booking[], previous: Booking[], firstSync: boolean) {
  const today = todayIn(p.timeZone, ctx.now);
  const reserved = bookings.filter((b) => b.kind === "reserved").sort((a, b) => a.end.localeCompare(b.end));
  const rowsHere = () => ctx.rows.filter((r) => r.property_id === p.id);
  const liveOn = (date: string) => rowsHere().find((r) => r.status === "scheduled" && r.date === date);
  const reservedUids = new Set(reserved.map((b) => b.uid));
  const minDate = new Date(Date.parse(`${today}T00:00:00Z`) - KEEP_PAST_DAYS * 86_400_000).toISOString().slice(0, 10);

  for (const b of reserved) {
    const date = b.end;
    if (date < minDate) continue;
    const next = nextCheckInAfter(reserved, date, b.uid);
    const own = rowsHere().filter((r) => r.booking_uid === b.uid);
    const live = own.find((r) => r.status === "scheduled");
    const cancelledByBooking = own.find((r) => r.status === "cancelled" && r.cancelled_reason === "booking_cancelled");
    // The host cancelled this booking's clean themselves: it stays cancelled.
    if (!live && own.some((r) => r.status === "cancelled" && r.cancelled_reason === "host")) continue;

    if (live) {
      if (live.date === date) {
        if (live.next_check_in !== next) await patchJob(ctx, live, { next_check_in: next });
        continue;
      }
      if (date < today) continue; // a past checkout: leave it
      // The host moved this clean (or accepted the cleaner's time) and the
      // booking hasn't changed: it stays where they put it.
      const was = previous.find((x) => x.uid === b.uid);
      if (was && was.end === b.end) {
        if (live.next_check_in !== next) await patchJob(ctx, live, { next_check_in: next });
        continue;
      }
      await moveJob(ctx, p, live, date, next, firstSync);
      continue;
    }

    const other = liveOn(date);
    if (other) {
      // A clean the host added that day becomes this booking's clean.
      if (!other.booking_uid) await patchJob(ctx, other, { booking_uid: b.uid, next_check_in: next });
      // Another booking already checks out that day: an overlap, flagged below.
      continue;
    }

    if (cancelledByBooking && date >= today) {
      // The booking came back (or was cancelled by mistake): restore its clean.
      const restored = await patchJob(ctx, cancelledByBooking, {
        status: "scheduled",
        cancelled_reason: null,
        cancelled_at: null,
        date,
        next_check_in: next,
        sent_at: null,
        sent_cleaner_id: null,
        sent_date: null,
        sent_start_time: null,
        confirm_status: null,
        responded_at: null,
        reminder_sent_at: null,
      });
      await alertHost(
        ctx,
        { kind: "restored", ref: `${restored.id}:${date}`, jobId: restored.id, propertyId: p.id, message: `A booking at ${p.name} is back, so the clean on ${formatDate(date)} is back on.`, dashboard: true },
        null
      );
      continue;
    }

    const row = await insertJob(ctx, {
      property_id: p.id,
      source: "ical",
      booking_uid: b.uid,
      date,
      next_check_in: next,
    }).catch((err) => {
      console.error(`Creating the clean for ${p.id} on ${date} failed:`, err);
      return null;
    });
    if (!row) continue;
    const job = toCleaningJob(row, p);
    // A new booking's clean (not the ones a first sync brings in all at once).
    if (!firstSync) {
      await recordActivity({
        userId: ctx.userId,
        propertyId: p.id,
        type: "cleaning.new",
        title: `New booking at ${p.name}: clean on ${formatDate(date)}`,
        link: cleanLink(p.id, row.job_key),
        key: `cleaning.new:${row.id}`,
      });
    }
    const lastMinute = !firstSync && job.startMs > ctx.now && job.startMs - ctx.now <= URGENT_WITHIN_MS;
    if (lastMinute) {
      const urgent = await patchJob(ctx, row, { urgent: true });
      const cleaner = job.cleanerId ? ctx.cleaners[job.cleanerId] : undefined;
      const message = `Last-minute booking at ${p.name}: a clean is needed ${dayPossessive(date, ctx.now).replace(/'s$/, "")} (${describeWhen(date, job.time)}).`;
      // The dashboard shows it as a live alert (cleaningAlerts), so no notice too.
      await alertHost(ctx, { kind: "urgent", ref: urgent.id, jobId: urgent.id, propertyId: p.id, message }, {
        tone: "danger",
        badge: "Last-minute booking",
        headline: `Clean needed at ${p.name} ${dayPossessive(date, ctx.now).replace(/'s$/, "")}`,
        body:
          p.bookingMode === "automatic" && cleaner
            ? `a new booking means a clean within 48 hours. We've emailed it to ${cleaner.name} straight away.`
            : `a new booking means a clean within 48 hours. ${cleaner ? `Send it to ${cleaner.name}` : "Assign a cleaner"} as soon as you can.`,
        details: jobDetails(job, p, cleaner),
        buttons: [{ label: "Open the Cleaning Scheduler", url: dashboardUrl(ctx) }],
      });
    }
  }

  // Bookings gone from the calendar (cancelled): their future cleans go too.
  for (const row of rowsHere()) {
    if (row.status !== "scheduled" || !row.booking_uid || reservedUids.has(row.booking_uid)) continue;
    if (row.date < today) continue; // Airbnb drops past bookings from the feed
    const wasThere = previous.some((b) => b.uid === row.booking_uid);
    if (row.source === "manual") {
      // A clean the host added stays; it's just no longer tied to the booking.
      await patchJob(ctx, row, { booking_uid: null });
      continue;
    }
    const job = toCleaningJob(row, p);
    const cleaner = row.sent_cleaner_id ? ctx.cleaners[row.sent_cleaner_id] : undefined;
    await cancelJob(ctx, row, "booking_cancelled");
    if (firstSync && !wasThere) continue;
    await alertHost(
      ctx,
      {
        kind: "cancelled",
        ref: row.id,
        jobId: row.id,
        propertyId: p.id,
        message: `A booking at ${p.name} was cancelled, so the clean on ${formatDate(row.date)} is cancelled${row.sent_at && cleaner ? ` and ${cleaner.name} has been told` : ""}.`,
        dashboard: true,
      },
      {
        tone: "info",
        badge: "Clean cancelled",
        headline: `Clean cancelled at ${p.name}, ${formatDate(row.date)}`,
        body: `the booking checking out that day was cancelled on Airbnb, so its clean is cancelled.${row.sent_at && cleaner ? ` We've emailed ${cleaner.name} to let them know.` : ""}`,
        details: jobDetails(job, p, cleaner),
        buttons: [{ label: "Open the Cleaning Scheduler", url: dashboardUrl(ctx) }],
      }
    );
  }

  // Manual cleans: keep their next check-in current.
  for (const row of rowsHere()) {
    if (row.status !== "scheduled" || row.booking_uid) continue;
    const next = nextCheckInAfter(bookings, row.date, null);
    if (row.next_check_in !== next) await patchJob(ctx, row, { next_check_in: next });
  }

  // Overlapping stays: almost always a double booking.
  for (const [a, b] of overlappingStays(bookings)) {
    if (a.end < today && b.end < today) continue;
    const message = `Likely double booking at ${p.name}: stays ${formatDate(a.start)} to ${formatDate(a.end)} and ${formatDate(b.start)} to ${formatDate(b.end)} overlap.`;
    // Shown on the dashboard as a live alert (cleaningAlerts) while it lasts.
    await alertHost(ctx, { kind: "double_booking", ref: `${p.id}:${a.uid}:${b.uid}`, propertyId: p.id, message }, {
      tone: "danger",
      badge: "Possible double booking",
      headline: `Two bookings overlap at ${p.name}`,
      body: "your Airbnb calendar shows two stays at the same time. Check Airbnb (and any other sites you list on) straight away.",
      details: [
        ["Property", p.name],
        ["First stay", `${formatDate(a.start)} to ${formatDate(a.end)}`],
        ["Second stay", `${formatDate(b.start)} to ${formatDate(b.end)}`],
      ],
      buttons: [{ label: "Open the Cleaning Scheduler", url: dashboardUrl(ctx) }],
    });
  }
}

// A booking's dates changed: its clean moves with it. A clean on the new
// day that the host added is replaced by this one.
async function moveJob(ctx: Ctx, p: SchedulerProperty, row: JobRow, date: string, next: string | null, firstSync: boolean) {
  const clash = ctx.rows.find((r) => r.property_id === p.id && r.status === "scheduled" && r.date === date && r.id !== row.id);
  if (clash) await cancelJob(ctx, clash, "merged");
  const before = toCleaningJob(row, p);
  let moved = await patchJob(ctx, row, { date, next_check_in: next });
  const after = toCleaningJob(moved, p);
  if (after.startMs > ctx.now && after.startMs - ctx.now <= URGENT_WITHIN_MS) moved = await patchJob(ctx, moved, { urgent: true });
  if (firstSync) return;

  const cleaner = row.sent_cleaner_id ? ctx.cleaners[row.sent_cleaner_id] : undefined;
  let told = false;
  if (row.sent_at && row.confirm_status !== "declined" && cleaner) {
    try {
      const current = moved;
      told = await once(
        ctx,
        { kind: "moved_send", ref: `${row.id}:${date}:${after.time}`, audience: "cleaner", jobId: row.id, propertyId: p.id },
        async () => {
          moved = await sendJob(ctx, current, {
            cleanerId: cleaner.id,
            variant: "moved",
            previousWhen: describeWhen(row.sent_date ?? before.date, row.sent_start_time ?? before.time),
            countUsage: "best_effort",
          });
        }
      );
    } catch (err) {
      console.error(`Telling the cleaner about the moved clean ${row.id} failed:`, err);
    }
  }
  await alertHost(
    ctx,
    {
      kind: "moved",
      ref: `${row.id}:${date}`,
      jobId: row.id,
      propertyId: p.id,
      message: `A booking at ${p.name} changed, so its clean moved from ${formatDate(before.date)} to ${formatDate(date)}${told && cleaner ? `. ${cleaner.name} has been asked to confirm the new date` : ""}.`,
      dashboard: true,
    },
    {
      tone: "info",
      badge: "Clean moved",
      headline: `Clean at ${p.name} moved to ${formatDate(date)}`,
      body: `a booking's dates changed on Airbnb, so its clean moved from ${formatDate(before.date)} to ${formatDate(date)}.${told && cleaner ? ` We've emailed ${cleaner.name} the new date to confirm.` : ""}`,
      details: jobDetails(after, p, cleaner),
      buttons: [{ label: "Open the Cleaning Scheduler", url: dashboardUrl(ctx) }],
    }
  );
}

// ---------- Processing: sending, reminders, alerts ----------

export async function processJobs(ctx: Ctx): Promise<void> {
  for (const row of [...ctx.rows]) {
    if (row.status !== "scheduled" || row.done) continue;
    const p = propertyOf(ctx, row.property_id);
    if (!p) continue;
    const job = toCleaningJob(row, p);
    if (job.startMs <= ctx.now) continue;
    try {
      await processJob(ctx, p, row, job);
    } catch (err) {
      console.error(`Processing clean ${row.id} failed:`, err);
    }
  }
}

async function processJob(ctx: Ctx, p: SchedulerProperty, row: JobRow, job: CleaningJob) {
  const untilStart = job.startMs - ctx.now;
  const day = dayPossessive(job.date, ctx.now);

  // Automatic mode: new cleans from bookings go straight to the cleaner.
  // (Cleans the host adds are sent from the form.)
  if (p.bookingMode === "automatic" && row.source === "ical" && !row.sent_at && job.cleanerId && row.confirm_status !== "confirmed") {
    try {
      // Claimed first, so two runs at once can't both send it.
      const current = row;
      await once(
        ctx,
        { kind: "auto_send", ref: `${row.id}:${job.cleanerId}:${job.date}:${job.time}`, audience: "cleaner", jobId: row.id, propertyId: p.id },
        async () => {
          row = await sendJob(ctx, current, { variant: "new" });
        }
      );
      job = toCleaningJob(row, p);
    } catch (err) {
      if (err instanceof SendBlockedError) {
        await alertHost(
          ctx,
          { kind: "auto_send_blocked", ref: `${row.id}:${err.code}`, jobId: row.id, propertyId: p.id, message: `${capital(day)} clean at ${p.name} couldn't be sent automatically: ${err.message}`, dashboard: true },
          null
        );
      } else throw err;
    }
  }

  // Waiting for the cleaner: remind them, then tell the host.
  if (row.sent_at && (row.confirm_status === "sent" || row.confirm_status === "no_response")) {
    const sentMs = Date.parse(row.sent_at);
    const cleaner = row.sent_cleaner_id ? ctx.cleaners[row.sent_cleaner_id] : undefined;
    const name = cleaner?.name ?? "Your cleaner";
    const backup = p.backupCleanerId && p.backupCleanerId !== row.sent_cleaner_id ? ctx.cleaners[p.backupCleanerId] : undefined;
    const buttons = [
      ...(backup ? [{ label: `Send to backup cleaner (${backup.name})`, url: `${dashboardUrl(ctx)}&backup=${encodeURIComponent(row.job_key)}` }] : []),
      { label: "Open the Cleaning Scheduler", url: dashboardUrl(ctx) },
    ];

    if (!row.reminder_sent_at && ctx.now >= reminderDueMs(sentMs, job.startMs, p.confirmWithinHours)) {
      const ref = `${row.id}:${row.sent_at}`;
      if (await claimNotice(ctx.userId, { kind: "reminder", ref, audience: "cleaner", jobId: row.id, propertyId: p.id })) {
        try {
          row = await sendJob(ctx, row, { variant: "reminder", countUsage: "best_effort" });
          await markNoticeEmailed(ctx.userId, "reminder", ref).catch(() => {});
        } catch (err) {
          await releaseNotice(ctx.userId, "reminder", ref).catch(() => {});
          throw err;
        }
      }
    }

    if (row.reminder_sent_at && ctx.now >= hostAlertDueMs(Date.parse(row.reminder_sent_at), job.startMs)) {
      if (row.confirm_status !== "no_response") row = await patchJob(ctx, row, { confirm_status: "no_response" });
      await alertHost(ctx, { kind: "no_response", ref: `${row.id}:${row.sent_at}`, jobId: row.id, propertyId: p.id }, {
        tone: "danger",
        badge: "Not confirmed",
        headline: `${name} hasn't confirmed ${day} clean at ${p.name}`,
        body: `we emailed ${firstName(name)} the job and a reminder, but they haven't confirmed yet.${backup ? ` You can send it to your backup cleaner, ${backup.name}, with one click.` : " You may want to call them or arrange someone else."}`,
        details: jobDetails(job, p, cleaner),
        buttons,
      });
    }

    if (untilStart <= SOON_MS) {
      await alertHost(ctx, { kind: "unconfirmed_24h", ref: `${row.id}:${row.sent_at}`, jobId: row.id, propertyId: p.id }, {
        tone: "danger",
        badge: "Clean within 24 hours",
        headline: `${capital(day)} clean at ${p.name} still isn't confirmed`,
        body: `${firstName(name)} hasn't confirmed the clean, and it's less than 24 hours away.${backup ? ` You can send it to your backup cleaner, ${backup.name}.` : ""}`,
        details: jobDetails(job, p, cleaner),
        buttons,
      });
    }
  }

  // No cleaner, or not sent, within 48 hours. (A last-minute booking's
  // alert already said so.)
  // (A clean the host marked confirmed was agreed without an email.)
  if ((!job.cleanerId || (!row.sent_at && row.confirm_status !== "confirmed")) && untilStart <= 48 * HOUR_MS && !row.urgent) {
    const cleaner = job.cleanerId ? ctx.cleaners[job.cleanerId] : undefined;
    await alertHost(ctx, { kind: "unassigned_48h", ref: `${row.id}:${job.date}`, jobId: row.id, propertyId: p.id }, {
      tone: "danger",
      badge: cleaner ? "Not sent" : "No cleaner",
      headline: cleaner
        ? `${capital(day)} clean at ${p.name} hasn't been sent to ${cleaner.name}`
        : `No cleaner for ${day} clean at ${p.name}`,
      body: cleaner
        ? `the clean is less than 48 hours away and ${cleaner.name} hasn't been sent it yet.`
        : "the clean is less than 48 hours away and no cleaner is assigned.",
      details: jobDetails(job, p, cleaner),
      buttons: [{ label: cleaner ? "Send it now" : "Assign a cleaner", url: dashboardUrl(ctx) }],
    });
  }
}

// ---------- A cleaner's answer ----------

export type ResponseCheck =
  | { ok: true; row: JobRow }
  | { ok: false; status: number; error: string }
  | { ok: "legacy" }; // a job from before cleaning_jobs, handled the old way

// Whether a confirm/decline link still matches the clean: not cancelled,
// not moved since it was sent, and still with this cleaner.
export async function checkResponse(
  jobKey: string,
  token: { date: string; time: string | null; cleanerEmail: string }
): Promise<ResponseCheck> {
  const res = await supabaseRest(`cleaning_jobs?job_key=eq.${encodeURIComponent(jobKey)}&select=*&limit=2`, { method: "GET" });
  const rows = (await res.json()) as JobRow[];
  if (rows.length !== 1) return { ok: "legacy" };
  const row = rows[0];
  if (row.status === "cancelled") return { ok: false, status: 410, error: "This clean has been cancelled, so you don't need to go." };
  if (row.date !== token.date || (token.time && row.sent_start_time && token.time !== row.sent_start_time)) {
    return { ok: false, status: 409, error: "This clean has changed since this email. Please use the newest email from your host." };
  }
  if (row.sent_cleaner_id) {
    const cleaners = (await (
      await supabaseRest(`cleaners?id=eq.${row.sent_cleaner_id}&user_id=eq.${row.user_id}&select=email`, { method: "GET" })
    ).json()) as { email: string }[];
    const sentTo = cleaners[0]?.email;
    if (sentTo && sentTo.toLowerCase() !== token.cleanerEmail.toLowerCase()) {
      return { ok: false, status: 409, error: "This clean has been given to another cleaner, so you don't need to do anything." };
    }
  }
  return { ok: true, row };
}

// Records the answer on the job and, for a decline, alerts the host straight away.
export async function recordResponse(
  row: JobRow,
  action: "confirm" | "decline",
  message: string,
  siteUrl: string,
  suggested: { date: string; time: string } | null = null
): Promise<{ hostAlerted: boolean }> {
  const ctx = await hostContext(row.user_id, siteUrl);
  const current = ctx.rows.find((r) => r.id === row.id) ?? row;
  const updated = await patchJob(ctx, current, {
    confirm_status: action === "confirm" ? "confirmed" : "declined",
    responded_at: new Date(ctx.now).toISOString(),
  });
  const p = propertyOf(ctx, row.property_id);
  const job = p ? jobOf(ctx, updated) : null;
  if (action === "confirm") {
    if (p && job) {
      const who = row.sent_cleaner_id ? ctx.cleaners[row.sent_cleaner_id]?.name : undefined;
      await recordActivity({
        userId: ctx.userId,
        propertyId: p.id,
        type: "cleaning.confirmed",
        title: `${who ?? "Your cleaner"} confirmed ${dayPossessive(job.date, ctx.now)} clean at ${p.name}`,
        link: cleanLink(p.id, row.job_key),
        key: `cleaning.confirmed:${row.id}:${row.sent_at}`,
      });
    }
    return { hostAlerted: false };
  }

  if (!p || !job) return { hostAlerted: false };
  const cleaner = row.sent_cleaner_id ? ctx.cleaners[row.sent_cleaner_id] : undefined;
  const backup = p.backupCleanerId && p.backupCleanerId !== row.sent_cleaner_id ? ctx.cleaners[p.backupCleanerId] : undefined;
  const day = dayPossessive(job.date, ctx.now);
  const name = cleaner?.name ?? "Your cleaner";
  const ref = `${row.id}:${row.sent_at}`;
  if (suggested) {
    // Kept until the host accepts or ignores it (or the clean changes).
    await claimNotice(ctx.userId, {
      kind: SUGGESTION_KIND,
      ref,
      audience: "host",
      jobId: row.id,
      propertyId: p.id,
      message: suggestionMessage({ ...suggested, note: message, cleanerName: name }),
    });
  }
  await alertHost(ctx, { kind: "declined", ref, jobId: row.id, propertyId: p.id, activity: suggested ? "cleaning.suggested" : undefined }, {
    tone: "danger",
    badge: suggested ? "New time suggested" : "Can't make it",
    headline: suggested ? `${suggestionHeadline(name, job.date, suggested)} at ${p.name}` : `${name} can't do ${day} clean at ${p.name}`,
    body: suggested
      ? `${firstName(name)} can't make the clean${message ? ` ("${message}")` : ""}, but could do ${shortWhen(suggested.date, suggested.time)} instead. Accept it in the Cleaning Scheduler and it's booked${backup ? `, or send the clean to your backup cleaner, ${backup.name}` : ""}.`
      : `${cleaner ? firstName(cleaner.name) : "Your cleaner"} declined the clean${message ? `: "${message}"` : "."}${backup ? ` You can send it to your backup cleaner, ${backup.name}, with one click.` : " You'll need to arrange someone else."}`,
    details: suggested ? [...jobDetails(job, p, cleaner), ["Suggested instead", shortWhen(suggested.date, suggested.time)]] : jobDetails(job, p, cleaner),
    buttons: [
      ...(suggested ? [{ label: "Review the suggested time", url: `${dashboardUrl(ctx)}&suggestion=${encodeURIComponent(row.job_key)}` }] : []),
      ...(backup ? [{ label: `Send to backup cleaner (${backup.name})`, url: `${dashboardUrl(ctx)}&backup=${encodeURIComponent(row.job_key)}` }] : []),
      ...(suggested ? [] : [{ label: "Open the Cleaning Scheduler", url: dashboardUrl(ctx) }]),
    ],
  });
  return { hostAlerted: ctx.log.some((l) => l.startsWith("host:declined")) };
}

// ---------- One host ----------

export type RunResult = { syncs: SyncResult[]; log: string[] };

// Syncs the host's calendars (all, or just `propertyIds`) and processes
// their cleans.
export async function runHost(
  userId: string,
  opts: { siteUrl: string; now?: number; propertyIds?: string[]; fetcher?: (url: string) => Promise<Booking[]> }
): Promise<RunResult> {
  const ctx = await hostContext(userId, opts.siteUrl, opts.now);
  const syncs: SyncResult[] = [];
  for (const p of ctx.properties) {
    if (opts.propertyIds && !opts.propertyIds.includes(p.id)) continue;
    if (!p.icalUrl) {
      await clearSyncHealth(ctx, p);
      continue;
    }
    syncs.push(await syncProperty(ctx, p, opts.fetcher).catch((err) => ({ propertyId: p.id, ok: false, error: String(err) })));
  }
  await processJobs(ctx);
  return { syncs, log: ctx.log };
}
