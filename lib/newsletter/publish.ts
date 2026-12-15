// Server-only: what happens when an issue is published (the first time only;
// publishing it again after unpublishing never emails anyone twice).
//
// 1. Every current customer (an entitled subscription) gets "New issue:
//    <title>" linking to the dashboard's Newsletter page. It's an optional
//    email ("Newsletter" in email settings), sent once per issue and host
//    (email_log), a little apart to stay under Resend's rate limit. Whatever
//    doesn't fit in the request is finished by the hourly
//    /api/cron/newsletter.
// 2. One Resend broadcast to the Newsletter segment (footer subscribers),
//    linking to /newsletter. Claimed in the database before it's created, so
//    it can only go once; if creating it fails the claim is released and the
//    admin can try again.
import { supabaseRest } from "@/lib/cleaning/supabase";
import { ENTITLED_STATUSES } from "@/lib/billing/status";
import { FROM, sendEmail } from "@/lib/email/send";
import { newsletterBroadcastEmail, newsletterIssueEmail } from "@/lib/email/templates";
import { unsubscribeUrl } from "@/lib/email/unsubscribe";
import { broadcastResend } from "./subscribers";
import { claimBroadcast, updateIssue, type IssueRow } from "./store";

const GAP_MS = 600; // Resend allows a few requests a second
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type CustomerEmailResult = { sent: number; skipped: number; failed: number; done: boolean };

export async function emailCustomers(issue: IssueRow, siteUrl: string, budgetMs: number): Promise<CustomerEmailResult> {
  const deadline = Date.now() + budgetMs;
  const res = await supabaseRest(
    `profiles?subscription_status=in.(${ENTITLED_STATUSES.join(",")})&select=id,name,email&order=created_at.asc`,
    { method: "GET" }
  );
  const customers = ((await res.json()) as { id: string; name: string | null; email: string | null }[]).filter((c) => c.email);
  const base = siteUrl.replace(/\/+$/, "");
  const readUrl = `${base}/dashboard?section=newsletter&issue=${encodeURIComponent(issue.slug)}`;
  const result: CustomerEmailResult = { sent: 0, skipped: 0, failed: 0, done: false };

  for (const c of customers) {
    if (Date.now() > deadline) return result;
    const message = newsletterIssueEmail(c.name ?? "", issue, readUrl, unsubscribeUrl(base, c.id, "newsletter"));
    try {
      const sent = await sendEmail({
        to: c.email!,
        ...message,
        kind: "newsletter.issue",
        label: null,
        audience: "host",
        userId: c.id,
        category: "newsletter",
        once: `${issue.id}:${c.id}`,
        siteUrl: base,
      });
      if (sent.sent) {
        result.sent++;
        await sleep(GAP_MS);
      } else result.skipped++;
    } catch (err) {
      result.failed++;
      console.error(`Newsletter: emailing ${c.id} about ${issue.slug} failed:`, err instanceof Error ? err.message : err);
    }
  }
  // Failed ones get another go next hour (their send-once record is
  // removed when sending fails); done when none failed.
  if (result.failed === 0) {
    await updateIssue(issue.id, { customers_emailed_at: new Date().toISOString() });
    result.done = true;
  }
  return result;
}

export type BroadcastResult = { status: "sent"; id: string } | { status: "already" } | { status: "not_configured" } | { status: "failed"; error: string };

export async function sendBroadcast(issue: IssueRow, siteUrl: string): Promise<BroadcastResult> {
  const segmentId = process.env.RESEND_NEWSLETTER_SEGMENT_ID;
  if (!segmentId || !process.env.RESEND_BROADCAST_API_KEY) return { status: "not_configured" };
  if (!(await claimBroadcast(issue.id))) return { status: "already" };

  const readUrl = `${siteUrl.replace(/\/+$/, "")}/newsletter#${encodeURIComponent(issue.slug)}`;
  const email = newsletterBroadcastEmail(issue, readUrl);
  let id: string;
  try {
    const created = await broadcastResend().broadcasts.create({
      segmentId,
      from: FROM,
      replyTo: "contact@autobnbs.com",
      subject: email.subject,
      html: email.html,
      text: email.text,
      name: `Newsletter: ${issue.title}`.slice(0, 200),
      previewText: issue.summary.slice(0, 150) || undefined,
      send: true,
    });
    if (created.error || !created.data) throw new Error(created.error?.message ?? "No broadcast id.");
    id = created.data.id;
  } catch (err) {
    const error = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    console.error(`Newsletter: the broadcast for ${issue.slug} failed:`, error);
    // Release the claim so it can be tried again.
    await updateIssue(issue.id, { broadcast_claimed_at: null, broadcast_error: error }).catch(() => {});
    return { status: "failed", error };
  }
  // It went: the claim stays even if recording the id fails, so it can never go twice.
  await updateIssue(issue.id, { broadcast_id: id, broadcast_error: null }).catch((err) =>
    console.error("Newsletter: saving the broadcast id failed:", err instanceof Error ? err.message : err)
  );
  return { status: "sent", id };
}
