// Server-only: what happens to a host's Hospitable links when their
// subscription changes. Called by the Stripe webhook after each sync.
//
// When it ends (cancelled, unpaid or gone), every linked property is marked
// "needs unlinking": the AI stops answering for it (see sync.ts), it shows
// under "To unlink" on /admin/hospitable, and the admins (ADMIN_EMAILS) get
// an email so someone leaves the co-host role on Airbnb, as Terms §13
// promises. If they resubscribe before that, the marks are cleared.

import { Resend } from "resend";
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
  await emailAdmins(host, status, links);
  await store.setNeedsUnlink(host.id, true);
}

async function emailAdmins(
  host: { id: string; name: string; email: string },
  status: string,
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

  const { error } = await new Resend(key).emails.send({
    from: "AutoBNBs <contact@autobnbs.com>",
    to,
    subject: `Remove co-host: ${host.email}'s subscription ended`,
    html: `<p>${escapeHtml(who)}'s Host Tools subscription is now <strong>${escapeHtml(status)}</strong>.</p>
<p>AI Guest Replies has stopped for ${links.length === 1 ? "this property" : "these properties"}. Please remove us as co-host on Airbnb, then unlink ${links.length === 1 ? "it" : "them"}:</p>
<ul>${list}</ul>
<p><a href="${escapeHtml(admin)}">Open the To unlink list</a></p>`,
    text: `${who}'s Host Tools subscription is now ${status}.\n\nAI Guest Replies has stopped for:\n${names
      .map((n) => `- ${n.hospitable}${n.scheduler ? ` (${n.scheduler})` : ""}`)
      .join("\n")}\n\nRemove us as co-host on Airbnb, then unlink them at ${admin}`,
  });
  if (error) throw new Error(`Unlink email failed: ${error.message}`);
}
