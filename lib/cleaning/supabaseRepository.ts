"use client";

import { syncProfileFromHostDetails } from "@/lib/accounts/details";
import { browserSupabase, check, currentUserId, selectAll } from "@/lib/supabase/browser";
import { deletePropertyMedia } from "@/lib/properties/media";
import { manualJobId } from "./jobs";
import type { CleaningRepository } from "./repository";
import type { Booking, Cleaner, HostDetails, JobStatus, ManualJob, SchedulerProperty } from "./types";

// The Cleaning Scheduler's data in the signed-in host's Supabase tables
// (see supabase/accounts.sql). RLS limits every query to the host's own
// rows; each one also filters by user_id so it never relies on that alone.

type PropertyRow = {
  id: string;
  name: string;
  ical_url: string;
  address: string;
  notes: string;
  area: string;
  property_type: string;
  default_cleaner_id: string | null;
  last_synced_at: string | null;
};

const PROPERTY_COLUMNS = "id,name,ical_url,address,notes,area,property_type,default_cleaner_id,last_synced_at";

type CleanerRow = { id: string; name: string; email: string; phone: string };

type BookingRow = { property_id: string; uid: string; start_date: string; end_date: string; kind: Booking["kind"] };

type ManualJobRow = {
  id: string;
  property_id: string;
  date: string;
  time: string | null;
  cleaner_id: string | null;
  note: string;
};

type StatusRow = { job_id: string; done: boolean; sent_at: string | null; chat_at: string | null };

const toStatus = (r: StatusRow): JobStatus => ({ jobId: r.job_id, done: r.done, sentAt: r.sent_at, chatAt: r.chat_at });

async function loadStatuses(userId: string): Promise<Record<string, JobStatus>> {
  const rows = await selectAll<StatusRow>(
    (from, to) =>
      browserSupabase()
        .from("job_statuses")
        .select("job_id,done,sent_at,chat_at")
        .eq("user_id", userId)
        .order("job_id")
        .range(from, to),
    "load job statuses"
  );
  return Object.fromEntries(rows.map((r) => [r.job_id, toStatus(r)]));
}

const toProperty = (p: PropertyRow): SchedulerProperty => ({
  id: p.id,
  name: p.name,
  icalUrl: p.ical_url,
  address: p.address,
  notes: p.notes,
  area: p.area ?? "",
  propertyType: p.property_type ?? "",
  defaultCleanerId: p.default_cleaner_id,
  lastSyncedAt: p.last_synced_at,
});

// Just the properties, oldest first: for the dashboard's property switcher.
export async function loadPropertyList(): Promise<SchedulerProperty[]> {
  const userId = await currentUserId();
  const rows = await selectAll<PropertyRow>(
    (from, to) =>
      browserSupabase().from("properties").select(PROPERTY_COLUMNS).eq("user_id", userId).order("created_at").order("id").range(from, to),
    "load your properties"
  );
  return rows.map(toProperty);
}

export const supabaseCleaningRepository: CleaningRepository = {
  async load() {
    const userId = await currentUserId();
    const db = browserSupabase();

    const [host, properties, cleaners, bookings, manualJobs, statuses] = await Promise.all([
      db
        .from("host_details")
        .select("name,email,phone")
        .eq("user_id", userId)
        .maybeSingle()
        .then((r) => check(r, "load your details") as HostDetails | null),
      selectAll<PropertyRow>(
        (from, to) =>
          db
            .from("properties")
            .select(PROPERTY_COLUMNS)
            .eq("user_id", userId)
            .order("created_at")
            .order("id")
            .range(from, to),
        "load your properties"
      ),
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
      selectAll<ManualJobRow>(
        (from, to) =>
          db
            .from("manual_jobs")
            .select("id,property_id,date,time,cleaner_id,note")
            .eq("user_id", userId)
            .order("created_at")
            .order("id")
            .range(from, to),
        "load your cleaning jobs"
      ),
      loadStatuses(userId),
    ]);

    const byProperty: Record<string, Booking[]> = {};
    for (const b of bookings) {
      (byProperty[b.property_id] ??= []).push({ uid: b.uid, start: b.start_date, end: b.end_date, kind: b.kind });
    }

    return {
      host,
      properties: properties.map(toProperty),
      cleaners: cleaners.map((c): Cleaner => ({ id: c.id, name: c.name, email: c.email, phone: c.phone })),
      bookings: byProperty,
      manualJobs: manualJobs.map(
        (j): ManualJob => ({
          id: j.id,
          propertyId: j.property_id,
          date: j.date,
          time: j.time,
          cleanerId: j.cleaner_id,
          note: j.note,
        })
      ),
      statuses,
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
    const userId = await currentUserId();
    check(
      await browserSupabase().from("manual_jobs").upsert({
        id: job.id,
        user_id: userId,
        property_id: job.propertyId,
        date: job.date,
        time: job.time,
        cleaner_id: job.cleanerId,
        note: job.note,
      }),
      "save the cleaning job"
    );
  },

  async deleteManualJob(id) {
    const userId = await currentUserId();
    const db = browserSupabase();
    check(await db.from("job_statuses").delete().eq("user_id", userId).eq("job_id", manualJobId(id)), "delete the cleaning job");
    check(await db.from("manual_jobs").delete().eq("user_id", userId).eq("id", id), "delete the cleaning job");
  },

  async saveJobStatus(status) {
    const userId = await currentUserId();
    check(
      await browserSupabase()
        .from("job_statuses")
        .upsert(
          {
            user_id: userId,
            job_id: status.jobId,
            done: status.done,
            sent_at: status.sentAt,
            // Left out when unknown, so an upsert never clears it.
            ...(status.chatAt !== undefined && { chat_at: status.chatAt }),
          },
          { onConflict: "user_id,job_id" }
        ),
      "save the job"
    );
  },
};
