// Server-only: the failed payment emails for Host Tools.
//
// 1. payment_failed: the first time a renewal invoice fails. "Update your
//    card by <date>", the date being Stripe's last retry (see
//    failedPayment() in stripeSync.ts), the same date the dashboard banner shows.
// 2. final_reminder: 3 days before that date, if it still isn't paid. Sent
//    by the daily cron (app/api/cron/payment-reminders).
// 3. access_ended: when Stripe gives up and cancels the subscription for
//    non-payment (or marks it unpaid, depending on the account's settings).
//
// Each email is recorded in billing_emails (supabase/payment_reminders.sql)
// before it's sent, so a webhook Stripe delivers twice, or a cron run that
// overlaps one, can't send it twice.

import { Resend } from "resend";
import type Stripe from "stripe";
import { escapeHtml } from "@/lib/cleaning/jobEmail";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { SUPPORT_INBOX } from "@/lib/support/emails";
import { formatDueDate, paymentFailedMessage } from "./paymentDates";
import { updateCardPath } from "./paymentLinks";
import { profileStatus, type FailedPayment, type Profile } from "./stripeSync";
import type { SubscriptionStatus } from "./status";

type Kind = "payment_failed" | "final_reminder" | "access_ended";

// How long before access ends the final reminder goes.
export const FINAL_REMINDER_DAYS = 3;
const DAY_MS = 86_400_000;


// Records the email; false if it's already been sent.
async function claim(ref: string, kind: Kind, userId: string): Promise<boolean> {
  const res = await supabaseRest("billing_emails?on_conflict=ref,kind&select=ref", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ ref, kind, user_id: userId }),
  });
  return ((await res.json()) as unknown[]).length > 0;
}

async function release(ref: string, kind: Kind): Promise<void> {
  await supabaseRest(`billing_emails?ref=eq.${encodeURIComponent(ref)}&kind=eq.${kind}`, { method: "DELETE" });
}

export async function sentAt(ref: string, kind: Kind): Promise<Date | null> {
  const res = await supabaseRest(`billing_emails?ref=eq.${encodeURIComponent(ref)}&kind=eq.${kind}&select=sent_at`, {
    method: "GET",
  });
  const rows = (await res.json()) as { sent_at: string }[];
  return rows[0] ? new Date(rows[0].sent_at) : null;
}

// Sends the email unless it's been sent already. If sending fails the
// record is removed, so the next webhook retry or cron run tries again.
async function sendOnce(ref: string, kind: Kind, profile: Profile, email: Email): Promise<boolean> {
  if (!profile.email) return false;
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error(`RESEND_API_KEY is missing, so the ${kind} email to ${profile.id} wasn't sent.`);
  if (!(await claim(ref, kind, profile.id))) return false;
  try {
    const { error } = await new Resend(key).emails.send(
      {
        from: `AutoBNBs <${SUPPORT_INBOX}>`,
        to: [profile.email],
        replyTo: SUPPORT_INBOX,
        subject: email.subject,
        html: email.html,
        text: email.text,
      },
      { idempotencyKey: `billing-${kind}-${ref}` }
    );
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    await release(ref, kind).catch(() => {});
    throw new Error(`The ${kind} email to ${profile.id} failed: ${err instanceof Error ? err.message : err}`);
  }
}

// ---------- The emails ----------

type Email = { subject: string; html: string; text: string };

const firstName = (p: Profile) => (p.name.trim().split(/\s+/)[0] || "there").slice(0, 50);

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-NZ", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

function layout(p: Profile, paragraphs: string[], button: { label: string; url: string }, after: string[] = []): Email["html"] {
  const para = (s: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#111827">${s}</p>`;
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;max-width:560px">
${para(`Hi ${escapeHtml(firstName(p))},`)}
${paragraphs.map(para).join("\n")}
<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px">${escapeHtml(button.label)}</a></p>
${after.map(para).join("\n")}
${para(`Questions? Just reply to this email.`)}
${para(`The AutoBNBs Team<br /><a href="mailto:${SUPPORT_INBOX}" style="color:#6b7280">${SUPPORT_INBOX}</a>`)}
</div>`;
}

const textEmail = (p: Profile, paragraphs: string[], button: { label: string; url: string }, after: string[] = []) =>
  [`Hi ${firstName(p)},`, ...paragraphs, `${button.label}: ${button.url}`, ...after, "Questions? Just reply to this email.", `The AutoBNBs Team\n${SUPPORT_INBOX}`].join(
    "\n\n"
  );

export function paymentFailedEmail(p: Profile, payment: FailedPayment, siteUrl: string): Email {
  const dueBy = new Date(payment.dueBy * 1000);
  const amount = money(payment.amountDue, payment.currency);
  const retry =
    payment.nextRetry && payment.nextRetry < payment.dueBy
      ? `We'll try your card again on ${formatDueDate(new Date(payment.nextRetry * 1000))}, but it's best to update it now.`
      : null;
  const lines = [
    `${paymentFailedMessage(dueBy)}`,
    `Your monthly Host Tools payment of ${amount} (incl. GST) was declined. Your tools keep working until then.`,
    ...(retry ? [retry] : []),
  ];
  const button = { label: "Update your card", url: `${siteUrl}${updateCardPath}` };
  return {
    subject: "Your Host Tools payment didn't go through",
    html: layout(p, lines.map(escapeHtml), button),
    text: textEmail(p, lines, button),
  };
}

export function finalReminderEmail(p: Profile, payment: FailedPayment, siteUrl: string): Email {
  const dueBy = new Date(payment.dueBy * 1000);
  const amount = money(payment.amountDue, payment.currency);
  const lines = [
    `This is a final reminder: your Host Tools payment of ${amount} (incl. GST) still hasn't gone through.`,
    `Please update your card by ${formatDueDate(dueBy)} to keep access to Host Tools. After that, your subscription ends and the dashboard, cleaner scheduling and AI Guest Replies stop.`,
  ];
  const button = { label: "Update your card", url: `${siteUrl}${updateCardPath}` };
  return {
    subject: `Final reminder: update your card by ${formatDueDate(dueBy)}`,
    html: layout(p, lines.map(escapeHtml), button),
    text: textEmail(p, lines, button),
  };
}

