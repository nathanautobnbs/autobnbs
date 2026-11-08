// Shapes mirror the Supabase tables (supabase/accounts.sql): properties,
// cleaners, bookings (per property), manual_jobs and job_statuses. IDs are
// UUIDs made in the browser, so pre-accounts localStorage data imports as-is.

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
};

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

// A guest booking tagged with its property, for the calendar's stay bars.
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

// Derived on every render from bookings (iCal jobs) and manual jobs —
// only its status is stored.
export type CleaningJob = {
  // `${propertyId}:${checkout}` for iCal jobs (stable across syncs),
  // `manual:${manualJobId}` for manual ones.
  id: string;
  source: "ical" | "manual";
  manualJobId: string | null;
  propertyId: string;
  date: ISODate; // the checkout date for iCal jobs
  time: string | null;
  cleanerId: string | null; // the property's default for iCal jobs
  note: string;
  nextCheckIn: ISODate | null;
  turnoverDays: number | null;
  sameDay: boolean; // checkout and next check-in on the same day (iCal only)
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
  manualJobs: ManualJob[];
  statuses: Record<string, JobStatus>; // by job id
};
