"use client";

import { useState } from "react";
import { AlertTriangle, BadgeCheck, CalendarClock, Check, Loader2, MessageCircle, Pencil, Send, Trash2, UserPlus, X, Zap } from "lucide-react";
import type { Booking, Cleaner, CleanerResponse, CleanerSuggestion, CleaningJob, SchedulerProperty, UnreadSummary } from "@/lib/cleaning/types";
import { moveWarnings, previewMove } from "@/lib/cleaning/jobs";
import { shortWhen, suggestedShort } from "@/lib/cleaning/suggestion";
import { formatDateTime, formatTime } from "@/lib/cleaning/dates";
import { formatDuration } from "./PropertySettings";
import { inputClass, smallButton } from "./ui";

export type SendState = { status: "sending" | "error"; error?: string };

export type JobPatch = {
  date?: string;
  time?: string | null;
  durationMinutes?: number | null;
  cleanerId?: string | null;
  note?: string;
  // Already agreed with the cleaner: confirmed straight away.
  agreed?: boolean;
};

export type JobActions = {
  properties: Record<string, SchedulerProperty>;
  cleaners: Record<string, Cleaner>;
  responses: Record<string, CleanerResponse>; // latest cleaner response by job id
  unread: Record<string, UnreadSummary>; // unread cleaner messages by job id
  onMessage: (job: CleaningJob) => void; // opens the chat
  send: Record<string, SendState>;
  hostReady: boolean; // host details filled in, so jobs can be sent
  // Same cleaner, same time, another property: by job id.
  conflicts: Record<string, CleaningJob[]>;
  // Jobs whose booking overlaps another stay (a likely double booking).
  doubleBooked: Set<string>;
  allJobs: CleaningJob[];
  onToggleDone: (job: CleaningJob) => void;
  onSend: (job: CleaningJob) => void;
  onSendTo: (job: CleaningJob, cleanerId: string) => void; // the backup cleaner
  onCancel: (job: CleaningJob) => Promise<void>;
  onUpdate: (job: CleaningJob, patch: JobPatch) => Promise<void>;
};

export type Tone = "green" | "amber" | "red" | "purple" | "grey";

// A clean's status as one word or two, coloured: green when it's sorted,
// amber while waiting on someone, red when the host must act.
export function jobStatus(job: CleaningJob): { label: string; tone: Tone } {
  if (job.status === "cancelled") return { label: "Cancelled", tone: "grey" };
  if (job.done) return { label: "Done", tone: "grey" };
  if (!job.cleanerId) return { label: "No cleaner", tone: "red" };
  if (job.confirmStatus === "declined" && job.suggested) {
    return { label: `New time suggested: ${suggestedShort(job.suggested.date, job.suggested.time)}`, tone: "purple" };
  }
  if (job.confirmStatus === "declined") return { label: "Can't make it", tone: "red" };
  if (!job.fits) return { label: "Won't finish in time", tone: "red" };
  if (job.confirmStatus === "no_response") return { label: "No response", tone: "amber" };
  if (job.confirmStatus === "confirmed") return { label: "Confirmed", tone: "green" };
  if (job.confirmStatus === "sent") return { label: "Waiting", tone: "amber" };
  return { label: "Not sent", tone: "amber" };
}

export const TONE_CLASS: Record<Tone, string> = {
  green: "bg-emerald-50 border-emerald-200 text-emerald-900",
  amber: "bg-amber-50 border-amber-200 text-amber-900",
  red: "bg-red-50 border-red-200 text-red-900",
  purple: "bg-purple-50 border-purple-300 text-purple-900",
  grey: "bg-gray-50 border-gray-200 text-gray-500",
};

export const TONE_DOT: Record<Tone, string> = {
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-red-600",
  purple: "bg-purple-600",
  grey: "bg-gray-400",
};

const CANCEL_REASON: Record<string, string> = {
  booking_cancelled: "Booking cancelled on Airbnb",
  host: "Cancelled by you",
  merged: "Replaced by the booking's clean that day",
};

function turnoverLabel(job: CleaningJob): string {
  if (job.turnoverDays === null) return "Open";
  if (job.turnoverDays < 0) return "Next guests arrive first";
  if (job.sameDay) return "Same day";
  return `${job.turnoverDays} day${job.turnoverDays === 1 ? "" : "s"}`;
}


const tagClass = "inline-flex items-center gap-1 text-[10px] font-display font-bold uppercase tracking-wide px-2 py-0.5 rounded-full";

