import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { isCronRequest } from "@/lib/cron";
import { NEWSLETTER_EMAILS_ENABLED } from "@/lib/newsletter/flags";
import { emailCustomers } from "@/lib/newsletter/publish";
import { issuesStillEmailing } from "@/lib/newsletter/store";
import { SITE_ORIGIN } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Hourly (vercel.json crons): finishes the "New issue" emails to customers
// that publishing didn't get through (too many for one request, or a send
// that failed), for issues published in the last week. Each host still
// gets each issue once (lib/newsletter/publish.ts).
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || !isSupabaseConfigured()) {
    console.error("Newsletter cron: CRON_SECRET or the Supabase keys are missing.");
    return NextResponse.json({ error: "Not configured." }, { status: 503 });
  }
  if (!isCronRequest(req)) return NextResponse.json({ error: "Unauthorised." }, { status: 401 });
  // Website-only for now (lib/newsletter/flags.ts): nothing to send.
  if (!NEWSLETTER_EMAILS_ENABLED) return NextResponse.json({ results: [], emails: "off" });
  try {
    const results = [];
    const deadline = Date.now() + 240_000;
    for (const issue of await issuesStillEmailing()) {
      const budget = deadline - Date.now();
      if (budget < 10_000) break;
      results.push({ slug: issue.slug, ...(await emailCustomers(issue, SITE_ORIGIN, budget)) });
    }
    return NextResponse.json({ results });
  } catch (err) {
    console.error("Newsletter cron failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Failed." }, { status: 500 });
  }
}
