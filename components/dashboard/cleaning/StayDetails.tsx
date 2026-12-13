"use client";

import { LogIn, LogOut, Moon, Sparkles } from "lucide-react";
import type { Booking, Cleaner, CleaningJob, SchedulerProperty } from "@/lib/cleaning/types";
import { formatDate, formatTime } from "@/lib/cleaning/dates";
import { TONE_CLASS, TONE_DOT, jobStatus } from "./JobDetails";
import { nightsLabel, nightsOf } from "./calendarShared";

// A stay (or blocked dates) tapped on the calendar: its dates and nights,
// and the clean after it, which opens the usual clean panel.
export default function StayDetails({
  stay,
  property,
  today,
  clean,
  cleaners,
  onOpenClean,
}: {
  stay: Booking;
  property: SchedulerProperty;
  today: string;
  clean: CleaningJob | undefined;
  cleaners: Record<string, Cleaner>;
  onOpenClean: (job: CleaningJob) => void;
}) {
  const nights = nightsOf(stay);
  const blocked = stay.kind === "blocked";
  const when = stay.end <= today ? "Past" : stay.start <= today ? "Happening now" : "Upcoming";

  if (blocked) {
    return (
      <div className="space-y-3 text-sm text-gray-700">
        <p>
          You blocked these dates on Airbnb ({formatDate(stay.start)} to {formatDate(stay.end)}). There are no guests, so no clean is
          scheduled.
        </p>
        <p className="text-gray-500">To change them, edit your calendar on Airbnb. The next sync picks it up.</p>
      </div>
    );
  }

  const status = clean ? jobStatus(clean) : null;
  const cleaner = clean?.cleanerId ? cleaners[clean.cleanerId] : undefined;
  return (
    <div className="space-y-5 text-sm">
      <span className="inline-block text-[11px] font-display font-bold uppercase tracking-wide px-2.5 py-1 rounded-full bg-sky-100 text-sky-900">
        {when}
      </span>
      <dl className="space-y-3">
        <div className="flex items-start gap-3">
          <LogIn size={16} className="mt-0.5 shrink-0 text-gray-500" />
          <div>
            <dt className="text-gray-500">Check-in</dt>
            <dd className="font-semibold text-gray-900">
              {formatDate(stay.start)}, {formatTime(property.checkinTime)}
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <LogOut size={16} className="mt-0.5 shrink-0 text-gray-500" />
          <div>
            <dt className="text-gray-500">Checkout</dt>
            <dd className="font-semibold text-gray-900">
              {formatDate(stay.end)}, {formatTime(property.checkoutTime)}
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Moon size={16} className="mt-0.5 shrink-0 text-gray-500" />
          <div>
            <dt className="text-gray-500">Length</dt>
            <dd className="font-semibold text-gray-900">{nightsLabel(nights)}</dd>
          </div>
        </div>
      </dl>

      <div className="border-t border-gray-100 pt-4">
        <p className="font-display font-semibold text-gray-900 mb-2">Clean after this stay</p>
        {clean && status ? (
          <button
            type="button"
            onClick={() => onOpenClean(clean)}
            className={`w-full text-left rounded-xl border px-3.5 py-3 flex items-center gap-2.5 hover:shadow-sm ${TONE_CLASS[status.tone]}`}
          >
            <Sparkles size={16} className="shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block font-semibold">
                {formatDate(clean.date)}, {formatTime(clean.time)}
              </span>
              <span className="block">{cleaner?.name ?? "No cleaner"}</span>
            </span>
            <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold">
              <span className={`w-1.5 h-1.5 rounded-full ${TONE_DOT[status.tone]}`} aria-hidden /> {status.label}
            </span>
          </button>
        ) : (
          <p className="text-gray-500">No clean is scheduled for this checkout.</p>
        )}
      </div>
    </div>
  );
}
