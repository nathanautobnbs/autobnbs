import { manualJobId } from "./jobs";
import { supabaseCleaningRepository } from "./supabaseRepository";
import { DEFAULT_PROPERTY_SETTINGS, type Booking, type Cleaner, type CleaningData, type HostDetails, type JobStatus, type ManualJob, type SchedulerProperty } from "./types";

// Everything the scheduler reads or writes goes through this interface.
// Methods are async and table-shaped: the Supabase implementation (the
// signed-in host's own rows) is the live one; the localStorage one is what
// the dashboard used before accounts, kept so that data can be imported.
export interface CleaningRepository {
  load(): Promise<CleaningData>;
  // Just the job statuses, for the unread-messages poll.
  loadStatuses(): Promise<Record<string, JobStatus>>;
  saveHost(host: HostDetails): Promise<void>;
  saveProperty(property: SchedulerProperty): Promise<void>;
  // Cascades to the property's bookings, manual jobs and job statuses.
  deleteProperty(id: string): Promise<void>;
  markPropertySynced(id: string, at: string): Promise<void>;
  saveCleaner(cleaner: Cleaner): Promise<void>;
  // Clears it as any property's default and any manual job's cleaner
  // (ON DELETE SET NULL).
  deleteCleaner(id: string): Promise<void>;
  replaceBookings(propertyId: string, bookings: Booking[]): Promise<void>;
  // Adds or edits a clean the host schedules (through /api/cleaning/jobs).
  saveManualJob(job: ManualJob): Promise<void>;
  // Cancels it (emailing the cleaner if it was sent).
  deleteManualJob(id: string): Promise<void>;
  saveJobStatus(status: JobStatus): Promise<void>;
}

const KEYS = {
  host: "autobnbs.cleaning.host",
  properties: "autobnbs.cleaning.properties",
  cleaners: "autobnbs.cleaning.cleaners",
  bookings: "autobnbs.cleaning.bookings",
  manualJobs: "autobnbs.cleaning.manualJobs",
  statuses: "autobnbs.cleaning.statuses",
} as const;

// Storage can be unavailable (private mode, blocked site data) — reads
// fall back to empty and failed writes surface to the caller.
function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error("Couldn't save — your browser is blocking local storage for this site.");
  }
}

const upsert = <T extends { id: string }>(rows: T[], row: T): T[] =>
  rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];

function deleteStatuses(shouldDelete: (jobId: string) => boolean): void {
  const statuses = read<Record<string, JobStatus>>(KEYS.statuses, {});
  for (const jobId of Object.keys(statuses)) {
    if (shouldDelete(jobId)) delete statuses[jobId];
  }
  write(KEYS.statuses, statuses);
}

// Where the dashboard kept its data before accounts. Kept so
// lib/accounts/importBrowserData.ts can move it into the host's account.
export const LEGACY_CLEANING_KEYS = KEYS;

export const localStorageRepository: CleaningRepository = {
  async loadStatuses() {
    return read<Record<string, JobStatus>>(KEYS.statuses, {});
  },

  async load() {
    return {
      host: read<HostDetails | null>(KEYS.host, null),
      // Properties saved before address/notes existed get empty defaults.
      properties: read<SchedulerProperty[]>(KEYS.properties, []).map((p) => ({ ...DEFAULT_PROPERTY_SETTINGS, ...p, address: p.address ?? "", notes: p.notes ?? "", area: p.area ?? "", propertyType: p.propertyType ?? "" })),
      cleaners: read<Cleaner[]>(KEYS.cleaners, []),
      bookings: read<Record<string, Booking[]>>(KEYS.bookings, {}),
      stays: read<Record<string, Booking[]>>(KEYS.bookings, {}),
      // Cleans are stored server-side now; this browser data is only read
      // to import its manual cleans and bookings.
      jobs: [],
      manualJobs: read<ManualJob[]>(KEYS.manualJobs, []),
      statuses: read<Record<string, JobStatus>>(KEYS.statuses, {}),
      notices: [],
      suggestions: {},
    };
  },

  async saveHost(host) {
    write(KEYS.host, host);
  },

  async saveProperty(property) {
    write(KEYS.properties, upsert(read<SchedulerProperty[]>(KEYS.properties, []), property));
  },

  async deleteProperty(id) {
    write(KEYS.properties, read<SchedulerProperty[]>(KEYS.properties, []).filter((p) => p.id !== id));
    const bookings = read<Record<string, Booking[]>>(KEYS.bookings, {});
    delete bookings[id];
    write(KEYS.bookings, bookings);

    const manualJobs = read<ManualJob[]>(KEYS.manualJobs, []);
    const removedManual = new Set(manualJobs.filter((j) => j.propertyId === id).map((j) => manualJobId(j.id)));
    write(KEYS.manualJobs, manualJobs.filter((j) => j.propertyId !== id));

    deleteStatuses((jobId) => jobId.startsWith(`${id}:`) || removedManual.has(jobId));
  },

  async markPropertySynced(id, at) {
    const properties = read<SchedulerProperty[]>(KEYS.properties, []);
    write(KEYS.properties, properties.map((p) => (p.id === id ? { ...p, lastSyncedAt: at } : p)));
  },

  async saveCleaner(cleaner) {
    write(KEYS.cleaners, upsert(read<Cleaner[]>(KEYS.cleaners, []), cleaner));
  },

  async deleteCleaner(id) {
    write(KEYS.cleaners, read<Cleaner[]>(KEYS.cleaners, []).filter((c) => c.id !== id));
    const properties = read<SchedulerProperty[]>(KEYS.properties, []);
    write(
      KEYS.properties,
      properties.map((p) => (p.defaultCleanerId === id ? { ...p, defaultCleanerId: null } : p))
    );
    const manualJobs = read<ManualJob[]>(KEYS.manualJobs, []);
    write(
      KEYS.manualJobs,
      manualJobs.map((j) => (j.cleanerId === id ? { ...j, cleanerId: null } : j))
    );
  },

  async replaceBookings(propertyId, bookings) {
    write(KEYS.bookings, { ...read<Record<string, Booking[]>>(KEYS.bookings, {}), [propertyId]: bookings });
  },

  async saveManualJob(job) {
    write(KEYS.manualJobs, upsert(read<ManualJob[]>(KEYS.manualJobs, []), job));
  },

  async deleteManualJob(id) {
    write(KEYS.manualJobs, read<ManualJob[]>(KEYS.manualJobs, []).filter((j) => j.id !== id));
    deleteStatuses((jobId) => jobId === manualJobId(id));
  },

  async saveJobStatus(status) {
    write(KEYS.statuses, { ...read<Record<string, JobStatus>>(KEYS.statuses, {}), [status.jobId]: status });
  },
};

export const cleaningRepository: CleaningRepository = supabaseCleaningRepository;
