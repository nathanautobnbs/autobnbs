"use client";

import { syncProfileFromHostDetails } from "@/lib/accounts/details";
import { browserSupabase, check, currentUserId, selectAll } from "@/lib/supabase/browser";
import { deletePropertyMedia } from "@/lib/properties/media";
import { JOB_COLUMNS, manualJobId, manualJobsOf, toCleaningJob, type JobRow } from "./jobs";
import { PROPERTY_COLUMNS, PROPERTY_COLUMNS_BASIC, toProperty, type PropertyRow } from "./propertyRow";
import type { CleaningRepository } from "./repository";
import type { Booking, Cleaner, CleanerSuggestion, CleaningNotice, HostDetails, JobStatus, SchedulerProperty } from "./types";
import { SUGGESTION_KIND, parseSuggestion } from "./suggestion";
import { addDays, todayISO } from "./dates";

// The Cleaning Scheduler's data in the signed-in host's Supabase tables
// (supabase/accounts.sql and cleaning_reliability.sql). RLS limits every
// query to the host's own rows; each one also filters by user_id so it never
// relies on that alone. Cleans (cleaning_jobs) are read here but changed
// through /api/cleaning/jobs and /api/cleaning/sync, which keep the cleaner
// and host informed; marking one done is the only direct write.

type CleanerRow = { id: string; name: string; email: string; phone: string };

type BookingRow = { property_id: string; uid: string; start_date: string; end_date: string; kind: Booking["kind"] };

type NoticeRow = { id: number; kind: string; property_id: string | null; message: string; created_at: string; job: { job_key: string } | null };

// Properties, with the cleaning settings if cleaning_reliability.sql has run.
async function selectProperties(userId: string): Promise<SchedulerProperty[]> {
  const db = browserSupabase();
  const query = (columns: string) =>
    selectAll<PropertyRow>(
      (from, to) => db.from("properties").select(columns).eq("user_id", userId).order("created_at").order("id").range(from, to),
      "load your properties"
    );
  try {
    return (await query(PROPERTY_COLUMNS)).map(toProperty);
  } catch (err) {
    if (!/column|does not exist/i.test(String(err))) throw err;
    return (await query(PROPERTY_COLUMNS_BASIC)).map(toProperty);
  }
}

// Every clean, or none before cleaning_reliability.sql has run.
async function selectJobs(userId: string): Promise<JobRow[]> {
  try {
    return await selectAll<JobRow>(
      (from, to) =>
        browserSupabase().from("cleaning_jobs").select(JOB_COLUMNS).eq("user_id", userId).order("date").order("created_at").range(from, to),
      "load your cleaning jobs"
    );
  } catch (err) {
    if (/cleaning_jobs|does not exist|schema cache/i.test(String(err))) return [];
    throw err;
  }
}

const statusesOf = (rows: JobRow[]): Record<string, JobStatus> =>
  Object.fromEntries(
    rows.map((r) => [r.job_key, { jobId: r.job_key, done: r.done, sentAt: r.sent_at, chatAt: r.chat_at } satisfies JobStatus])
  );

async function loadStatuses(userId: string): Promise<Record<string, JobStatus>> {
  return statusesOf(await selectJobs(userId));
}

async function loadNotices(userId: string): Promise<CleaningNotice[]> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const result = await browserSupabase()
    .from("cleaning_notices")
    .select("id,kind,property_id,message,created_at,job:cleaning_jobs(job_key)")
    .eq("user_id", userId)
    .eq("show_on_dashboard", true)
    .is("dismissed_at", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(50);
  if (result.error) return [];
  return ((result.data ?? []) as unknown as NoticeRow[]).map((n) => ({
    id: n.id,
    kind: n.kind,
    jobKey: n.job?.job_key ?? null,
    propertyId: n.property_id,
    message: n.message,
    createdAt: n.created_at,
  }));
}

