// Server-only: the Cleaning Scheduler's data, read and written with the
// secret key for the hourly sync, "Sync now", the job actions and cleaner
// responses. Every query filters by the host's user id; callers check the
// signed-in host is that user (or, for cleaners, the signed link).

import { JOB_COLUMNS, toCleaningJob, type JobRow } from "../jobs";
import { PROPERTY_COLUMNS, toProperty, type PropertyRow } from "../propertyRow";
import { supabaseRest } from "../supabase";
import type { Booking, Cleaner, CleaningJob, HostDetails, SchedulerProperty } from "../types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);

async function get<T>(path: string): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await supabaseRest(`${path}${path.includes("?") ? "&" : "?"}limit=1000&offset=${offset}`, { method: "GET" });
    const page = (await res.json()) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

export type HostContext = {
  userId: string;
  // Their own details for cleaner emails (name, email, phone), if filled in.
  host: HostDetails | null;
  // Where alerts go: their details' email, else their login email.
  alertEmail: string | null;
  alertName: string;
  properties: SchedulerProperty[];
  cleaners: Record<string, Cleaner>;
  bookings: Record<string, Booking[]>;
  rows: JobRow[];
};

export async function loadContext(userId: string): Promise<HostContext> {
  if (!isUuid(userId)) throw new Error("Invalid user id.");
  const [hostRows, profileRows, properties, cleaners, bookings, rows] = await Promise.all([
    get<HostDetails>(`host_details?user_id=eq.${userId}&select=name,email,phone`),
    get<{ name: string; email: string }>(`profiles?id=eq.${userId}&select=name,email`),
    get<PropertyRow>(`properties?user_id=eq.${userId}&select=${PROPERTY_COLUMNS}&order=created_at,id`),
    get<Cleaner>(`cleaners?user_id=eq.${userId}&select=id,name,email,phone`),
    get<{ property_id: string; uid: string; start_date: string; end_date: string; kind: Booking["kind"] }>(
      `bookings?user_id=eq.${userId}&select=property_id,uid,start_date,end_date,kind&order=start_date,id`
    ),
    get<JobRow>(`cleaning_jobs?user_id=eq.${userId}&select=${JOB_COLUMNS}&order=date,created_at`),
  ]);
  const host = hostRows[0] ?? null;
  const profile = profileRows[0];
  const byProperty: Record<string, Booking[]> = {};
  for (const b of bookings) {
    (byProperty[b.property_id] ??= []).push({ uid: b.uid, start: b.start_date, end: b.end_date, kind: b.kind });
  }
  return {
    userId,
    host: host && host.name && host.email && host.phone ? host : null,
    alertEmail: host?.email || profile?.email || null,
    alertName: host?.name || profile?.name || "",
    properties: properties.map(toProperty),
    cleaners: Object.fromEntries(cleaners.map((c) => [c.id, c])),
    bookings: byProperty,
    rows,
  };
}

export function jobOf(ctx: HostContext, row: JobRow): CleaningJob | null {
  const property = ctx.properties.find((p) => p.id === row.property_id);
  return property ? toCleaningJob(row, property) : null;
}

// ---------- Writes ----------

export async function replaceBookings(userId: string, propertyId: string, bookings: Booking[]): Promise<void> {
  await supabaseRest("rpc/replace_bookings_for", {
    method: "POST",
    body: JSON.stringify({ p_user_id: userId, p_property_id: propertyId, p_bookings: bookings }),
  });
}

export async function patchProperty(userId: string, propertyId: string, values: Record<string, unknown>): Promise<void> {
  await supabaseRest(`properties?user_id=eq.${userId}&id=eq.${propertyId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(values),
  });
}

// Updates a job and returns the new row (also put back into ctx.rows).
export async function patchJob(ctx: HostContext, row: JobRow, values: Partial<JobRow>): Promise<JobRow> {
  const res = await supabaseRest(`cleaning_jobs?user_id=eq.${ctx.userId}&id=eq.${row.id}&select=${JOB_COLUMNS}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ ...values, updated_at: new Date().toISOString() }),
  });
  const [updated] = (await res.json()) as JobRow[];
  const index = ctx.rows.findIndex((r) => r.id === row.id);
  if (index >= 0) ctx.rows[index] = updated;
  return updated;
}

