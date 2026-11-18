import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { isCronRequest } from "@/lib/cron";
import { runRetention } from "@/lib/retention";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Daily (vercel.json crons): deletes what's past its retention period
// (lib/retention.ts, as the Privacy Policy says).
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || !isSupabaseConfigured()) {
    console.error("Cleanup cron: CRON_SECRET or the Supabase keys are missing.");
    return NextResponse.json({ error: "Not configured." }, { status: 503 });
  }
  if (!isCronRequest(req)) return NextResponse.json({ error: "Unauthorised." }, { status: 401 });
  const result = await runRetention();
  if (result.errors.length) console.error("Cleanup cron errors:", result.errors);
  return NextResponse.json(result, { status: result.errors.length ? 500 : 200 });
}
