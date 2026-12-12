// Server-only: how long data is kept, as the Privacy Policy says
// (lib/legal.ts), and the daily cleanup that enforces it
// (/api/cron/cleanup):
//
//   Account whose subscription ended    30 days (in case they resubscribe),
//                                       then deleted like Delete my account
//   Deleted account                     straight away (lib/accounts/deleteAccount.ts);
//                                       billing records stay in Stripe 7 years
//   Calendar sync log                   30 days
//   Email log                           12 months
//   Past cleans and cleaner chats       12 months after the clean
//   Photos and walkthrough videos       until the host deletes them or the account
//   Booking history (dates and UIDs)    until the account is deleted
//   Monthly reports (totals only)       until the account is deleted
import { deleteAccount, SubscriptionStillActiveError } from "@/lib/accounts/deleteAccount";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { pruneSyncLog } from "@/lib/cleaning/server/store";
import { SYNC_LOG_DAYS } from "@/lib/cleaning/syncHealth";
import { addDays } from "@/lib/cleaning/dates";
import { nzToday } from "@/lib/cleaning/schedule";

export const RETENTION = {
  endedAccountDays: 30,
  syncLogDays: SYNC_LOG_DAYS,
  emailLogMonths: 12,
  pastCleansMonths: 12,
  billingYears: 7,
} as const;

const DAY_MS = 86_400_000;

async function get<T>(path: string): Promise<T[]> {
  return (await (await supabaseRest(path, { method: "GET" })).json()) as T[];
}
const del = (path: string) => supabaseRest(path, { method: "DELETE", headers: { Prefer: "return=minimal" } });
const inList = (values: string[]) => `in.(${values.map((v) => `"${v.replace(/["\\]/g, "")}"`).join(",")})`;

export type RetentionResult = {
  accountsDeleted: number;
  accountsSkipped: number;
  jobsDeleted: number;
  errors: string[];
};

// Accounts whose access ended more than 30 days ago and haven't come back.
async function deleteEndedAccounts(now: number, result: RetentionResult): Promise<void> {
  const before = new Date(now - RETENTION.endedAccountDays * DAY_MS).toISOString();
  const rows = await get<{ id: string; email: string | null }>(
    `profiles?access_ended_at=lt.${encodeURIComponent(before)}&subscription_status=not.in.(active,trialing,past_due)&select=id,email&limit=50`
  );
  for (const r of rows) {
    try {
      await deleteAccount({ id: r.id, email: r.email });
      result.accountsDeleted++;
    } catch (err) {
      // Billing again in Stripe (resubscribed): nothing to delete.
      if (err instanceof SubscriptionStillActiveError) {
        result.accountsSkipped++;
        continue;
      }
      result.errors.push(`account ${r.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

// Cleans (and their chats, cleaner answers and statuses) from more than
// 12 months ago. Notices about them go with them (on delete cascade).
async function deleteOldCleans(now: number, result: RetentionResult): Promise<void> {
  const cutoff = addDays(nzToday(now), -365);
  for (let round = 0; round < 20; round++) {
    const jobs = await get<{ id: string; job_key: string }>(`cleaning_jobs?date=lt.${cutoff}&select=id,job_key&limit=200`);
    if (jobs.length === 0) break;
    const keys = jobs.map((j) => j.job_key);
    for (const table of ["cleaning_messages", "cleaning_responses", "job_statuses"]) {
      await del(`${table}?job_id=${encodeURIComponent(inList(keys))}`);
    }
    await del(`cleaning_jobs?id=${encodeURIComponent(inList(jobs.map((j) => j.id)))}`);
    result.jobsDeleted += jobs.length;
  }
  // Manual cleans from before cleaning_jobs (the old table).
  await del(`manual_jobs?date=lt.${cutoff}`).catch(() => {});
}

export async function runRetention(now = Date.now()): Promise<RetentionResult> {
  const result: RetentionResult = { accountsDeleted: 0, accountsSkipped: 0, jobsDeleted: 0, errors: [] };
  const step = async (name: string, run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (err) {
      result.errors.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  await step("ended accounts", () => deleteEndedAccounts(now, result));
  await step("sync log", () => pruneSyncLog(RETENTION.syncLogDays, now));
  await step("email log", () =>
    del(`email_log?created_at=lt.${encodeURIComponent(new Date(now - 365 * DAY_MS).toISOString())}`)
  );
  await step("old cleans", () => deleteOldCleans(now, result));
  return result;
}
