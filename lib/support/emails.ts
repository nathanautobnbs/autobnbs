// Server-only: the two emails for a dashboard support request (see
// app/api/support/route.ts): one to us, one copy to the host.

import { HOST_TOOLS_PLAN } from "@/lib/billing/plans";
import { escapeHtml } from "@/lib/cleaning/jobEmail";

export const SUPPORT_INBOX = "contact@autobnbs.com";

export type SupportRequest = {
  subject: string;
  message: string;
  screenshot: { filename: string; content: string; contentType: string } | null;
  customer: {
    id: string;
    name: string;
    email: string;
    phone: string;
    status: string;
    propertyLimit: number;
    cancelAt: string | null;
    stripeCustomerId: string | null;
  };
};

const nzDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "long", year: "numeric", timeZone: "Pacific/Auckland" });

export function planSummary(c: SupportRequest["customer"]): string {
  const properties = `${c.propertyLimit} ${c.propertyLimit === 1 ? "property" : "properties"}`;
  const base = c.status === "none" ? "No subscription" : `${HOST_TOOLS_PLAN.name} plan, ${properties}, ${c.status.replace("_", " ")}`;
  return c.cancelAt ? `${base} (cancelled, ends ${nzDate(c.cancelAt)})` : base;
}

const htmlMessage = (s: string) => escapeHtml(s).replace(/\r?\n/g, "<br />");

export function buildSupportEmails(r: SupportRequest) {
  const c = r.customer;
  const name = c.name.trim() || c.email;
  // No quotes, commas or angle brackets in the display name.
  const replyTo = c.name.trim() ? `${c.name.replace(/[<>",\r\n]/g, "").trim()} <${c.email}>` : c.email;
  const plan = planSummary(c);
  const details: [string, string][] = [
    ["Name", c.name.trim() || "(not set)"],
    ["Email", c.email],
    ["Phone", c.phone.trim() || "(not set)"],
    ["Account id", c.id],
    ["Plan", plan],
    ["Stripe customer", c.stripeCustomerId ?? "(none)"],
    ["Screenshot", r.screenshot ? "Attached" : "None"],
  ];

  const toUs = {
    subject: `[Support] ${r.subject} (${c.email})`,
    html: `<p><strong>Support request from the Host Tools dashboard.</strong> Reply to this email to answer ${escapeHtml(name)}.</p>
<table cellpadding="4" cellspacing="0" style="border-collapse:collapse;font-size:14px">
${details.map(([k, v]) => `<tr><td style="color:#6b7280;padding-right:16px">${k}</td><td>${escapeHtml(v)}</td></tr>`).join("\n")}
</table>
<h3 style="margin:20px 0 6px">${escapeHtml(r.subject)}</h3>
<p style="white-space:normal;font-size:15px;line-height:1.6">${htmlMessage(r.message)}</p>`,
    text: `Support request from the Host Tools dashboard. Reply to this email to answer ${name}.

${details.map(([k, v]) => `${k}: ${v}`).join("\n")}

Subject: ${r.subject}

${r.message}`,
  };

  const firstName = (c.name.trim().split(/\s+/)[0] || "there").slice(0, 50);
  const toCustomer = {
    subject: `We've got your message: ${r.subject}`,
    html: `<p>Hi ${escapeHtml(firstName)},</p>
<p>Thanks for getting in touch. We've received your message and will reply to this email address, usually within one business day.</p>
<p style="margin:20px 0 6px;color:#6b7280;font-size:13px">Your message</p>
<p style="margin:0 0 4px"><strong>${escapeHtml(r.subject)}</strong></p>
<p style="font-size:15px;line-height:1.6">${htmlMessage(r.message)}</p>
${r.screenshot ? `<p style="color:#6b7280;font-size:13px">Your screenshot came through too.</p>` : ""}
<p>If there's anything to add, just reply to this email.</p>
<p>The AutoBNBs Team<br /><a href="mailto:${SUPPORT_INBOX}">${SUPPORT_INBOX}</a></p>`,
    text: `Hi ${firstName},

Thanks for getting in touch. We've received your message and will reply to this email address, usually within one business day.

Your message:
${r.subject}

${r.message}
${r.screenshot ? "\nYour screenshot came through too.\n" : ""}
If there's anything to add, just reply to this email.

The AutoBNBs Team
${SUPPORT_INBOX}`,
  };

  return { replyTo, toUs, toCustomer };
}
