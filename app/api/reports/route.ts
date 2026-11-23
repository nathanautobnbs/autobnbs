import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { nzToday } from "@/lib/cleaning/schedule";
import { computeReport } from "@/lib/reports/compute";
import { monthOf, type Report, type ReportsResponse } from "@/lib/reports/types";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The Reports page: this month so far (worked out now) and every saved
// monthly report, newest first. All of the host's properties: the page
// picks out one when the switcher is on it.
export async function GET() {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const userId = auth.user.id;
  if (isRateLimited(`reports:${userId}`, { windowMs: 10 * 60 * 1000, max: 60 })) {
    return NextResponse.json({ error: "Too many requests. Please wait a few minutes." }, { status: 429 });
  }
  try {
    const today = nzToday();
    const [live, saved] = await Promise.all([
      computeReport(userId, monthOf(today), { to: today, live: true, today }),
      supabaseRest(`monthly_reports?user_id=eq.${userId}&select=month,report,created_at&order=month.desc&limit=120`, { method: "GET" })
        .then(async (r) => (await r.json()) as { month: string; report: Report; created_at: string }[])
        // Before supabase/reports.sql is run there are none.
        .catch(() => []),
    ]);
    const body: ReportsResponse = {
      live,
      saved: saved.map((r) => ({ ...r.report, month: r.month, live: false, savedAt: r.report.savedAt ?? r.created_at })),
    };
    return NextResponse.json(body);
  } catch (err) {
    console.error("Reports failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't load your reports. Please try again." }, { status: 502 });
  }
}
