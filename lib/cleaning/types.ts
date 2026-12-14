// Shapes mirror the Supabase tables (supabase/accounts.sql and
// cleaning_reliability.sql): properties, cleaners, bookings (per property)
// and cleaning_jobs. IDs are UUIDs made in the browser, so pre-accounts
// localStorage data imports as-is.

// Plain calendar dates ("YYYY-MM-DD") — Airbnb's iCal feed is all-day
// values with no time or zone, so there's nothing to convert.
export type ISODate = string;

export type SchedulerProperty = {
  id: string;
  name: string;
  icalUrl: string;
  address: string;
  notes: string; // for the cleaner, e.g. lockbox code — sent in job emails
  // The suburb or town for the property switcher ("Frankton"). Empty:
  // worked out from the address (lib/properties/labels.ts).
  area: string;
  // e.g. "Apartment"; pre-fills the Listing Optimiser.
  propertyType: string;
  defaultCleanerId: string | null;
  lastSyncedAt: string | null; // ISO timestamp
  // Cleaning settings (supabase/cleaning_reliability.sql).
  checkoutTime: string; // "HH:MM", when cleans start by default
  checkinTime: string; // "HH:MM", when the next guests arrive
  cleanDurationMinutes: number;
  backupCleanerId: string | null;
  // Automatic: new cleans are emailed to the cleaner straight away.
  // Manual: the host reviews and sends each one.
  bookingMode: "manual" | "automatic";
  // How long a cleaner has to confirm before they're reminded.
  confirmWithinHours: number;
  lastSyncError: string | null;
  // IANA time zone for clean times and "today" (supabase/sync_health.sql).
  timeZone: string;
  // Calendar sync failures in a row, and when the host was told it's
  // failing (null while it works). See lib/cleaning/syncHealth.ts.
  syncFailCount: number;
  syncAlertedAt: string | null;
};

// The cleaning settings with their defaults, for properties saved before
// they existed (and the pre-accounts browser data).
export const DEFAULT_PROPERTY_SETTINGS = {
  checkoutTime: "10:00",
  checkinTime: "15:00",
  cleanDurationMinutes: 180,
  backupCleanerId: null,
  bookingMode: "manual",
  confirmWithinHours: 12,
  lastSyncError: null,
  timeZone: "Pacific/Auckland",
  syncFailCount: 0,
  syncAlertedAt: null,
} as const satisfies Partial<SchedulerProperty>;

export type Cleaner = {
  id: string;
  name: string;
  email: string;
  phone: string;
};

// "blocked" is a host-blocked period (Airbnb's "Not available"), which
// has no guest and so no checkout clean.
export type Booking = {
  uid: string;
  start: ISODate; // check-in
  end: ISODate; // checkout
  kind: "reserved" | "blocked";
};

// A guest booking tagged with its property.
export type Stay = Booking & { propertyId: string };

export type JobStatus = {
  jobId: string;
  done: boolean;
  sentAt: string | null; // ISO timestamp of the last "Send to cleaner"
  // When the host last sent a chat message. With sentAt, this decides which
  // jobs the dashboard polls for unread messages (a cleaner can only reply
  // to a job they've been emailed about).
  chatAt?: string | null;
};

// A clean the host schedules by hand (e.g. a deep clean), as opposed to
// one derived from an iCal checkout. Stored as-is.
export type ManualJob = {
  id: string;
  propertyId: string;
  date: ISODate;
  time: string | null; // "HH:MM", 24-hour
  cleanerId: string | null;
  note: string;
};

export type ConfirmStatus = "sent" | "confirmed" | "declined" | "no_response";

