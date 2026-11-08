import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendFinalReminder, sendPaymentEmails } from "@/lib/billing/paymentReminders";
import { loadPastDueProfiles, loadProfile, syncCustomer } from "@/lib/billing/stripeSync";
import { siteUrl } from "@/lib/cleaning/http";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { updateLinksForSubscription } from "@/lib/guest-replies/hospitable/unlink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Daily (vercel.json crons): for every host whose renewal payment is
// failing, re-reads their subscription from Stripe and sends the final
// reminder 3 days before access ends (lib/billing/paymentReminders.ts).
// It also sends anything a missed webhook didn't: the first "didn't go
// through" email, or "access ended" if Stripe has since cancelled.
//
// Vercel calls it with "Authorization: Bearer $CRON_SECRET". Public
// otherwise (not in the middleware's protected list); the secret is the check.
function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || !process.env.STRIPE_SECRET_KEY || !isSupabaseConfigured()) {
    console.error("Payment reminders: CRON_SECRET, STRIPE_SECRET_KEY or the Supabase keys are missing.");
    return NextResponse.json({ error: "Not configured." }, { status: 503 });
  }
  if (!authorised(req)) return NextResponse.json({ error: "Unauthorised." }, { status: 401 });

  const base = siteUrl(req);
  const hosts = await loadPastDueProfiles();
  let reminded = 0;
  const failed: string[] = [];
  for (const host of hosts) {
    try {
      const synced = await syncCustomer(host.stripe_customer_id!, host.id);
      const profile = synced && (await loadProfile(synced.userId));
      if (!synced || !profile) continue;
      if (profile.subscription_status !== "past_due") {
        await updateLinksForSubscription(profile, profile.subscription_status).catch((err) =>
          console.error(`Payment reminders: updating Hospitable links for ${profile.id} failed:`, err)
        );
      }
      await sendPaymentEmails(profile, synced, base);
      if (synced.payment && (await sendFinalReminder(profile, synced.payment, base))) reminded++;
    } catch (err) {
      console.error(`Payment reminders: ${host.id} failed:`, err);
      failed.push(host.id);
    }
  }
  return NextResponse.json({ checked: hosts.length, reminded, failed: failed.length }, { status: failed.length ? 500 : 200 });
}