// A job_key not used yet: "<base>", else "<base>-2", "-3"...
function freeKey(ctx: HostContext, base: string): string {
  const used = new Set(ctx.rows.map((r) => r.job_key));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

export class DuplicateJobError extends Error {}

export async function insertJob(
  ctx: HostContext,
  values: Omit<Partial<JobRow>, "job_key"> & { property_id: string; date: string; source: JobRow["source"]; job_key?: string }
): Promise<JobRow> {
  const job_key = values.job_key ?? freeKey(ctx, `${values.property_id}:${values.date}`);
  try {
    const res = await supabaseRest(`cleaning_jobs?select=${JOB_COLUMNS}`, {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ ...values, job_key, user_id: ctx.userId }),
    });
    const [row] = (await res.json()) as JobRow[];
    ctx.rows.push(row);
    return row;
  } catch (err) {
    // The one-clean-per-property-per-day index.
    if (/cleaning_jobs_one_per_day|duplicate key/i.test(String(err))) {
      throw new DuplicateJobError("There's already a clean at this property on that day. Edit that one instead.");
    }
    throw err;
  }
}

// ---------- Notices (each email once, and dashboard notices) ----------

export type NoticeInput = {
  kind: string;
  ref: string;
  audience: "host" | "cleaner";
  jobId?: string | null; // cleaning_jobs.id
  propertyId?: string | null;
  message?: string;
  showOnDashboard?: boolean;
};

// Records a notice; false if one with this kind and ref already exists.
export async function claimNotice(userId: string, n: NoticeInput): Promise<boolean> {
  const res = await supabaseRest("cleaning_notices?on_conflict=user_id,kind,ref&select=id", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({
      user_id: userId,
      kind: n.kind,
      ref: n.ref.slice(0, 300),
      audience: n.audience,
      job_id: n.jobId ?? null,
      property_id: n.propertyId ?? null,
      message: (n.message ?? "").slice(0, 1000),
      show_on_dashboard: n.showOnDashboard ?? false,
    }),
  });
  return ((await res.json()) as unknown[]).length > 0;
}

export async function releaseNotice(userId: string, kind: string, ref: string): Promise<void> {
  await supabaseRest(
    `cleaning_notices?user_id=eq.${userId}&kind=eq.${encodeURIComponent(kind)}&ref=eq.${encodeURIComponent(ref.slice(0, 300))}`,
    { method: "DELETE" }
  );
}

export async function markNoticeEmailed(userId: string, kind: string, ref: string): Promise<void> {
  await supabaseRest(
    `cleaning_notices?user_id=eq.${userId}&kind=eq.${encodeURIComponent(kind)}&ref=eq.${encodeURIComponent(ref.slice(0, 300))}`,
    { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ emailed_at: new Date().toISOString() }) }
  );
}

// Hides a property's dashboard notices of one kind (e.g. "Calendar sync
// failed" once syncing works again).
export async function dismissNotices(userId: string, propertyId: string, kind: string): Promise<void> {
  await supabaseRest(
    `cleaning_notices?user_id=eq.${userId}&property_id=eq.${propertyId}&kind=eq.${encodeURIComponent(kind)}&dismissed_at=is.null`,
    { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ dismissed_at: new Date().toISOString() }) }
  );
}

// Dismisses one clean's open notices of a kind (e.g. a cleaner's suggested
// time once the host has dealt with it, or the clean has changed).
export async function dismissJobNotices(userId: string, jobId: string, kind: string): Promise<void> {
  await supabaseRest(
    `cleaning_notices?user_id=eq.${userId}&job_id=eq.${jobId}&kind=eq.${encodeURIComponent(kind)}&dismissed_at=is.null`,
    { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ dismissed_at: new Date().toISOString() }) }
  );
}

// One calendar sync, in the 30-day log (supabase/sync_health.sql).
export async function logSync(
  userId: string,
  s: { propertyId: string; at: string; ok: boolean; errorType?: string | null; error?: string | null; bookings?: number | null }
): Promise<void> {
  await supabaseRest("calendar_syncs", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      user_id: userId,
      property_id: s.propertyId,
      synced_at: s.at,
      ok: s.ok,
      error_type: s.errorType ?? null,
      error: s.error ? s.error.slice(0, 500) : null,
      bookings: s.bookings ?? null,
    }),
  });
}

// Drops sync log rows older than `days`.
export async function pruneSyncLog(days: number, now = Date.now()): Promise<void> {
  const before = new Date(now - days * 86_400_000).toISOString();
  await supabaseRest(`calendar_syncs?synced_at=lt.${encodeURIComponent(before)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
}

// Hosts whose subscription is in good standing, for the hourly run.
export async function subscribedHostIds(): Promise<string[]> {
  const rows = await get<{ id: string }>(`profiles?subscription_status=in.(active,trialing,past_due)&select=id`);
  return rows.map((r) => r.id);
}