// One clean, stored server-side (cleaning_jobs) and kept up to date by the
// calendar sync. Times are worked out with the property's settings.
export type CleaningJob = {
  // The job's key: "<propertyId>:<date first created for>" for a booking
  // clean (unchanged if the booking moves), "manual:<uuid>" for one the
  // host added. Used in cleaner links, responses and messages.
  id: string;
  rowId: string; // cleaning_jobs.id
  source: "ical" | "manual";
  manualJobId: string | null; // the uuid in "manual:<uuid>"
  bookingUid: string | null;
  propertyId: string;
  date: ISODate; // the checkout date for booking cleans
  time: string; // start time, "HH:MM" (the job's own, else checkout time)
  durationMinutes: number;
  endTime: string; // "HH:MM"
  // Set by the host on this job (survive resyncs).
  timeOverridden: boolean;
  durationOverridden: boolean;
  // The job's own cleaner, else the property's default.
  cleanerId: string | null;
  cleanerOverridden: boolean;
  note: string;
  nextCheckIn: ISODate | null;
  // When the next guests arrive (check-in date and time), as an instant.
  mustBeDoneBy: string | null; // ISO timestamp
  // False: the clean can't finish before the next check-in.
  fits: boolean;
  turnoverDays: number | null;
  sameDay: boolean; // checkout and next check-in on the same day
  status: "scheduled" | "cancelled";
  cancelledReason: "booking_cancelled" | "host" | "merged" | null;
  urgent: boolean;
  done: boolean;
  sentAt: string | null;
  sentCleanerId: string | null;
  confirmStatus: ConfirmStatus | null;
  respondedAt: string | null;
  reminderSentAt: string | null;
  // A cleaner who can't make it suggested this time instead (the host hasn't
  // accepted or ignored it yet). Only on a declined clean.
  suggested?: { date: ISODate; time: string } | null;
  startMs: number;
  endMs: number;
};

// A notice on the host's dashboard (cleaning_notices): a clean cancelled
// or moved by a calendar change, a likely double booking, a failed sync...
export type CleaningNotice = {
  id: number;
  kind: string;
  jobKey: string | null;
  propertyId: string | null;
  message: string;
  createdAt: string;
};

// A cleaner's answer to a job email, stored server-side in Supabase
// (cleaning_responses) and fetched by the dashboard. The latest one per
// job wins.
export type CleanerResponse = {
  action: "confirm" | "decline";
  message: string; // "" when blank
  cleanerName: string;
  respondedAt: string; // ISO timestamp
};

// One chat message between the host and the cleaner about a job, stored
// server-side in Supabase (cleaning_messages).
export type ChatMessage = {
  id: number;
  sender: "host" | "cleaner";
  name: string;
  message: string;
  sentAt: string; // ISO timestamp
  readAt: string | null; // when the host read it (cleaner messages only)
};

// A job's whole conversation: confirm/decline responses shown first, then
// the chat, both oldest first.
export type ChatThread = {
  responses: CleanerResponse[];
  messages: ChatMessage[];
};

// Unread cleaner messages on one job, for the dashboard's alerts.
export type UnreadSummary = {
  count: number;
  latestName: string;
  latestAt: string;
};

// The host's own contact details, shown to cleaners in job emails and
// used as the email's Reply-To. Required before anything can be sent.
export type HostDetails = {
  name: string;
  email: string;
  phone: string;
};

export type CleaningData = {
  host: HostDetails | null;
  properties: SchedulerProperty[];
  cleaners: Cleaner[];
  bookings: Record<string, Booking[]>; // by property id
  // For the calendar, by property id: the live calendar plus past stays
  // from booking_history (Airbnb drops stays from the feed once they're
  // over). Cancelled bookings are left out.
  stays: Record<string, Booking[]>;
  jobs: CleaningJob[]; // every clean, including cancelled ones
  manualJobs: ManualJob[]; // the manual cleans, for the edit form
  statuses: Record<string, JobStatus>; // by job id
  notices: CleaningNotice[];
  // Times cleaners suggested when they couldn't make a clean, by job id,
  // until the host accepts or ignores them (lib/cleaning/suggestion.ts).
  suggestions: Record<string, CleanerSuggestion>;
};

export type CleanerSuggestion = {
  noticeId: number; // the cleaning_notices row; dismissing it ignores the suggestion
  jobKey: string;
  date: ISODate;
  time: string; // "HH:MM"
  note: string; // the cleaner's reason or note
  cleanerName: string;
  createdAt: string;
};