// Everything about one clean, in the side panel: when, the next check-in,
// the cleaner and their answer, what was sent, and every action.
export default function JobDetails({
  job,
  startEditing = false,
  properties,
  cleaners,
  send,
  hostReady,
  responses,
  unread,
  conflicts,
  doubleBooked,
  allJobs,
  onMessage,
  onToggleDone,
  onSend,
  onSendTo,
  onCancel,
  onUpdate,
  bookings,
  suggestion,
  onAcceptSuggestion,
  onIgnoreSuggestion,
  onMarkConfirmed,
}: {
  job: CleaningJob;
  startEditing?: boolean;
  bookings: Booking[]; // the property's, for moving the clean
  suggestion?: CleanerSuggestion; // the time the cleaner suggested instead
  onAcceptSuggestion: (job: CleaningJob) => void;
  onIgnoreSuggestion: (job: CleaningJob) => void;
  onMarkConfirmed: (job: CleaningJob) => void;
} & JobActions) {
  const [editing, setEditing] = useState(startEditing);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const property = properties[job.propertyId];
  const cleaner = job.cleanerId ? cleaners[job.cleanerId] : undefined;
  const sending = send[job.id];
  const done = job.done;
  const cancelled = job.status === "cancelled";
  // The cleaner's answer to the latest send (not an older one, e.g. from
  // a cleaner who declined before it went to the backup).
  const latest = responses[job.id];
  // Only while it still stands: a "can't make it" is replaced by a new time
  // or by the host marking it confirmed.
  const response =
    latest &&
    (!job.sentAt || Date.parse(latest.respondedAt) >= Date.parse(job.sentAt)) &&
    (latest.action === "decline" ? job.confirmStatus === "declined" : job.confirmStatus === "confirmed")
      ? latest
      : undefined;
  const unreadCount = unread[job.id]?.count ?? 0;
  const manual = job.source === "manual";
  const status = jobStatus(job);
  const clashes = conflicts[job.id] ?? [];
  const backup =
    property?.backupCleanerId && property.backupCleanerId !== job.sentCleanerId ? cleaners[property.backupCleanerId] : undefined;
  const needsBackup = job.confirmStatus === "declined" || job.confirmStatus === "no_response";
  const noCleanerHint = manual ? "Edit this clean to assign a cleaner" : "Assign a cleaner (edit this clean, or set the property's default)";
  const outline = `${smallButton} min-h-10 px-4 bg-white border border-gray-300 text-gray-900 hover:bg-gray-50`;

  return (
    <div id={`job-${job.id}`} className="space-y-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`${tagClass} border ${TONE_CLASS[status.tone]}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden /> {status.label}
        </span>
        {!cancelled && job.urgent && (
          <span className={`${tagClass} bg-amber-500 text-white`}>
            <Zap size={10} /> Urgent
          </span>
        )}
        {!cancelled && job.sameDay && (
          <span className={`${tagClass} bg-red-600 text-white`}>
            <AlertTriangle size={10} /> Same-day turnover
          </span>
        )}
        {!cancelled && doubleBooked.has(job.id) && (
          <span className={`${tagClass} bg-red-600 text-white`}>
            <AlertTriangle size={10} /> Possible double booking
          </span>
        )}
        {!cancelled && clashes.length > 0 && (
          <span className={`${tagClass} bg-amber-100 text-amber-900`}>
            <AlertTriangle size={10} /> Cleaner double-booked
          </span>
        )}
        {manual && <span className={`${tagClass} bg-gray-100 text-gray-700`}>Added by you</span>}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div className="col-span-2">
          <dt className="text-xs text-gray-500">Clean</dt>
          <dd className="text-gray-900 font-medium">
            {formatTime(job.time)} to {formatTime(job.endTime)}
            <span className="text-gray-500 font-normal"> ({formatDuration(job.durationMinutes)})</span>
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-xs text-gray-500">Must be done by (next check-in)</dt>
          <dd className={`font-medium ${!job.fits ? "text-red-700" : "text-gray-900"}`}>
            {job.mustBeDoneBy ? formatDateTime(job.mustBeDoneBy) : "No next booking"}
          </dd>
          {!cancelled && !job.fits && (
            <p className="mt-1 flex items-start gap-1.5 text-xs text-red-700">
              <AlertTriangle size={13} className="shrink-0 mt-px" /> This clean won&apos;t finish before the next guests
              arrive. Start earlier or shorten it.
            </p>
          )}
        </div>
        <div>
          <dt className="text-xs text-gray-500">Turnover window</dt>
          <dd className={`font-medium ${job.sameDay ? "text-red-700" : "text-gray-900"}`}>{turnoverLabel(job)}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500">Cleaner</dt>
          <dd className={cleaner ? "text-gray-900 font-medium" : "text-red-700 font-medium"}>{cleaner?.name ?? "Not assigned"}</dd>
        </div>
      </dl>

      {job.note && <p className="text-sm text-gray-700">Note: {job.note}</p>}
      {cancelled && job.cancelledReason && <p className="text-sm text-gray-600">{CANCEL_REASON[job.cancelledReason]}</p>}
      {!cancelled && clashes.length > 0 && cleaner && (
        <p className="text-sm text-amber-900">
          {cleaner.name} is also booked at{" "}
          {clashes.map((c) => `${properties[c.propertyId]?.name ?? "another property"} (${formatTime(c.time)} to ${formatTime(c.endTime)})`).join(", ")}.
        </p>
      )}

      {/* Confirmation status and history */}
      {!cancelled && (job.sentAt || response || job.confirmStatus === "confirmed" || sending?.status === "error") && (
        <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm space-y-1.5">
          {sending?.status === "error" && (
            <p className="flex items-start gap-1.5 text-red-700">
              <AlertTriangle size={13} className="shrink-0 mt-0.5" /> {sending.error}
            </p>
          )}
          {job.sentAt && (
            <p className="text-gray-700">
              Sent to {(job.sentCleanerId && cleaners[job.sentCleanerId]?.name) || "cleaner"} {formatDateTime(job.sentAt)}
            </p>
          )}
          {job.reminderSentAt && <p className="text-gray-700">Reminded to confirm {formatDateTime(job.reminderSentAt)}</p>}
          {response ? (
            <p className={`whitespace-pre-line ${response.action === "confirm" ? "text-emerald-800" : "text-red-800"}`}>
              {response.action === "confirm"
                ? `${response.cleanerName} confirmed ${formatDateTime(response.respondedAt)}${response.message ? `: "${response.message}"` : ""}`
                : `${response.cleanerName} can't make it (${formatDateTime(response.respondedAt)}). Reason: ${response.message || "none given"}`}
            </p>
          ) : job.confirmStatus === "confirmed" && job.respondedAt ? (
            <p className="text-emerald-800">Confirmed {formatDateTime(job.respondedAt)}</p>
          ) : job.respondedAt ? (
            <p className="text-gray-700">Answered {formatDateTime(job.respondedAt)}</p>
          ) : job.confirmStatus === "sent" ? (
            <p className="text-amber-900">Waiting for the cleaner to confirm.</p>
          ) : job.confirmStatus === "no_response" ? (
            <p className="text-amber-900">No answer from the cleaner yet.</p>
          ) : null}
        </div>
      )}

      {/* The cleaner can't make it but suggested another time. */}
      {!cancelled && suggestion && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 space-y-3" data-suggestion>
          <p className="flex items-start gap-2">
            <CalendarClock size={16} className="shrink-0 mt-0.5" />
            <span>
              <strong>{suggestion.cleanerName || "Your cleaner"}</strong> suggested <strong>{shortWhen(suggestion.date, suggestion.time)}</strong>{" "}
              instead. Accept it and the clean moves there, confirmed.
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => onAcceptSuggestion(job)} className={`${smallButton} min-h-10 px-4 bg-gray-900 text-white hover:bg-gray-800`}>
              <Check size={13} /> Accept
            </button>
            {backup && (
              <button onClick={() => onSendTo(job, backup.id)} disabled={!hostReady} className={outline}>
                <UserPlus size={13} /> Send to backup cleaner ({backup.name})
              </button>
            )}
            <button onClick={() => onIgnoreSuggestion(job)} className={outline}>
              Ignore
            </button>
          </div>
        </div>
      )}

      {/* Why sending is blocked. */}
      {cancelled ? null : !cleaner ? (
        <p className="text-xs text-gray-500">{noCleanerHint} to send the job.</p>
      ) : !property?.address ? (
        <p className="text-xs text-gray-500">Add this property&apos;s street address to send the job.</p>
      ) : !hostReady ? (
        <p className="text-xs text-gray-500">Add your name, email and phone under Cleaners → Your details to send the job.</p>
      ) : null}

      {!cancelled && (
        <div className="flex flex-wrap items-center gap-2">
          {needsBackup && backup && !suggestion && (
            <button
              onClick={() => onSendTo(job, backup.id)}
              disabled={!hostReady || sending?.status === "sending"}
              className={`${smallButton} min-h-10 px-4 bg-red-600 text-white hover:bg-red-700`}
            >
              <UserPlus size={13} /> Send to backup cleaner ({backup.name})
            </button>
          )}
          <button
            onClick={() => onSend(job)}
            disabled={!cleaner || !property?.address || !hostReady || sending?.status === "sending"}
            title={
              !cleaner
                ? noCleanerHint
                : !property?.address
                  ? "Add this property's street address first"
                  : !hostReady
                    ? "Add your details first"
                    : `Email ${cleaner.email}`
            }
            className={`${smallButton} min-h-10 px-4 bg-gray-900 text-white hover:bg-gray-800`}
          >
            {sending?.status === "sending" ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            {job.sentAt && job.sentCleanerId === job.cleanerId ? "Resend" : "Send to cleaner"}
          </button>
          <button
            onClick={() => onMessage(job)}
            disabled={!cleaner || !hostReady}
            title={!cleaner ? noCleanerHint : !hostReady ? "Add your details first" : `Chat with ${cleaner.name}`}
            className={`${outline} relative`}
          >
            <MessageCircle size={13} /> Message
            {unreadCount > 0 && (
              <span className="absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white">
                {unreadCount > 99 ? "99+" : unreadCount}
                <span className="sr-only"> unread {unreadCount === 1 ? "message" : "messages"}</span>
              </span>
            )}
          </button>
          {cleaner && !done && job.confirmStatus !== "confirmed" && (
            <button
              onClick={() => onMarkConfirmed(job)}
              title={`You've agreed it with ${cleaner.name} by phone or chat`}
              className={outline}
            >
              <BadgeCheck size={13} /> Mark as confirmed
            </button>
          )}
          <button onClick={() => onToggleDone(job)} className={outline}>
            <Check size={13} /> {done ? "Undo done" : "Mark done"}
          </button>
          <button onClick={() => setEditing((e) => !e)} className={outline} aria-expanded={editing}>
            <Pencil size={13} /> Edit
          </button>
        </div>
      )}

      {editing && !cancelled && (
        <JobEditor
          job={job}
          bookings={bookings}
          property={property}
          cleaners={cleaners}
          allJobs={allJobs}
          properties={properties}
          onSave={async (patch) => {
            await onUpdate(job, patch);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      )}

      {!cancelled && (
        <div className="border-t border-gray-200 pt-4">
          {confirmCancel ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={async () => {
                  setCancelling(true);
                  await onCancel(job).catch(() => {});
                  setCancelling(false);
                  setConfirmCancel(false);
                }}
                disabled={cancelling}
                className={`${smallButton} min-h-10 px-4 bg-red-600 text-white hover:bg-red-700`}
              >
                {cancelling ? <Loader2 size={13} className="animate-spin" /> : null}
                Cancel clean{job.sentAt ? " and tell the cleaner" : ""}
              </button>
              <button onClick={() => setConfirmCancel(false)} className={`${smallButton} min-h-10 px-4 text-gray-700 hover:bg-gray-100`}>
                Keep it
              </button>
            </div>
          ) : (
            <button onClick={() => setConfirmCancel(true)} className={`${smallButton} min-h-10 px-3 -ml-3 text-red-700 hover:bg-red-50`}>
              <Trash2 size={13} /> Cancel this clean
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const DURATION_OPTIONS = [60, 90, 120, 150, 180, 210, 240, 300, 360, 480];

// Edits one clean: date, start time and duration (kept through calendar
// syncs unless the booking itself changes), cleaner and note. Warns if it
// won't finish before the next check-in or the cleaner is booked elsewhere.
// "Already agreed with the cleaner" confirms it without asking them again.
function JobEditor({
  job,
  bookings,
  property,
  properties,
  cleaners,
  allJobs,
  onSave,
  onClose,
}: {
  job: CleaningJob;
  bookings: Booking[];
  property: SchedulerProperty | undefined;
  properties: Record<string, SchedulerProperty>;
  cleaners: Record<string, Cleaner>;
  allJobs: CleaningJob[];
  onSave: (patch: JobPatch) => Promise<void>;
  onClose: () => void;
}) {
  const [date, setDate] = useState(job.date);
  const [time, setTime] = useState(job.time);
  const [duration, setDuration] = useState(job.durationMinutes);
  // "" = the property's default cleaner (booking cleans).
  const [cleanerId, setCleanerId] = useState(job.cleanerOverridden ? (job.cleanerId ?? "") : job.source === "manual" ? (job.cleanerId ?? "") : "");
  const [note, setNote] = useState(job.note);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const manual = job.source === "manual";
  // A booking's clean can't be before its guests check out.
  const checkout = job.bookingUid ? bookings.find((b) => b.uid === job.bookingUid)?.end : undefined;

  const effectiveCleaner = cleanerId || (manual ? null : (property?.defaultCleanerId ?? null));
  // The clean as it would be, for the warnings.
  const moved = property ? previewMove(job, property, bookings, date, time, duration) : job;
  const check = moveWarnings({ job, moved, cleanerId: effectiveCleaner, allJobs, properties, cleaners, bookings });
  const cleanerName = effectiveCleaner ? cleaners[effectiveCleaner]?.name : undefined;
  const declined = job.confirmStatus === "declined";

  const save = async () => {
    if (check.blocked) return setError(check.blocked);
    setSaving(true);
    setError(null);
    try {
      const patch: JobPatch = {};
      if (date !== job.date) patch.date = date;
      if (time !== job.time) patch.time = time === property?.checkoutTime && !manual ? null : time;
      if (duration !== job.durationMinutes) patch.durationMinutes = duration === property?.cleanDurationMinutes ? null : duration;
      const newCleaner = cleanerId || null;
      const oldCleaner = job.cleanerOverridden || manual ? job.cleanerId : null;
      if (newCleaner !== oldCleaner) patch.cleanerId = newCleaner;
      if (note.trim() !== job.note) patch.note = note.trim();
      if (agreed) patch.agreed = true;
      if (Object.keys(patch).length === 0) return onClose();
      await onSave(patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the clean.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl bg-gold-600/40 border border-pink-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
      <label className="block">
        <span className="block text-gray-600 mb-1">Date</span>
        <input type="date" value={date} min={checkout} onChange={(e) => e.target.value && setDate(e.target.value)} className={inputClass} />
      </label>
      <label className="block">
        <span className="block text-gray-600 mb-1">Start time</span>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />
      </label>
      <label className="block">
        <span className="block text-gray-600 mb-1">How long</span>
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={inputClass}>
          {Array.from(new Set([...DURATION_OPTIONS, duration]))
            .sort((a, b) => a - b)
            .map((m) => (
              <option key={m} value={m}>
                {formatDuration(m)}
              </option>
            ))}
        </select>
      </label>
      <label className="block">
        <span className="block text-gray-600 mb-1">Cleaner</span>
        <select value={cleanerId} onChange={(e) => setCleanerId(e.target.value)} className={inputClass}>
          <option value="">
            {manual
              ? "Not assigned"
              : `Property default${property?.defaultCleanerId && cleaners[property.defaultCleanerId] ? ` (${cleaners[property.defaultCleanerId].name})` : " (none)"}`}
          </option>
          {Object.values(cleaners).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className="block text-gray-600 mb-1">Note for the cleaner (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={inputClass} />
      </label>
      {(check.blocked ? [check.blocked] : check.warnings).map((w) => (
        <p key={w} className={`sm:col-span-2 flex items-start gap-1.5 ${check.blocked ? "text-red-700" : "text-amber-900"}`}>
          <AlertTriangle size={13} className="shrink-0 mt-px" /> {w}
        </p>
      ))}
      {effectiveCleaner && (
        <label className="sm:col-span-2 flex items-start gap-2.5 cursor-pointer text-gray-800">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 shrink-0 accent-gray-900" />
          <span>
            <span className="font-semibold">Already agreed with {cleanerName ?? "the cleaner"}</span>
            <span className="block text-gray-600">
              It&apos;s marked confirmed straight away, with nothing for them to press. If you changed the date, time or cleaner, they&apos;re emailed the booking.
            </span>
          </span>
        </label>
      )}
      {!agreed && (job.sentAt || declined) && (
        <p className="sm:col-span-2 text-gray-600">
          {declined
            ? `${cleaners[job.sentCleanerId ?? ""]?.name ?? "The cleaner"} said they can't make it. A new date, time or cleaner goes to the cleaner to confirm.`
            : "This clean was sent. A new date or time goes to the cleaner to confirm again; a new cleaner gets the job, and the old one is told."}
        </p>
      )}
      {error && <p className="sm:col-span-2 text-red-700">{error}</p>}
      <div className="sm:col-span-2 flex gap-2">
        <button onClick={save} disabled={saving} className={`${smallButton} min-h-10 px-4 bg-gray-900 text-white hover:bg-gray-800`}>
          {saving ? <Loader2 size={13} className="animate-spin" /> : null} Save
        </button>
        <button onClick={onClose} className={`${smallButton} min-h-10 px-4 text-gray-600 hover:bg-gold-600`}>
          <X size={13} /> Close
        </button>
      </div>
    </div>
  );
}