export function accessEndedEmail(p: Profile, status: SubscriptionStatus, siteUrl: string): Email {
  // Unpaid (if the account is set to mark it unpaid rather than cancel):
  // paying the invoice brings the same subscription back.
  const unpaid = status === "unpaid";
  const lines = [
    unpaid
      ? "We couldn't collect your Host Tools payment, so your access to Host Tools has ended."
      : "We couldn't collect your Host Tools payment, so your subscription has been cancelled and your access to Host Tools has ended.",
    "Cleaner scheduling and AI Guest Replies have stopped. Your properties, cleaners and saved work are still in your account.",
  ];
  const button = unpaid
    ? { label: "Update your card", url: `${siteUrl}${updateCardPath}` }
    : { label: "Subscribe again", url: `${siteUrl}/subscribe` };
  const after = [
    unpaid
      ? "Update your card and we'll take the overdue payment, and everything picks up where you left off."
      : "Subscribe again any time and everything picks up where you left off.",
  ];
  return {
    subject: "Your Host Tools access has ended",
    html: layout(p, lines.map(escapeHtml), button, after.map(escapeHtml)),
    text: textEmail(p, lines, button, after),
  };
}

// ---------- When they're sent ----------

// Ended for non-payment: Stripe cancelled it after the last retry failed,
// or (with "mark as unpaid" set) it went unpaid.
function endedForNonPayment(sub: Stripe.Subscription): boolean {
  if (sub.status === "unpaid") return true;
  return sub.status === "canceled" && sub.cancellation_details?.reason === "payment_failed";
}

// After every sync (webhook or cron): the "didn't go through" email for a
// newly failed renewal, and the "access ended" email when it's cancelled.
export async function sendPaymentEmails(
  profile: Profile,
  synced: {
    subscription: Stripe.Subscription | null;
    previousStatus: SubscriptionStatus | null;
    payment: FailedPayment | null;
  },
  siteUrl: string
): Promise<void> {
  const sub = synced.subscription;
  if (!sub) return;

  if (synced.payment) {
    await sendOnce(synced.payment.invoiceId, "payment_failed", profile, paymentFailedEmail(profile, synced.payment, siteUrl));
    return;
  }

  if (endedForNonPayment(sub)) {
    // Only as it ends: not for a subscription that ended long ago, which a
    // later sync (or the first one after this was released) would see.
    const endedAt = (sub.ended_at ?? sub.canceled_at ?? 0) * 1000;
    const justEnded =
      synced.previousStatus === "past_due" ||
      synced.previousStatus === "active" ||
      (sub.status === "canceled" && Date.now() - endedAt < 3 * DAY_MS);
    if (justEnded) await sendOnce(sub.id, "access_ended", profile, accessEndedEmail(profile, profileStatus(sub.status), siteUrl));
  }
}

// The final reminder, from the daily cron: sent once the end is within
// FINAL_REMINDER_DAYS, as long as the first email went at least a day
// earlier (with a short retry window, two emails at once would be noise).
export async function sendFinalReminder(profile: Profile, payment: FailedPayment, siteUrl: string): Promise<boolean> {
  const left = payment.dueBy * 1000 - Date.now();
  if (left <= 0 || left > FINAL_REMINDER_DAYS * DAY_MS) return false;
  const first = await sentAt(payment.invoiceId, "payment_failed");
  if (!first || Date.now() - first.getTime() < DAY_MS) return false;
  return sendOnce(payment.invoiceId, "final_reminder", profile, finalReminderEmail(profile, payment, siteUrl));
}
