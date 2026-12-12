// The account emails (welcome, plan changes, security notices) and the
// alerts added with them (a guest message that needs the host, an email to
// a cleaner that couldn't be delivered). Built on the same branded shell as
// the cleaning emails (lib/cleaning/jobEmail.ts).

import {
  INK,
  buildHostAlertEmail,
  buildHostAlertText,
  button,
  emailShell,
  escapeHtml,
  type HostAlertInput,
} from "@/lib/cleaning/jobEmail";
import { FLAG_LABELS, type FlagReason } from "@/lib/guest-replies/types";
import { formatDueDate } from "@/lib/billing/paymentDates";
import { COMPANY } from "@/lib/legal";

export type Email = { subject: string; html: string; text: string };

const firstName = (name: string) => (name.trim().split(/\s+/)[0] || "there").slice(0, 50);
const plural = (n: number) => `${n} ${n === 1 ? "property" : "properties"}`;
const base = (siteUrl: string) => siteUrl.replace(/\/+$/, "");

// "Monday 16 November 2026 at 7:45 pm", New Zealand time.
export function nzDateTime(at: Date): string {
  const date = at.toLocaleDateString("en-NZ", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Pacific/Auckland" });
  const time = at.toLocaleTimeString("en-NZ", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Pacific/Auckland" });
  return `${date} at ${time}`;
}

type Block = { text: string } | { steps: string[] };

// A heading, "Hi <name>,", paragraphs (or a numbered list), one button,
// and an optional line after it.
function simpleEmail(o: {
  name: string;
  headline: string;
  preheader: string;
  blocks: Block[];
  button: { label: string; url: string };
  after?: string[];
}): Pick<Email, "html" | "text"> {
  const p = (s: string) => `<p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#374151;">${escapeHtml(s)}</p>`;
  const blockHtml = (b: Block) =>
    "text" in b
      ? p(b.text)
      : `<ol style="margin:12px 0 0;padding:0 0 0 22px;font-size:16px;line-height:24px;color:#374151;">${b.steps
          .map((s) => `<li style="margin:0 0 8px;">${escapeHtml(s)}</li>`)
          .join("")}</ol>`;
  const content = `
        <tr>
          <td style="padding:0 4px;">
            <h1 style="margin:0;font-size:24px;line-height:30px;font-weight:700;color:${INK};">${escapeHtml(o.headline)}</h1>
            ${p(`Hi ${firstName(o.name)},`)}
            ${o.blocks.map(blockHtml).join("\n            ")}
          </td>
        </tr>
        <tr>
          <td style="padding:24px 4px 0;">
            ${button(o.button.url, o.button.label, "primary")}
          </td>
        </tr>${
          o.after?.length
            ? `
        <tr>
          <td style="padding:12px 4px 0;">
            ${o.after.map((s) => p(s)).join("\n            ")}
          </td>
        </tr>`
            : ""
        }`;
  const text = [
    o.headline,
    "",
    `Hi ${firstName(o.name)},`,
    "",
    ...o.blocks.flatMap((b) => ("text" in b ? [b.text, ""] : [...b.steps.map((s, i) => `${i + 1}. ${s}`), ""])),
    `${o.button.label}: ${o.button.url}`,
    ...(o.after?.length ? ["", ...o.after] : []),
  ].join("\n");
  return { html: emailShell(o.preheader, content), text };
}

// ---------- Welcome ----------

export function welcomeEmail(name: string, siteUrl: string): Email {
  const headline = "Welcome to AutoBNBs Host Tools";
  return {
    subject: `Welcome to Host Tools, ${firstName(name)}`,
    ...simpleEmail({
      name,
      headline,
      preheader: "Three quick steps to get your property set up.",
      blocks: [
        { text: "Thanks for joining. Here's how to get set up in a few minutes:" },
        {
          steps: [
            "Add your property, with its address and Airbnb calendar link, under Properties.",
            "Add your cleaner in the Cleaning Scheduler. Every check-out then becomes a clean you can send them in one click.",
            "Write your house info (wifi, check-in steps, house rules) so AI Guest Replies can answer your guests.",
          ],
        },
      ],
      button: { label: "Open your dashboard", url: `${base(siteUrl)}/dashboard` },
      after: ["Questions? Just reply to this email."],
    }),
  };
}

// ---------- Plan changes ----------

// More properties: each added one was charged in full today.
export function propertiesAddedEmail(
  name: string,
  o: { added: number; total: number; charge: string | null; properties: string[] },
  siteUrl: string
): Email {
  const headline = o.added === 1 ? "A property was added to your plan" : `${plural(o.added)} were added to your plan`;
  return {
    subject: o.added === 1 ? "Property added to your Host Tools plan" : `${plural(o.added)} added to your Host Tools plan`,
    ...simpleEmail({
      name,
      headline,
      preheader: o.charge ? `${o.charge} charged today.` : `Your plan now covers ${plural(o.total)}.`,
      blocks: [
        {
          text: o.charge
            ? `Your Host Tools plan now covers ${plural(o.total)}. ${o.charge} was charged today, and your receipt is under Billing.`
            : `Your Host Tools plan now covers ${plural(o.total)}. There's nothing to pay today: you'd already paid for ${o.added === 1 ? "this property" : "these properties"} until your next billing date.`,
        },
        {
          text: o.properties.length
            ? `Your properties so far: ${o.properties.join(", ")}. Add the new one under Properties.`
            : "Add your new property under Properties.",
        },
      ],
      button: { label: "Go to Properties", url: `${base(siteUrl)}/dashboard?section=properties` },
      after: ["Questions? Just reply to this email."],
    }),
  };
}

// Fewer properties: the lower price applies from the next billing date.
export function propertiesRemovedEmail(
  name: string,
  o: { removed: number; total: number; nextBillingDate: string | null; properties: string[] },
  siteUrl: string
): Email {
  const when = o.nextBillingDate ? `at your next billing date (${formatDueDate(o.nextBillingDate)})` : "at your next billing date";
  return {
    subject: o.removed === 1 ? "Property removed from your Host Tools plan" : `${plural(o.removed)} removed from your Host Tools plan`,
    ...simpleEmail({
      name,
      headline: o.removed === 1 ? "A property was removed from your plan" : `${plural(o.removed)} were removed from your plan`,
      preheader: `Your billing drops ${when}.`,
      blocks: [
        { text: `Your Host Tools plan now covers ${plural(o.total)}. Your billing drops ${when}. Until then, nothing else changes.` },
        ...(o.properties.length ? [{ text: `Properties on your plan: ${o.properties.join(", ")}.` }] : []),
      ],
      button: { label: "Go to Billing", url: `${base(siteUrl)}/dashboard?section=billing` },
      after: ["Questions? Just reply to this email."],
    }),
  };
}

// ---------- Security ----------

const notYou = "If this wasn't you, reply to this email or reset your password straight away.";

export function passwordChangedEmail(name: string, accountEmail: string, at: Date, siteUrl: string): Email {
  return {
    subject: "Your AutoBNBs password was changed",
    ...simpleEmail({
      name,
      headline: "Your password was changed",
      preheader: "If this wasn't you, reset your password straight away.",
      blocks: [
        { text: `The password for your AutoBNBs account (${accountEmail}) was changed on ${nzDateTime(at)}, New Zealand time.` },
        { text: notYou },
      ],
      button: { label: "Reset your password", url: `${base(siteUrl)}/forgot-password` },
    }),
  };
}

export function emailChangedEmail(name: string, o: { oldEmail: string; newEmail: string; at: Date; to: "old" | "new" }, siteUrl: string): Email {
  return {
    subject: "Your AutoBNBs email address was changed",
    ...simpleEmail({
      name,
      headline: "Your email address was changed",
      preheader: "If this wasn't you, reply to this email straight away.",
      blocks: [
        {
          text: `The email address for your AutoBNBs account was changed from ${o.oldEmail} to ${o.newEmail} on ${nzDateTime(o.at)}, New Zealand time.`,
        },
        {
          text:
            o.to === "old"
              ? `We're letting you know at your old address too. From now on, you log in with ${o.newEmail}.`
              : `From now on, you log in with ${o.newEmail}.`,
        },
        { text: notYou },
      ],
      button: { label: "Reset your password", url: `${base(siteUrl)}/forgot-password` },
    }),
  };
}

// ---------- Alerts ----------

// The reasons that can't wait, as the email's tone shows.
const URGENT: FlagReason[] = ["complaint", "damage", "safety", "lockout", "refund"];

export function guestNeedsYouEmail(
  hostName: string,
  g: { guestName: string; propertyName: string; reason: FlagReason; summary: string; message: string; propertyId: string },
  siteUrl: string
): Email {
  const urgent = URGENT.includes(g.reason);
  const guest = g.guestName || "A guest";
  const excerpt = g.message.length > 600 ? `${g.message.slice(0, 600).trimEnd()}…` : g.message;
  const alert: HostAlertInput = {
    hostName,
    tone: urgent ? "danger" : "info",
    badge: urgent ? `Urgent: ${FLAG_LABELS[g.reason]}` : FLAG_LABELS[g.reason],
    headline: `${guest} needs you at ${g.propertyName}`,
    body: urgent
      ? `${guest} needs a reply from you, and the AI has left it for you to answer. Please reply as soon as you can.`
      : `the AI couldn't answer ${guest}'s message, so it's waiting for you to reply.`,
    details: [
      ["Guest", guest],
      ["Property", g.propertyName],
      ["What it's about", g.summary],
      ["Their message", excerpt],
    ],
    buttons: [{ label: "Reply in AI Guest Replies", url: `${base(siteUrl)}/dashboard?section=guests&property=${encodeURIComponent(g.propertyId)}` }],
  };
  return {
    subject: urgent ? `Urgent: ${guest} needs you at ${g.propertyName} (${FLAG_LABELS[g.reason].toLowerCase()})` : `${guest} needs a reply at ${g.propertyName}`,
    html: buildHostAlertEmail(alert),
    text: buildHostAlertText(alert),
  };
}

export function cleanerUndeliverableEmail(
  hostName: string,
  c: { cleanerName: string; cleanerEmail: string; problem: "bounced" | "complained"; subject: string },
  siteUrl: string
): Email {
  const alert: HostAlertInput = {
    hostName,
    tone: "danger",
    badge: c.problem === "bounced" ? "Email bounced" : "Marked as spam",
    headline: `We couldn't deliver to ${c.cleanerName}: check their email address`,
    body:
      c.problem === "bounced"
        ? `our email to ${c.cleanerName} bounced, so they may not know about their cleans. Check their email address in the Cleaning Scheduler, and give them a call in the meantime.`
        : `${c.cleanerName} marked our email as spam, so they won't get more emails from us at this address. Give them a call, or add a different email address for them.`,
    details: [
      ["Cleaner", c.cleanerName],
      ["Email address", c.cleanerEmail],
      ["The email", c.subject],
    ],
    buttons: [{ label: "Check their details", url: `${base(siteUrl)}/dashboard?section=cleaning` }],
  };
  return {
    subject: `We couldn't deliver to ${c.cleanerName}: check their email address`,
    html: buildHostAlertEmail(alert),
    text: buildHostAlertText(alert),
  };
}

// ---------- Newsletter ----------

// Double opt-in (lib/newsletter.ts): nothing is subscribed until the
// button's page is confirmed.
export function buildNewsletterConfirmEmail(link: string): Email {
  const headline = "Confirm your subscription";
  return {
    subject: "Confirm your AutoBNBs newsletter subscription",
    ...simpleEmail({
      name: "",
      headline,
      preheader: "One click to start getting hosting tips and AutoBNBs news.",
      blocks: [
        {
          text: "Someone (hopefully you) asked to get the AutoBNBs newsletter at this address: hosting tips and AutoBNBs news, about once a month.",
        },
        { text: "Please confirm it's you. The link works for 7 days." },
      ],
      button: { label: "Confirm my subscription", url: link },
      after: [
        "Didn't ask for this? Just ignore this email and you won't hear from us.",
        "Every newsletter has an unsubscribe link at the bottom.",
      ],
    }),
  };
}

// ---------- Newsletter issues (lib/newsletter/publish.ts) ----------

const small = (s: string) => `<p style="margin:8px 0 0;font-size:12px;line-height:18px;color:#9ca3af;">${s}</p>`;
const SENDER_LINE = `AutoBNBs Ltd, ${COMPANY.location} · ${COMPANY.email}`;

function issueContent(o: { greeting?: string; title: string; summary: string; button: { label: string; url: string }; footer: string[] }): string {
  const p = (s: string) => `<p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#374151;">${escapeHtml(s)}</p>`;
  return `
        <tr>
          <td style="padding:0 4px;">
            <p style="margin:0 0 6px;font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#be185d;">AutoBNBs newsletter</p>
            <h1 style="margin:0;font-size:24px;line-height:30px;font-weight:700;color:${INK};">${escapeHtml(o.title)}</h1>
            ${o.greeting ? p(o.greeting) : ""}
            ${o.summary ? p(o.summary) : ""}
          </td>
        </tr>
        <tr>
          <td style="padding:24px 4px 0;">
            ${button(o.button.url, o.button.label, "primary")}
          </td>
        </tr>
        <tr>
          <td style="padding:20px 4px 0;">
            ${o.footer.map(small).join("\n            ")}
          </td>
        </tr>`;
}

// To current customers: "New issue: <title>", read in the dashboard. An
// optional email ("Newsletter" in email settings): sendEmail adds "Manage
// email settings"; this adds a one-click unsubscribe and who it's from.
export function newsletterIssueEmail(name: string, issue: { title: string; summary: string }, readUrl: string, unsubscribeUrl: string): Email {
  const html = emailShell(
    issue.summary || "A new AutoBNBs newsletter issue is out.",
    issueContent({
      greeting: `Hi ${firstName(name)}, a new issue is out.`,
      title: issue.title,
      summary: issue.summary,
      button: { label: "Read it in your dashboard", url: readUrl },
      footer: [
        `You're getting this because you're an AutoBNBs Host Tools customer. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#9ca3af;text-decoration:underline;">Unsubscribe from newsletter emails</a>.`,
        escapeHtml(SENDER_LINE),
      ],
    })
  );
  const text = [
    "AutoBNBs newsletter",
    issue.title,
    "",
    `Hi ${firstName(name)}, a new issue is out.`,
    ...(issue.summary ? ["", issue.summary] : []),
    "",
    `Read it in your dashboard: ${readUrl}`,
    "",
    "You're getting this because you're an AutoBNBs Host Tools customer.",
    `Unsubscribe from newsletter emails: ${unsubscribeUrl}`,
    SENDER_LINE,
  ].join("\n");
  return { subject: `New issue: ${issue.title}`, html, text };
}

// The Resend broadcast to the Newsletter segment (footer subscribers):
// links to /newsletter. Resend fills in {{{RESEND_UNSUBSCRIBE_URL}}}.
export function newsletterBroadcastEmail(issue: { title: string; summary: string }, readUrl: string): Email {
  const html = emailShell(
    issue.summary || "A new AutoBNBs newsletter issue is out.",
    issueContent({
      title: issue.title,
      summary: issue.summary,
      button: { label: "Read the issue", url: readUrl },
      footer: [
        `You're getting this because you subscribed at autobnbs.com. <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#9ca3af;text-decoration:underline;">Unsubscribe</a>.`,
        escapeHtml(SENDER_LINE),
      ],
    })
  ).replace("Sent with AutoBNBs Host Tools.", "AutoBNBs newsletter.");
  const text = [
    "AutoBNBs newsletter",
    issue.title,
    ...(issue.summary ? ["", issue.summary] : []),
    "",
    `Read the issue: ${readUrl}`,
    "",
    "You're getting this because you subscribed at autobnbs.com.",
    "Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}",
    SENDER_LINE,
  ].join("\n");
  return { subject: issue.title, html, text };
}
