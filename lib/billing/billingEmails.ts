// Server-only: the billing emails for Host Tools, sent from
// contact@autobnbs.com after each sync with Stripe (the webhook, and the
// daily cron for failed payments).
//
// Failed payments:
// 1. payment_failed: the first time a renewal invoice fails. "Update your
//    card by <date>", the date being Stripe's last retry (see
//    failedPayment() in stripeSync.ts), the same date the dashboard banner shows.
// 2. final_reminder: 3 days before that date, if it still isn't paid. Sent
//    by the daily cron (app/api/cron/payment-reminders).
// 3. access_ended: when Stripe gives up and cancels the subscription for
//    non-payment (or marks it unpaid, depending on the account's settings).
//
// Cancelling (the host's choice, in the Stripe portal):
// 4. cancel_scheduled: the subscription is set to end at the period end.
// 5. resumed: they changed their mind before it ended.
// 6. access_ended: it ended. The same record as the non-payment one (the
//    subscription's id), so a subscription only ever gets one of the two.
//
// Each email is recorded in billing_emails (supabase/payment_reminders.sql)
// before it's sent, so a webhook Stripe delivers twice, or a cron run that
// overlaps one, can't send it twice.

import type Stripe from "stripe";
import { button as emailButton, emailShell, escapeHtml } from "@/lib/cleaning/jobEmail";
import { sendEmail } from "@/lib/email/send";
import { recordActivity } from "@/lib/activity/record";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { SUPPORT_INBOX } from "@/lib/support/emails";
import { formatDueDate, paymentFailedMessage } from "./paymentDates";
import { updateCardPath } from "./paymentLinks";
import { FOUNDING_OFFER } from "./plans";
import { describeSubscription, profileStatus, type FailedPayment, type Profile } from "./stripeSync";
import type { SubscriptionStatus } from "./status";

