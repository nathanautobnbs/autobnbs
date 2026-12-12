import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { isCronRequest } from "@/lib/cron";
import { saveMonthlyReports } from "@/lib/reports/save";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Hourly (vercel.json crons): on the first days of each NZ month, saves
// last month's report for every host who doesn't have one yet and emails
// them that it's ready (lib/reports/save.ts). Does nothing the rest of the month.
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || !isSupabaseConfigured()) {
    console.error("Reports cron: CRON_SECRET or the Supabase keys are missing.");
    return NextResponse.json({ error: "Not configured." }, { status: 503 });
  }
  if (!isCronRequest(req)) return NextResponse.json({ error: "Unauthorised." }, { status: 401 });
  try {
    const result = await saveMonthlyReports();
    if (result.errors.length) console.error("Reports cron errors:", result.errors);
    return NextResponse.json(result, { status: result.errors.length ? 500 : 200 });
  } catch (err) {
    console.error("Reports cron failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Failed." }, { status: 500 });
  }
}
