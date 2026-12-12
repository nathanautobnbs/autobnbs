import { NextRequest, NextResponse } from "next/server";
import { siteUrl } from "@/lib/cleaning/http";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { runHost } from "@/lib/cleaning/server/engine";
import { pruneSyncLog, subscribedHostIds } from "@/lib/cleaning/server/store";
import { SYNC_LOG_DAYS } from "@/lib/cleaning/syncHealth";
import { isCronRequest } from "@/lib/cron";
import { sendEmailChangeNotices } from "@/lib/email/notices";
import { kickWorker, stalledJobIds } from "@/lib/walkthrough/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Hourly (vercel.json crons): for every host whose subscription is in good
// standing, syncs their Airbnb calendars, updates their cleans and sends
// what's due: new cleans in Automatic mode, reminders to cleaners who
// haven't confirmed, and alerts to the host (lib/cleaning/server/engine.ts).
// A few hosts at a time; one failing doesn't stop the others.
const CONCURRENCY = 4;

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || !isSupabaseConfigured()) {
    console.error("Cleaning cron: CRON_SECRET or the Supabase keys are missing.");
    return NextResponse.json({ error: "Not configured." }, { status: 503 });
  }
  if (!isCronRequest(req)) return NextResponse.json({ error: "Unauthorised." }, { status: 401 });

  const base = siteUrl(req);
  const hosts = await subscribedHostIds();
  const results = { hosts: hosts.length, synced: 0, syncFailed: 0, emails: 0, failedHosts: 0 };
  const queue = [...hosts];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let userId = queue.shift(); userId; userId = queue.shift()) {
        try {
          const run = await runHost(userId, { siteUrl: base });
          results.synced += run.syncs.filter((s) => s.ok).length;
          results.syncFailed += run.syncs.filter((s) => !s.ok).length;
          results.emails += run.log.length;
        } catch (err) {
          results.failedHosts++;
          console.error(`Cleaning cron: host ${userId} failed:`, err);
        }
      }
    })
  );
  // The calendar sync log keeps 30 days.
  await pruneSyncLog(SYNC_LOG_DAYS).catch((err) => console.error("Cleaning cron: pruning the sync log failed:", err));
  // Also restarts the worker for any walkthrough video that has stalled
  // (lib/walkthrough/jobs.ts), so it still finishes and the host is emailed.
  const walkthroughs = await stalledJobIds().catch((err) => {
    console.error("Cleaning cron: listing stalled walkthroughs failed:", err);
    return [] as string[];
  });
  for (const id of walkthroughs) await kickWorker(base, id);
  // "Your email was changed" notices that /auth/callback didn't send.
  const emailChanges = await sendEmailChangeNotices(base).catch((err) => {
    console.error("Cleaning cron: email-change notices failed:", err);
    return 0;
  });
  return NextResponse.json(
    { ...results, walkthroughsRestarted: walkthroughs.length, emailChangeNotices: emailChanges },
    { status: results.failedHosts ? 500 : 200 }
  );
}