// Times cleaners suggested that the host hasn't accepted or ignored yet,
// by job id (the newest per job).
async function loadSuggestions(userId: string): Promise<Record<string, CleanerSuggestion>> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const result = await browserSupabase()
    .from("cleaning_notices")
    .select("id,message,created_at,job:cleaning_jobs(job_key)")
    .eq("user_id", userId)
    .eq("kind", SUGGESTION_KIND)
    .is("dismissed_at", null)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(50);
  if (result.error) return {};
  const out: Record<string, CleanerSuggestion> = {};
  for (const n of (result.data ?? []) as unknown as { id: number; message: string; created_at: string; job: { job_key: string } | null }[]) {
    const s = parseSuggestion(n.message);
    const jobKey = n.job?.job_key;
    if (!s || !jobKey || out[jobKey]) continue;
    out[jobKey] = { noticeId: n.id, jobKey, ...s, createdAt: n.created_at };
  }
  return out;
}

// A suggested time still waiting on the host, for the bell and Activity
// page's buttons: which clean, and who the backup cleaner is.
export type OpenSuggestion = CleanerSuggestion & {
  propertyId: string | null;
  sentCleanerId: string | null;
  backup: { id: string; name: string } | null;
};

export async function loadOpenSuggestions(): Promise<OpenSuggestion[]> {
  const userId = await currentUserId();
  const db = browserSupabase();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [notices, properties, cleaners] = await Promise.all([
    db
      .from("cleaning_notices")
      .select("id,property_id,message,created_at,job:cleaning_jobs(job_key,property_id,confirm_status,status,sent_cleaner_id)")
      .eq("user_id", userId)
      .eq("kind", SUGGESTION_KIND)
      .is("dismissed_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(50),
    db.from("properties").select("id,backup_cleaner_id").eq("user_id", userId),
    db.from("cleaners").select("id,name").eq("user_id", userId),
  ]);
  if (notices.error) return [];
  const backupOf = Object.fromEntries(((properties.data ?? []) as { id: string; backup_cleaner_id: string | null }[]).map((p) => [p.id, p.backup_cleaner_id]));
  const nameOf = Object.fromEntries(((cleaners.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  type Row = {
    id: number;
    property_id: string | null;
    message: string;
    created_at: string;
    job: { job_key: string; property_id?: string; confirm_status?: string | null; status?: string; sent_cleaner_id?: string | null } | null;
  };
  const seen = new Set<string>();
  const out: OpenSuggestion[] = [];
  for (const n of (notices.data ?? []) as unknown as Row[]) {
    const s = parseSuggestion(n.message);
    const job = n.job;
    if (!s || !job?.job_key || seen.has(job.job_key)) continue;
    seen.add(job.job_key);
    // Only while the clean is still declined and on.
    if ((job.confirm_status !== undefined && job.confirm_status !== "declined") || (job.status !== undefined && job.status !== "scheduled")) continue;
    const propertyId = job.property_id ?? n.property_id;
    const sentCleanerId = job.sent_cleaner_id ?? null;
    const backupId = propertyId ? backupOf[propertyId] : null;
    out.push({
      noticeId: n.id,
      jobKey: job.job_key,
      ...s,
      createdAt: n.created_at,
      propertyId,
      sentCleanerId,
      backup: backupId && backupId !== sentCleanerId && nameOf[backupId] ? { id: backupId, name: nameOf[backupId] } : null,
    });
  }
  return out;
}

// A host action on a clean (create, update, cancel, send).
export async function cleaningJobAction(body: Record<string, unknown>): Promise<{ jobId?: string; sentAt?: string }> {
  const res = await fetch("/api/cleaning/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(json?.error || `That didn't work (${res.status}).`) as Error & { status?: number; code?: string; warnings?: string[] };
    err.status = res.status;
    err.code = json?.code;
    err.warnings = Array.isArray(json?.warnings) ? json.warnings : undefined;
    throw err;
  }
  return json ?? {};
}

export async function dismissCleaningNotice(id: number): Promise<void> {
  const userId = await currentUserId();
  check(
    await browserSupabase().from("cleaning_notices").update({ dismissed_at: new Date().toISOString() }).eq("user_id", userId).eq("id", id),
    "dismiss the notice"
  );
}

// Just the properties, oldest first: for the dashboard's property switcher.
export async function loadPropertyList(): Promise<SchedulerProperty[]> {
  return selectProperties(await currentUserId());
}

// Past stays for the calendar (booking_history, cancelled ones left out),
// from about a year back. Empty if booking_history.sql hasn't been run, so
// the calendar still shows the live bookings.
async function loadBookingHistory(userId: string): Promise<BookingRow[]> {
  const since = addDays(todayISO(), -400);
  try {
    return await selectAll<BookingRow>(
      (from, to) =>
        browserSupabase()
          .from("booking_history")
          .select("property_id,uid,start_date,end_date,kind")
          .eq("user_id", userId)
          .neq("status", "cancelled")
          .gte("end_date", since)
          .order("start_date")
          .order("uid")
          .range(from, to),
        "load your past stays"
    );
  } catch (err) {
    console.error("Loading booking history failed:", err);
    return [];
  }
}

export const supabaseCleaningRepository: CleaningRepository = {
  async load() {
    const userId = await currentUserId();
    const db = browserSupabase();

    const [host, properties, cleaners, bookings, rows, notices, history, suggestions] = await Promise.all([
      db
        .from("host_details")
        .select("name,email,phone")
        .eq("user_id", userId)
        .maybeSingle()
        .then((r) => check(r, "load your details") as HostDetails | null),
      selectProperties(userId),
      selectAll<CleanerRow>(
        (from, to) =>
          db.from("cleaners").select("id,name,email,phone").eq("user_id", userId).order("created_at").order("id").range(from, to),
        "load your cleaners"
      ),
      selectAll<BookingRow>(
        (from, to) =>
          db
            .from("bookings")
            .select("property_id,uid,start_date,end_date,kind")
            .eq("user_id", userId)
            .order("start_date")
            .order("id")
            .range(from, to),
        "load your bookings"
      ),
      selectJobs(userId),
      loadNotices(userId),
      loadBookingHistory(userId),
      loadSuggestions(userId),
    ]);

    const byProperty: Record<string, Booking[]> = {};
    for (const b of bookings) {
      (byProperty[b.property_id] ??= []).push({ uid: b.uid, start: b.start_date, end: b.end_date, kind: b.kind });
    }

    // The calendar: the live bookings, plus past stays the feed has dropped.
    const stays: Record<string, Booking[]> = {};
    for (const [propertyId, list] of Object.entries(byProperty)) stays[propertyId] = [...list];
    for (const b of history) {
      const list = (stays[b.property_id] ??= []);
      if (!list.some((x) => x.uid === b.uid)) list.push({ uid: b.uid, start: b.start_date, end: b.end_date, kind: b.kind });
    }
    for (const list of Object.values(stays)) list.sort((a, b) => a.start.localeCompare(b.start));

    const byId = Object.fromEntries(properties.map((p) => [p.id, p]));
    // A declined clean with a time the cleaner suggested shows it.
    const jobs = rows.flatMap((r) => {
      if (!byId[r.property_id]) return [];
      const job = toCleaningJob(r, byId[r.property_id]);
      const s = job.confirmStatus === "declined" ? suggestions[job.id] : undefined;
      return [s ? { ...job, suggested: { date: s.date, time: s.time } } : job];
    });
    return {
      host,
      properties,
      cleaners: cleaners.map((c): Cleaner => ({ id: c.id, name: c.name, email: c.email, phone: c.phone })),
      bookings: byProperty,
      stays,
      jobs,
      manualJobs: manualJobsOf(jobs),
      statuses: statusesOf(rows),
      notices,
      suggestions,
    };
  },

  async loadStatuses() {
    return loadStatuses(await currentUserId());
  },

  async saveHost(host) {
    const userId = await currentUserId();
    check(
      await browserSupabase()
        .from("host_details")
        .upsert({ user_id: userId, name: host.name, email: host.email, phone: host.phone, updated_at: new Date().toISOString() }),
      "save your details"
    );
    // Account settings shows the same name and phone.
    await syncProfileFromHostDetails(host);
  },

  async saveProperty(property) {
    const userId = await currentUserId();
    const result = await browserSupabase().from("properties").upsert({
      id: property.id,
      user_id: userId,
      name: property.name,
      ical_url: property.icalUrl,
      address: property.address,
      notes: property.notes,
      area: property.area,
      property_type: property.propertyType,
      default_cleaner_id: property.defaultCleanerId,
      last_synced_at: property.lastSyncedAt,
      checkout_time: property.checkoutTime,
      checkin_time: property.checkinTime,
      clean_duration_minutes: property.cleanDurationMinutes,
      backup_cleaner_id: property.backupCleanerId,
      booking_mode: property.bookingMode,
      confirm_within_hours: property.confirmWithinHours,
    });
    // The database refuses a property beyond the plan (supabase/billing.sql);
    // its message says how many the plan covers.
    const hint = result.error?.hint;
    if (hint === "property_limit_reached" || hint === "subscription_required") {
      throw new Error(`${result.error!.message} Add more properties to your plan in Billing.`);
    }
    check(result, "save the property");
  },

  async deleteProperty(id) {
    const userId = await currentUserId();
    const db = browserSupabase();
    // Its saved photos and walkthrough videos aren't in the database, so
    // they're removed first (their rows cascade with the property).
    await deletePropertyMedia(id);
    // Job statuses aren't linked to the property by a foreign key, so
    // they're removed here; bookings and manual jobs cascade.
    const manual = check(
      await db.from("manual_jobs").select("id").eq("user_id", userId).eq("property_id", id),
      "delete the property"
    ) as { id: string }[];
    check(await db.from("job_statuses").delete().eq("user_id", userId).like("job_id", `${id}:%`), "delete the property");
    if (manual.length > 0) {
      check(
        await db.from("job_statuses").delete().eq("user_id", userId).in("job_id", manual.map((j) => manualJobId(j.id))),
        "delete the property"
      );
    }
    check(await db.from("properties").delete().eq("user_id", userId).eq("id", id), "delete the property");
  },

  async markPropertySynced(id, at) {
    const userId = await currentUserId();
    check(
      await browserSupabase().from("properties").update({ last_synced_at: at }).eq("user_id", userId).eq("id", id),
      "save the sync time"
    );
  },

  async saveCleaner(cleaner) {
    const userId = await currentUserId();
    check(
      await browserSupabase()
        .from("cleaners")
        .upsert({ id: cleaner.id, user_id: userId, name: cleaner.name, email: cleaner.email, phone: cleaner.phone }),
      "save the cleaner"
    );
  },

  async deleteCleaner(id) {
    const userId = await currentUserId();
    // Properties' defaults and manual jobs' cleaners are cleared by the
    // foreign keys (ON DELETE SET NULL).
    check(await browserSupabase().from("cleaners").delete().eq("user_id", userId).eq("id", id), "delete the cleaner");
  },

  async replaceBookings(propertyId, bookings) {
    // One transaction, so a failed sync never leaves the calendar half empty.
    check(
      await browserSupabase().rpc("replace_bookings", { p_property_id: propertyId, p_bookings: bookings }),
      "save the synced bookings"
    );
  },

  async saveManualJob(job) {
    const fields = { date: job.date, time: job.time, cleanerId: job.cleanerId, note: job.note };
    try {
      await cleaningJobAction({ action: "update", jobId: manualJobId(job.id), ...fields });
    } catch (err) {
      if ((err as { status?: number }).status !== 404) throw err;
      await cleaningJobAction({ action: "create", id: job.id, propertyId: job.propertyId, ...fields });
    }
  },

  async deleteManualJob(id) {
    await cleaningJobAction({ action: "cancel", jobId: manualJobId(id) });
  },

  // Done and "has a chat" are the only things the host changes directly.
  async saveJobStatus(status) {
    const userId = await currentUserId();
    const values = { done: status.done, ...(status.chatAt !== undefined && { chat_at: status.chatAt }) };
    const result = await browserSupabase()
      .from("cleaning_jobs")
      .update(values)
      .eq("user_id", userId)
      .eq("job_key", status.jobId)
      .select("id");
    check(result, "save the job");
  },
};
