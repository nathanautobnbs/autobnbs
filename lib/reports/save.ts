// Server-only: saves last month's report for every host, once, and emails
// "Your October report is ready" (an optional email: Account > Email
// settings > Monthly report). Run by /api/cron/reports.
//
// A report is saved once and never changed (monthly_reports, insert only),
// so what it says about a month stays the same later on. The cron runs
// hourly during the first days of each NZ month and picks up any host who
// still has no report, so a failed run or a busy hour only delays one.
import { buildHostAlertEmail, buildHostAlertText } from "@/lib/cleaning/jobEmail";
import { nzToday } from "@/lib/cleaning/schedule";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { sendEmail } from "@/lib/email/send";
import { ENTITLED_STATUSES } from "@/lib/billing/status";
import { computeReport, reportProperties } from "./compute";
import { formatMinutes, monthLabel, monthOf, previousMonth, summarise, type Report } from "./types";

// Days of the month the cron does anything (after that, every host has one).
const SAVE_DAYS = 7;
const TIME_BUDGET_MS = 240_000;

export type SaveResult = { month: string; saved: number; emailed: number; skipped: number; errors: string[] };

export async function saveMonthlyReports(now = Date.now()): Promise<SaveResult> {
  const today = nzToday(now);
  const month = previousMonth(monthOf(today));
  const result: SaveResult = { month, saved: 0, emailed: 0, skipped: 0, errors: [] };
  if (Number(today.slice(8, 10)) > SAVE_DAYS) return result;

  const hosts = (await (
    await supabaseRest(`profiles?subscription_status=in.(${ENTITLED_STATUSES.join(",")})&select=id,name,email&order=id.asc`, { method: "GET" })
  ).json()) as { id: string; name: string | null; email: string | null }[];
  const done = new Set(
    ((await (await supabaseRest(`monthly_reports?month=eq.${month}&select=user_id`, { method: "GET" })).json()) as { user_id: string }[]).map(
      (r) => r.user_id
    )
  );

  for (const host of hosts) {
    if (done.has(host.id)) continue;
    if (Date.now() - now > TIME_BUDGET_MS) break; // the next run carries on
    try {
      const properties = await reportProperties(host.id);
      const report = await computeReport(host.id, month, { today, properties });
      if (report.properties.length === 0) {
        result.skipped++;
        continue;
      }
      report.savedAt = new Date().toISOString();
      // Insert only: if another run saved it first, theirs stays.
      const inserted = (await (
        await supabaseRest("monthly_reports?on_conflict=user_id,month", {
          method: "POST",
          headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
          body: JSON.stringify({ user_id: host.id, month, report }),
        })
      ).json()) as unknown[];
      if (inserted.length === 0) continue;
      result.saved++;
      if (host.email && (await emailReport(host.id, host.email, host.name, report))) {
        result.emailed++;
        await supabaseRest(`monthly_reports?user_id=eq.${host.id}&month=eq.${month}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ emailed_at: new Date().toISOString() }),
        });
      }
    } catch (err) {
      result.errors.push(`${host.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return result;
}

export function reportEmail(name: string | null, report: Report, site: string) {
  const s = summarise(report, null)!;
  const label = monthLabel(report.month, false);
  const details: [string, string][] = [
    ["Nights booked", s.occupancy != null ? `${s.nightsBooked} (${Math.round(s.occupancy * 100)}% occupancy)` : String(s.nightsBooked)],
    ["Cleans completed", String(s.cleansCompleted)],
  ];
  if (s.aiAnswered > 0) details.push(["Guest messages answered by AI", String(s.aiAnswered)]);
  if (s.problems > 0) details.push(["Cleaning problems caught", String(s.problems)]);
  if (s.timeSaved.minutes > 0) details.push(["Time saved (estimate)", `About ${formatMinutes(s.timeSaved.minutes)}`]);
  const alert = {
    hostName: name || "there",
    tone: "info" as const,
    badge: "Monthly report",
    headline: `Your ${label} report is ready`,
    body: `here's how ${label} went${s.properties > 1 ? ` across your ${s.properties} properties` : ""}. The full report, with each property and the change from the month before, is on your Reports page.`,
    details,
    buttons: [{ label: "See your report", url: `${site}/dashboard?section=reports` }],
  };
  return { subject: alert.headline, html: buildHostAlertEmail(alert), text: buildHostAlertText(alert) };
}

async function emailReport(userId: string, email: string, name: string | null, report: Report): Promise<boolean> {
  const site = (process.env.SITE_URL || "https://www.autobnbs.com").replace(/\/+$/, "");
  const r = await sendEmail({
    to: email,
    ...reportEmail(name, report, site),
    kind: "report.ready",
    audience: "host",
    userId,
    category: "monthly_report",
    once: `${userId}:${report.month}`,
    siteUrl: site,
  });
  return r.sent;
}
