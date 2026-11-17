// Server-only: what happens to a host's Hospitable links when their
// subscription changes. Called by the Stripe webhook after each sync.
//
// When it ends (cancelled, unpaid or gone), every linked property is marked
// "needs unlinking": the AI stops answering for it (see sync.ts), it shows
// under "To unlink" on /admin/hospitable, and the admins (ADMIN_EMAILS) get
// an email so someone leaves the co-host role on Airbnb, as Terms §13
// promises. If they resubscribe before that, the marks are cleared.

import { sendEmail } from "@/lib/email/send";
import { adminEmails } from "@/lib/admin";
import { isEntitled } from "@/lib/billing/status";
import { escapeHtml } from "@/lib/cleaning/jobEmail";
import { SITE_ORIGIN } from "@/lib/site";
import * as store from "./store";

export async function updateLinksForSubscription(
  host: { id: string; name: string; email: string },
  status: string
): Promise<void> {
  if (isEntitled(status)) {
    await store.setNeedsUnlink(host.id, false);
    return;
  }
  const links = await store.unmarkedLinksFor(host.id);
  if (links.length === 0) return;

  // Emailed before marking, so a failed email is tried again on the
  // customer's next Stripe event. Once marked, repeat events find nothing
  // new, so admins hear about each property once.
  await emailAdmins(host, { kind: "ended", status }, links);
  await store.setNeedsUnlink(host.id, true);
}

// The host is deleting their account (Account settings). Their links go
// with it, so they'll never show under "To unlink": this email is the only
// reminder to leave the co-host role on Airbnb. Throws if it can't be sent,
// so the deletion stops and the host can try again.
export async function notifyAdminsOfDeletedAccount(host: { id: string; name: string; email: string }): Promise<void> {
  const links = await store.linksFor(host.id);
  if (links.length === 0) return;
  if (adminEmails().length === 0 || !process.env.RESEND_API_KEY) {
    throw new Error("ADMIN_EMAILS or RESEND_API_KEY is missing, so admins can't be told to remove the co-host role.");
  }
  await emailAdmins(host, { kind: "deleted" }, links);
}

// The host disconnected one property (its Guest replies section). Replies
// already stopped; admins are told to leave the co-host role and unlink it.
export async function notifyAdminsOfDisconnect(host: { id: string; name: string; email: string }, link: store.LinkRow): Promise<void> {
  await emailAdmins(host, { kind: "disconnected" }, [link]);
}

async function emailAdmins(
  host: { id: string; name: string; email: string },
  reason: { kind: "ended"; status: string } | { kind: "deleted" } | { kind: "disconnected" },
  links: store.LinkRow[]
): Promise<void> {
  const to = adminEmails();
  const key = process.env.RESEND_API_KEY;
  if (to.length === 0 || !key) {
    // Still marked, so they show on the admin page.
    console.error("Unlink email not sent: ADMIN_EMAILS or RESEND_API_KEY is missing.");
    return;
  }

  const names = await Promise.all(
    links.map(async (l) => ({
      hospitable: l.hospitable_name || l.hospitable_property_id,
      scheduler: await store.propertyName(l.user_id, l.property_id).catch(() => ""),
    }))
  );
  const who = host.name ? `${host.name} (${host.email})` : host.email;
  const admin = `${(process.env.SITE_URL || SITE_ORIGIN).replace(/\/+$/, "")}/admin/hospitable`;
  const list = names
    .map((n) => `<li>${escapeHtml(n.hospitable)}${n.scheduler ? ` &middot; ${escapeHtml(n.scheduler)}` : ""}</li>`)
    .join("");
  const deleted = reason.kind === "deleted";
  // A deleted account's links are gone, so there's nothing left to unlink here.
  const whatHtml =
    reason.kind === "deleted"
      ? "account has been <strong>deleted</strong>"
      : reason.kind === "disconnected"
        ? "guest replies were <strong>disconnected</strong> by the host"
        : `subscription is now <strong>${escapeHtml(reason.status)}</strong>`;
  const whatText =
    reason.kind === "deleted" ? "account has been deleted" : reason.kind === "disconnected" ? "guest replies were disconnected by the host" : `subscription is now ${reason.status}`;
  const them = links.length === 1 ? "it" : "them";

  await sendEmail({
    kind: deleted ? "admin.unlink_deleted" : reason.kind === "disconnected" ? "admin.unlink_disconnected" : "admin.unlink_ended",
    audience: "admin",
    // A deleted account's id is gone by the time this is logged.
    userId: null,
    category: "essential",
    to,
    subject: `Remove co-host: ${host.email}'s ${deleted ? "account was deleted" : reason.kind === "disconnected" ? "property was disconnected" : "subscription ended"}`,
    html: `<p>${escapeHtml(who)}'s Host Tools ${whatHtml}.</p>
<p>AI Guest Replies has stopped for ${links.length === 1 ? "this property" : "these properties"}. Please remove us as co-host on Airbnb${deleted ? "" : `, then unlink ${them}`}:</p>
<ul>${list}</ul>
${deleted ? "" : `<p><a href="${escapeHtml(admin)}">Open the To unlink list</a></p>`}`,
    text: `${who}'s Host Tools ${whatText}.\n\nAI Guest Replies has stopped for:\n${names
      .map((n) => `- ${n.hospitable}${n.scheduler ? ` (${n.scheduler})` : ""}`)
      .join("\n")}\n\nRemove us as co-host on Airbnb${deleted ? "." : `, then unlink ${them} at ${admin}`}`,
  });
}