type Kind = "payment_failed" | "final_reminder" | "access_ended" | "cancel_scheduled" | "resumed";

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
  if (!process.env.RESEND_API_KEY) throw new Error(`RESEND_API_KEY is missing, so the ${kind} email to ${profile.id} wasn't sent.`);
  if (!(await claim(ref, kind, profile.id))) return false;
  try {
    await sendEmail({
      from: `AutoBNBs <${SUPPORT_INBOX}>`,
      to: profile.email,
      replyTo: SUPPORT_INBOX,
      subject: email.subject,
      html: email.html,
      text: email.text,
      kind: `billing.${kind}`,
      audience: "host",
      userId: profile.id,
      category: "essential",
      idempotencyKey: `billing-${kind}-${ref}`,
    });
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

// The shared branded shell (lib/cleaning/jobEmail.ts). Paragraphs arrive escaped.
function layout(p: Profile, paragraphs: string[], button: { label: string; url: string }, after: string[] = []): Email["html"] {
  const para = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#374151;">${s}</p>`;
  const content = `
        <tr>
          <td style="padding:0 4px;">
            ${para(`Hi ${escapeHtml(firstName(p))},`)}
            ${paragraphs.map(para).join("\n            ")}
          </td>
        </tr>
        <tr>
          <td style="padding:8px 4px 24px;">
            ${emailButton(button.url, button.label, "primary")}
          </td>
        </tr>
        <tr>
          <td style="padding:0 4px;">
            ${after.map(para).join("\n            ")}
            ${para(`Questions? Just reply to this email.`)}
            ${para(`The AutoBNBs Team<br /><a href="mailto:${SUPPORT_INBOX}" style="color:#6b7280">${SUPPORT_INBOX}</a>`)}
          </td>
        </tr>`;
  // The first paragraph is the inbox preview.
  const preview = (paragraphs[0] ?? "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return emailShell(preview, content);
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
      ? "Update your card within 30 days and we'll take the overdue payment, and everything picks up where you left off."
      : "Subscribe again within 30 days and everything picks up where you left off.",
    KEPT_30_DAYS,
  ];
  return {
    subject: "Your Host Tools access has ended",
    html: layout(p, lines.map(escapeHtml), button, after.map(escapeHtml)),
    text: textEmail(p, lines, button, after),
  };
}

const billingPath = "/dashboard?section=billing";

// How long an ended account's data is kept (lib/retention.ts, Privacy Policy).
const KEPT_30_DAYS =
  "We keep your account and data for 30 days in case you come back, then delete them for good. (Billing records stay with Stripe for 7 years, as tax law requires.)";

// The founding member price, as the cancel email words it: "$119/month".
const perMonth = (dollars: number) =>
  `${new Intl.NumberFormat("en-NZ", { style: "currency", currency: "NZD" }).format(dollars).replace(/\.00$/, "")}/month`;

export function cancelScheduledEmail(
  p: Profile,
  details: { endsOn: string; foundingPrice: number | null },
  siteUrl: string
): Email {
  const ends = formatDueDate(details.endsOn);
  const founding =
    details.foundingPrice !== null
      ? [
          `As a ${FOUNDING_OFFER.name.toLowerCase()}, you pay ${perMonth(details.foundingPrice)} + GST for your first property for life. If you let your subscription end, you lose that price: subscribing again later is at the standard price.`,
        ]
      : [];
  const lines = [
    `Your Host Tools subscription is cancelled. You'll keep access until ${ends}.`,
    ...founding,
    "Changed your mind? Resume anytime from Billing before then, and nothing changes.",
    `After ${ends}, we keep your account and data for 30 days in case you come back, then delete them for good.`,
  ];
  const button = { label: "Go to Billing", url: `${siteUrl}${billingPath}` };
  return {
    subject: `Your Host Tools subscription ends on ${ends}`,
    html: layout(p, lines.map(escapeHtml), button),
    text: textEmail(p, lines, button),
  };
}

export function resumedEmail(p: Profile, nextBilling: string | null, siteUrl: string): Email {
  const lines = [
    "Your subscription is back on. Thanks for staying with Host Tools.",
    nextBilling
      ? `Nothing else changes: your plan renews as usual on ${formatDueDate(nextBilling)}.`
      : "Nothing else changes: your plan renews as usual.",
  ];
  const button = { label: "Go to Billing", url: `${siteUrl}${billingPath}` };
  return {
    subject: "Your Host Tools subscription is back on",
    html: layout(p, lines.map(escapeHtml), button),
    text: textEmail(p, lines, button),
  };
}

// The end of a subscription the host cancelled. "30 days" matches the
// Privacy Policy and lib/retention.ts.
export function cancelledEndedEmail(p: Profile, siteUrl: string): Email {
  const lines = [
    "Your Host Tools access has ended. Thanks for using Host Tools.",
    "Subscribe again within 30 days and everything picks up where you left off.",
    KEPT_30_DAYS,
  ];
  const button = { label: "Subscribe again", url: `${siteUrl}/subscribe` };
  return {
    subject: "Your Host Tools access has ended",
    html: layout(p, lines.map(escapeHtml), button),
    text: textEmail(p, lines, button),
  };
}

// ---------- When they're sent ----------

// Ended for non-payment: Stripe cancelled it after the last retry failed,
// or (with "mark as unpaid" set) it went unpaid.
function endedForNonPayment(sub: Stripe.Subscription): boolean {
  if (sub.status === "unpaid") return true;
  return sub.status === "canceled" && sub.cancellation_details?.reason === "payment_failed";
}

// After every sync (webhook or cron): whichever of the emails the
// subscription's state now calls for. Each goes once.
export async function sendBillingEmails(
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
    await recordActivity({
      userId: profile.id,
      type: "billing.payment_failed",
      title: "Your Host Tools payment didn't go through: update your card",
      link: "/dashboard?section=billing",
      key: `billing.payment_failed:${synced.payment.invoiceId}`,
    });
    await sendOnce(synced.payment.invoiceId, "payment_failed", profile, paymentFailedEmail(profile, synced.payment, siteUrl));
  }

  if (sub.status === "canceled" || sub.status === "unpaid") {
    // Only as it ends: not for a subscription that ended long ago, which a
    // later sync (or the first one after this was released) would see.
    const endedAt = (sub.ended_at ?? sub.canceled_at ?? 0) * 1000;
    const justEnded =
      synced.previousStatus === "past_due" ||
      synced.previousStatus === "active" ||
      synced.previousStatus === "trialing" ||
      (sub.status === "canceled" && Date.now() - endedAt < 3 * DAY_MS);
    if (!justEnded) return;
    const email = endedForNonPayment(sub)
      ? accessEndedEmail(profile, profileStatus(sub.status), siteUrl)
      : cancelledEndedEmail(profile, siteUrl);
    await sendOnce(sub.id, "access_ended", profile, email);
    return;
  }

  // Back to good standing after a failed payment.
  if (synced.previousStatus === "past_due" && (sub.status === "active" || sub.status === "trialing")) {
    const invoice = typeof sub.latest_invoice === "string" ? sub.latest_invoice : sub.latest_invoice?.id;
    await recordActivity({
      userId: profile.id,
      type: "billing.payment_fixed",
      title: "Payment received: your Host Tools subscription is back in good standing",
      link: "/dashboard?section=billing",
      key: `billing.payment_fixed:${invoice ?? sub.id}`,
    });
  }

  if (!["active", "trialing", "past_due"].includes(sub.status)) return;
  if (sub.cancel_at_period_end || sub.cancel_at) {
    // Each cancellation is its own (canceled_at is when it was asked for),
    // so cancelling again after resuming sends this again. Not for one
    // asked for days ago (already cancelling when this was released).
    const askedAt = sub.canceled_at;
    if (!askedAt || Date.now() - askedAt * 1000 > 3 * DAY_MS) return;
    const details = await describeSubscription(sub);
    if (!details.cancelAt) return;
    await sendOnce(
      `${sub.id}:${askedAt}`,
      "cancel_scheduled",
      profile,
      cancelScheduledEmail(
        profile,
        { endsOn: details.cancelAt, foundingPrice: details.foundingMember ? details.prices.first : null },
        siteUrl
      )
    );
  } else {
    // Running and not cancelling: answer any cancellation email this
    // subscription got that hasn't had its "back on" email yet.
    const unanswered = await unansweredCancellations(sub.id);
    if (unanswered.length === 0) return;
    const details = await describeSubscription(sub);
    for (const ref of unanswered) {
      await sendOnce(ref, "resumed", profile, resumedEmail(profile, details.nextBillingDate, siteUrl));
    }
  }
}

async function unansweredCancellations(subscriptionId: string): Promise<string[]> {
  const like = encodeURIComponent(`${subscriptionId}:*`);
  const res = await supabaseRest(`billing_emails?ref=like.${like}&kind=in.(cancel_scheduled,resumed)&select=ref,kind`, {
    method: "GET",
  });
  const rows = (await res.json()) as { ref: string; kind: Kind }[];
  const resumed = new Set(rows.filter((r) => r.kind === "resumed").map((r) => r.ref));
  return rows.filter((r) => r.kind === "cancel_scheduled" && !resumed.has(r.ref)).map((r) => r.ref);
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
