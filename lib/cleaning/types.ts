// Shapes mirror the tables these will become in Supabase: properties,
// cleaners, bookings (per property) and job_statuses. IDs are UUIDs so
// existing localStorage data can be imported as-is later.

// Plain calendar dates ("YYYY-MM-DD") — Airbnb's iCal feed is all-day
// values with no time or zone, so there's nothing to convert.
export type ISODate = string;

export type SchedulerProperty = {
  id: string;
  name: string;
  icalUrl: string;
  address: string;
  notes: string; // for the cleaner, e.g. lockbox code — sent in job emails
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
};

// Derived from bookings on every render, never stored — only its status is.
export type CleaningJob = {
  id: string; // `${propertyId}:${checkout}`, stable across syncs
  propertyId: string;
  checkout: ISODate;
  nextCheckIn: ISODate | null;
  turnoverDays: number | null;
  sameDay: boolean;
};

export type CleaningData = {
  properties: SchedulerProperty[];
  cleaners: Cleaner[];
  bookings: Record<string, Booking[]>; // by property id
  statuses: Record<string, JobStatus>; // by job id
};
