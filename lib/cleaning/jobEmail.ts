import { SITE_ORIGIN } from "@/lib/site";
import { formatDate, formatTime } from "./dates";
import { describeTurnover } from "./jobs";

// Email HTML is table-based with inline styles only — Gmail strips <style>
// blocks in many cases and ignores most modern layout CSS. Everything
// user-supplied goes through escapeHtml before it reaches the markup.

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Single line, bounded length — keeps user text out of headers and layout.
export const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "";

// Like clean(), but keeps line breaks (collapsing blank-line runs).
export const cleanMultiline = (value: unknown, max: number) =>
  typeof value === "string"
    ? value.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max)
    : "";

const mapsUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

const telUrl = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

const multiline = (s: string) => escapeHtml(s).replace(/\n/g, "<br />");

const LOGO_URL = `${SITE_ORIGIN}/logoman.png`;
export const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const INK = "#111827";
export const MUTED = "#6b7280";
export const LINE = "#F3D9E7";
export const TINT = "#FFF7FB";

export type HostContact = { name: string; email: string; phone: string };

// White page, logo, then the caller's content in a 560px column. Shared by
// every customer email (lib/email/templates.ts builds on it too).
// EMAIL_FOOTER_SLOT is where lib/email/send.ts adds "Manage email
// settings" to optional emails.
export const EMAIL_FOOTER_SLOT = "<!--email-footer-->";
export function emailShell(preheader: string, content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>AutoBNBs</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#ffffff;">
  <tr>
    <td align="center" style="padding:28px 16px 40px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;font-family:${FONT};color:${INK};">
        <tr>
          <td style="padding:0 4px 28px;">
            <img src="${LOGO_URL}" alt="AutoBNBs" width="132" style="display:block;width:132px;max-width:132px;height:auto;border:0;" />
          </td>
        </tr>
${content}
        <tr>
          <td style="padding:28px 4px 0;font-size:12px;line-height:18px;color:#9ca3af;">
            Sent with AutoBNBs Host Tools.${EMAIL_FOOTER_SLOT}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

// A "bulletproof" button: the whole cell is the link, so it renders as a
// button in Gmail, Outlook and Apple Mail alike.
export function button(href: string, label: string, variant: "primary" | "secondary" | "small"): string {
  const styles = {
    primary: { bg: INK, fg: "#ffffff", border: INK, pad: "15px 20px", size: "16px" },
    secondary: { bg: "#ffffff", fg: INK, border: "#D1D5DB", pad: "14px 20px", size: "16px" },
    small: { bg: "#ffffff", fg: INK, border: "#D1D5DB", pad: "9px 14px", size: "14px" },
  }[variant];
  const width = variant === "small" ? "" : ` width="100%"`;
  return `<table role="presentation"${width} cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td align="center" bgcolor="${styles.bg}" style="border-radius:10px;border:1px solid ${styles.border};">
      <a href="${escapeHtml(href)}" target="_blank" style="display:block;padding:${styles.pad};font-family:${FONT};font-size:${styles.size};font-weight:600;line-height:20px;color:${styles.fg};text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
    </td>
  </tr>
</table>`;
}

// One label-over-value row inside the details card. `valueHtml` must
// already be escaped.
export function detailRow(label: string, valueHtml: string, first = false): string {
  return `<tr>
  <td style="padding:${first ? "0" : "16px"} 0 0;">
    <div style="font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:${MUTED};">${label}</div>
    <div style="padding-top:4px;font-size:16px;line-height:24px;color:${INK};">${valueHtml}</div>
  </td>
</tr>`;
}

function hostBlock(host: HostContact, intro: string): string {
  return `<tr>
  <td style="padding:28px 4px 0;border-top:1px solid ${LINE};">
    <div style="font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:${MUTED};">${intro}</div>
    <div style="padding-top:6px;font-size:16px;line-height:24px;font-weight:600;">${escapeHtml(host.name)}</div>
    <div style="font-size:15px;line-height:24px;">
      <a href="${escapeHtml(telUrl(host.phone))}" style="color:${INK};text-decoration:underline;">${escapeHtml(host.phone)}</a>
    </div>
    <div style="font-size:15px;line-height:24px;">
      <a href="mailto:${escapeHtml(host.email)}" style="color:${INK};text-decoration:underline;">${escapeHtml(host.email)}</a>
    </div>
  </td>
</tr>`;
}

export type JobEmailInput = {
  cleanerName: string;
  propertyName: string;
  address: string;
  notes: string; // the property's standing notes for cleaners
  kind: "ical" | "manual";
  date: string; // checkout date for iCal jobs
  time: string | null;
  jobNote: string;
  nextCheckIn: string | null;
  host: HostContact;
  confirmUrl: string;
  declineUrl: string;
  // "new" (default), a reminder to confirm, or the clean moved/changed
  // (previousWhen is what it was).
  variant?: "new" | "reminder" | "moved";
  previousWhen?: string;
  endTime?: string | null; // "HH:MM", when the clean should be finished
  mustBeDoneBy?: string | null; // "Sat 19 Dec, 3:00 pm": the next check-in
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";

// The last line of every email to a cleaner: its Reply-To is the host.
const replyLine = (hostName: string) => `Reply to this email to contact ${firstName(hostName)} directly.`;
const replyRow = (hostName: string) => `
        <tr>
          <td style="padding:16px 4px 0;font-size:14px;line-height:20px;color:${MUTED};">${escapeHtml(replyLine(hostName))}</td>
        </tr>`;

function whenText(job: Pick<JobEmailInput, "date" | "time">): string {
  return job.time ? `${formatDate(job.date)} at ${formatTime(job.time)}` : formatDate(job.date);
}

const VARIANT = {
  new: { label: "New cleaning job", intro: (j: JobEmailInput) => `here are the details for your next clean at ${j.propertyName}. Please let ${firstName(j.host.name)} know if you can make it.` },
  reminder: { label: "Reminder: please confirm", intro: (j: JobEmailInput) => `you haven't confirmed this clean at ${j.propertyName} yet. Please let ${firstName(j.host.name)} know if you can make it.` },
  moved: { label: "This clean has moved", intro: (j: JobEmailInput) => `this clean at ${j.propertyName} has moved${j.previousWhen ? ` (it was ${j.previousWhen})` : ""}. Please confirm the new time with ${firstName(j.host.name)}.` },
};

export function buildJobEmail(job: JobEmailInput): string {
  const manual = job.kind === "manual";
  const sameDay = !manual && job.nextCheckIn === job.date;
  const when = whenText(job);
  const variant = VARIANT[job.variant ?? "new"];

  const rows = [
    detailRow("Property", escapeHtml(job.propertyName), true),
    job.address
      ? detailRow(
          "Address",
          `${escapeHtml(job.address)}<div style="padding-top:10px;">${button(mapsUrl(job.address), "Open in Google Maps", "small")}</div>`
        )
      : "",
    detailRow(
      manual ? "Date and time" : "Checkout clean",
      escapeHtml(job.time ? `${when}${job.endTime ? ` to ${formatTime(job.endTime)}` : ""}` : `${when}, any time`)
    ),
    job.mustBeDoneBy ? detailRow("Must be done by", `${escapeHtml(job.mustBeDoneBy)}<span style="color:${MUTED};"> &middot; next guests arrive</span>`) : "",
    job.jobNote ? detailRow("About this clean", escapeHtml(job.jobNote)) : "",
    job.notes ? detailRow("Notes from your host", multiline(job.notes)) : "",
    detailRow(
      "Next check-in",
      job.nextCheckIn
        ? `${escapeHtml(formatDate(job.nextCheckIn))}${
            manual ? "" : `<span style="color:${MUTED};"> &middot; ${escapeHtml(describeTurnover(job.date, job.nextCheckIn))}</span>`
          }`
        : "None booked yet"
    ),
  ].join("");

  const content = `
        <tr>
          <td style="padding:0 4px;">
            <div style="font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${job.variant && job.variant !== "new" ? "#991B1B" : MUTED};">${variant.label}</div>
            <h1 style="margin:8px 0 0;font-size:28px;line-height:34px;font-weight:700;color:${INK};">${escapeHtml(when)}</h1>
            <p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#374151;">Hi ${escapeHtml(firstName(job.cleanerName))}, ${escapeHtml(variant.intro(job))}</p>
          </td>
        </tr>
        ${
          sameDay
            ? `<tr>
          <td style="padding:20px 4px 0;">
            <div style="padding:12px 16px;background-color:#FEF2F2;border:1px solid #FECACA;border-radius:10px;font-size:15px;line-height:22px;font-weight:600;color:#991B1B;">Same-day turnover: new guests check in the same day.</div>
          </td>
        </tr>`
            : ""
        }
        <tr>
          <td style="padding:24px 0 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${TINT};border:1px solid ${LINE};border-radius:14px;">
              <tr>
                <td style="padding:22px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    ${rows}
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 4px 0;">
            ${button(job.confirmUrl, "Confirm I'll be there", "primary")}
            <div style="height:12px;line-height:12px;font-size:12px;">&nbsp;</div>
            ${button(job.declineUrl, "I can't make it", "secondary")}
            <p style="margin:10px 0 0;font-size:13px;line-height:19px;color:${MUTED};text-align:center;">Can't make it? You can suggest another day or time on the next page.</p>
          </td>
        </tr>
        ${hostBlock(job.host, "Your host")}
        ${replyRow(job.host.name)}`;

  return emailShell(`${variant.label}: ${when} at ${job.propertyName}. Tap to confirm or let your host know.`, content);
}

export function buildJobEmailText(job: JobEmailInput): string {
  const manual = job.kind === "manual";
  const variant = VARIANT[job.variant ?? "new"];
  const lines = [
    `${variant.label}: ${whenText(job)}`,
    "",
    `Hi ${firstName(job.cleanerName)}, ${variant.intro(job)}`,
    "",
    !manual && job.nextCheckIn === job.date ? "SAME-DAY TURNOVER: new guests check in the same day.\n" : "",
    `Property: ${job.propertyName}`,
    job.address ? `Address: ${job.address}\nMap: ${mapsUrl(job.address)}` : "",
    `When: ${whenText(job)}${job.time ? (job.endTime ? ` to ${formatTime(job.endTime)}` : "") : ", any time"}`,
    job.mustBeDoneBy ? `Must be done by: ${job.mustBeDoneBy} (next guests arrive)` : "",
    job.jobNote ? `About this clean: ${job.jobNote}` : "",
    job.notes ? `Notes from your host:\n${job.notes}` : "",
    `Next check-in: ${
      job.nextCheckIn
        ? `${formatDate(job.nextCheckIn)}${manual ? "" : ` (${describeTurnover(job.date, job.nextCheckIn)})`}`
        : "None booked yet"
    }`,
    "",
    `Confirm I'll be there: ${job.confirmUrl}`,
    `I can't make it (you can suggest another day or time): ${job.declineUrl}`,
    "",
    `Your host: ${job.host.name}`,
    `Phone: ${job.host.phone}`,
    `Email: ${job.host.email}`,
    "",
    replyLine(job.host.name),
  ];
  return lines.filter((l, i) => l !== "" || lines[i - 1] !== "").join("\n");
}

// ---------- Notices to the cleaner (cancelled, no longer theirs) ----------

export type CleanerNoticeInput = {
  kind: "cancelled" | "reassigned";
  cleanerName: string;
  propertyName: string;
  address: string;
  date: string;
  time: string | null;
  host: HostContact;
};

export function cleanerNoticeSubject(n: CleanerNoticeInput): string {
  return n.kind === "cancelled"
    ? `Cancelled: cleaning job at ${n.propertyName}, ${whenText(n)}`
    : `No longer needed: cleaning job at ${n.propertyName}, ${whenText(n)}`;
}

export function buildCleanerNoticeEmail(n: CleanerNoticeInput): string {
  const when = whenText(n);
  const headline = n.kind === "cancelled" ? "This clean is cancelled" : "You're no longer needed for this clean";
  const body =
    n.kind === "cancelled"
      ? `the clean below has been cancelled, so you don't need to go. Sorry for any trouble.`
      : `${firstName(n.host.name)} has arranged someone else for the clean below, so you don't need to go.`;
  const content = `
        <tr>
          <td style="padding:0 4px;">
            <div style="display:inline-block;padding:4px 10px;background-color:#FEF2F2;border:1px solid #FECACA;border-radius:999px;font-size:13px;line-height:18px;font-weight:600;color:#991B1B;">${n.kind === "cancelled" ? "Cancelled" : "Not needed"}</div>
            <h1 style="margin:12px 0 0;font-size:26px;line-height:32px;font-weight:700;color:${INK};">${headline}</h1>
            <p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#374151;">Hi ${escapeHtml(firstName(n.cleanerName))}, ${escapeHtml(body)}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 0 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${TINT};border:1px solid ${LINE};border-radius:14px;">
              <tr>
                <td style="padding:22px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    ${detailRow("Property", escapeHtml(n.propertyName), true)}
                    ${n.address ? detailRow("Address", escapeHtml(n.address)) : ""}
                    ${detailRow("Was", `<span style="text-decoration:line-through;">${escapeHtml(when)}</span>`)}
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        ${hostBlock(n.host, "Your host")}${replyRow(n.host.name)}`;
  return emailShell(cleanerNoticeSubject(n), content);
}

export function buildCleanerNoticeText(n: CleanerNoticeInput): string {
  return [
    n.kind === "cancelled" ? "This clean is cancelled." : "You're no longer needed for this clean.",
    "",
    `Hi ${firstName(n.cleanerName)}, ${n.kind === "cancelled" ? "the clean below has been cancelled, so you don't need to go." : `${firstName(n.host.name)} has arranged someone else, so you don't need to go.`}`,
    "",
    `Property: ${n.propertyName}`,
    n.address ? `Address: ${n.address}` : "",
    `Was: ${whenText(n)}`,
    "",
    `Your host: ${n.host.name}, ${n.host.phone}, ${n.host.email}`,
    "",
    replyLine(n.host.name),
  ]
    .filter((l, i, all) => l !== "" || all[i - 1] !== "")
    .join("\n");
}

// ---------- Booked (confirmed without the cleaner answering) ----------

// Sent when the host accepts the time the cleaner suggested, or changes a
// clean they've already agreed with the cleaner: it's confirmed, so there's
// nothing for the cleaner to press.
export type CleanerBookedInput = {
  how: "suggested" | "agreed";
  cleanerName: string;
  propertyName: string;
  address: string;
  notes: string;
  date: string;
  time: string;
  endTime: string;
  mustBeDoneBy: string | null; // "Sat 26 Dec, 3:00 pm"
  previousWhen?: string; // what it was, if it moved
  host: HostContact;
};

const bookedWhen = (b: CleanerBookedInput) => `${formatDate(b.date).replace(/ \d{4}$/, "")} ${formatTime(b.time)}`;

export const cleanerBookedSubject = (b: CleanerBookedInput) => `Booked: ${bookedWhen(b)} at ${b.propertyName}`;

function bookedIntro(b: CleanerBookedInput): string {
  const host = firstName(b.host.name);
  return b.how === "suggested"
    ? `thanks for suggesting a new time. ${host} has booked you for it, so there's nothing more to do.`
    : `${host} has booked you for this clean, as you agreed. There's nothing more to do.`;
}

export function buildCleanerBookedEmail(b: CleanerBookedInput): string {
  const content = `
        <tr>
          <td style="padding:0 4px;">
            <div style="display:inline-block;padding:4px 10px;background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:999px;font-size:13px;line-height:18px;font-weight:600;color:#065F46;">Booked</div>
            <h1 style="margin:12px 0 0;font-size:26px;line-height:32px;font-weight:700;color:${INK};">You're booked for ${escapeHtml(bookedWhen(b))}</h1>
            <p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#374151;">Hi ${escapeHtml(firstName(b.cleanerName))}, ${escapeHtml(bookedIntro(b))}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 0 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${TINT};border:1px solid ${LINE};border-radius:14px;">
              <tr>
                <td style="padding:22px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    ${detailRow("Property", escapeHtml(b.propertyName), true)}
                    ${b.address ? detailRow("Address", escapeHtml(b.address)) : ""}
                    ${detailRow("When", escapeHtml(`${formatDate(b.date)}, ${formatTime(b.time)} to ${formatTime(b.endTime)}`))}
                    ${b.mustBeDoneBy ? detailRow("Done by", escapeHtml(`${b.mustBeDoneBy} (next guests arrive)`)) : ""}
                    ${b.previousWhen ? detailRow("Was", `<span style="text-decoration:line-through;">${escapeHtml(b.previousWhen)}</span>`) : ""}
                    ${b.notes ? detailRow("Notes", multiline(b.notes)) : ""}
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        ${hostBlock(b.host, "Your host")}${replyRow(b.host.name)}`;
  return emailShell(cleanerBookedSubject(b), content);
}

export function buildCleanerBookedText(b: CleanerBookedInput): string {
  return [
    `You're booked for ${bookedWhen(b)}.`,
    "",
    `Hi ${firstName(b.cleanerName)}, ${bookedIntro(b)}`,
    "",
    `Property: ${b.propertyName}`,
    b.address ? `Address: ${b.address}` : "",
    `When: ${formatDate(b.date)}, ${formatTime(b.time)} to ${formatTime(b.endTime)}`,
    b.mustBeDoneBy ? `Done by: ${b.mustBeDoneBy} (next guests arrive)` : "",
    b.previousWhen ? `Was: ${b.previousWhen}` : "",
    b.notes ? `Notes: ${b.notes}` : "",
    "",
    `Your host: ${b.host.name}, ${b.host.phone}, ${b.host.email}`,
    "",
    replyLine(b.host.name),
  ]
    .filter((l, i, all) => l !== "" || all[i - 1] !== "")
    .join("\n");
}

// ---------- Alerts to the host ----------

export type HostAlertInput = {
  hostName: string;
  tone: "danger" | "info";
  badge: string; // "Not confirmed", "Cancelled"...
  headline: string; // "Aroha hasn't confirmed Saturday's clean at Te Aro Studio"
  body: string;
  details: [string, string][]; // label, value
  buttons: { label: string; url: string }[]; // the first is the main one
};

export function buildHostAlertEmail(a: HostAlertInput): string {
  const accent =
    a.tone === "danger"
      ? { bg: "#FEF2F2", border: "#FECACA", fg: "#991B1B" }
      : { bg: "#EFF6FF", border: "#BFDBFE", fg: "#1E40AF" };
  const content = `
        <tr>
          <td style="padding:0 4px;">
            <div style="display:inline-block;padding:4px 10px;background-color:${accent.bg};border:1px solid ${accent.border};border-radius:999px;font-size:13px;line-height:18px;font-weight:600;color:${accent.fg};">${escapeHtml(a.badge)}</div>
            <h1 style="margin:12px 0 0;font-size:24px;line-height:30px;font-weight:700;color:${INK};">${escapeHtml(a.headline)}</h1>
            <p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#374151;">Hi ${escapeHtml(firstName(a.hostName))}, ${escapeHtml(a.body)}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 0 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${TINT};border:1px solid ${LINE};border-radius:14px;">
              <tr>
                <td style="padding:22px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    ${a.details.map(([label, value], i) => detailRow(escapeHtml(label), escapeHtml(value), i === 0)).join("")}
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 4px 0;">
            ${a.buttons
              .map((b, i) => button(b.url, b.label, i === 0 ? "primary" : "secondary"))
              .join('<div style="height:12px;line-height:12px;font-size:12px;">&nbsp;</div>')}
          </td>
        </tr>`;
  return emailShell(a.headline, content);
}

export function buildHostAlertText(a: HostAlertInput): string {
  return [
    a.headline,
    "",
    `Hi ${firstName(a.hostName)}, ${a.body}`,
    "",
    ...a.details.map(([label, value]) => `${label}: ${value}`),
    "",
    ...a.buttons.map((b) => `${b.label}: ${b.url}`),
  ].join("\n");
}

// ---------- Cleaner's response, emailed to the host ----------

export type HostResponseInput = {
  action: "confirm" | "decline";
  message: string; // optional note on a confirm; the reason on a decline
  propertyName: string;
  address: string;
  date: string;
  time: string | null;
  cleanerName: string;
  cleanerEmail: string;
  hostName: string;
};

export function hostResponseSubject(r: HostResponseInput): string {
  return r.action === "confirm"
    ? `${r.cleanerName} confirmed: ${r.propertyName}, ${whenText(r)}`
    : `${r.cleanerName} can't make it: ${r.propertyName}, ${whenText(r)}`;
}

export function buildHostResponseEmail(r: HostResponseInput): string {
  const confirmed = r.action === "confirm";
  const when = whenText(r);
  const accent = confirmed
    ? { bg: "#ECFDF5", border: "#A7F3D0", fg: "#065F46", text: "Confirmed" }
    : { bg: "#FEF2F2", border: "#FECACA", fg: "#991B1B", text: "Can't make it" };

  const content = `
        <tr>
          <td style="padding:0 4px;">
            <div style="display:inline-block;padding:4px 10px;background-color:${accent.bg};border:1px solid ${accent.border};border-radius:999px;font-size:13px;line-height:18px;font-weight:600;color:${accent.fg};">${accent.text}</div>
            <h1 style="margin:12px 0 0;font-size:26px;line-height:32px;font-weight:700;color:${INK};">${
              confirmed
                ? `${escapeHtml(r.cleanerName)} will be there`
                : `${escapeHtml(r.cleanerName)} can't make it`
            }</h1>
            <p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#374151;">Hi ${escapeHtml(firstName(r.hostName))}, ${
              confirmed
                ? `${escapeHtml(firstName(r.cleanerName))} confirmed the clean below.`
                : `${escapeHtml(firstName(r.cleanerName))} let you know they can't do the clean below. You may need to arrange someone else.`
            }</p>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 0 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${TINT};border:1px solid ${LINE};border-radius:14px;">
              <tr>
                <td style="padding:22px 20px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    ${detailRow("Property", escapeHtml(r.propertyName), true)}
                    ${r.address ? detailRow("Address", escapeHtml(r.address)) : ""}
                    ${detailRow("When", escapeHtml(when))}
                    ${
                      confirmed
                        ? r.message
                          ? detailRow(`Message from ${escapeHtml(firstName(r.cleanerName))}`, multiline(r.message))
                          : ""
                        : detailRow("Reason", r.message ? multiline(r.message) : `<span style="color:${MUTED};">No reason given</span>`)
                    }
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 4px 0;font-size:14px;line-height:20px;color:${MUTED};">
            Reply to this email to reach ${escapeHtml(r.cleanerName)} at
            <a href="mailto:${escapeHtml(r.cleanerEmail)}" style="color:${INK};">${escapeHtml(r.cleanerEmail)}</a>.
          </td>
        </tr>`;

  return emailShell(hostResponseSubject(r), content);
}

export function buildHostResponseText(r: HostResponseInput): string {
  const confirmed = r.action === "confirm";
  return [
    confirmed ? `${r.cleanerName} confirmed they'll be there.` : `${r.cleanerName} can't make it.`,
    "",
    `Property: ${r.propertyName}`,
    r.address ? `Address: ${r.address}` : "",
    `When: ${whenText(r)}`,
    confirmed
      ? r.message
        ? `Message from ${firstName(r.cleanerName)}:\n${r.message}`
        : ""
      : `Reason: ${r.message || "No reason given"}`,
    "",
    `Reply to this email to reach ${r.cleanerName} (${r.cleanerEmail}).`,
  ]
    .filter((l, i, all) => l !== "" || all[i - 1] !== "")
    .join("\n");
}

// ---------- Chat messages ----------

export type ChatEmailInput = {
  propertyName: string;
  date: string;
  time: string | null;
  fromName: string; // who wrote the message
  toName: string; // who the email goes to
  message: string;
  buttonUrl: string; // cleaner: the chat page; host: the dashboard
};

export function chatEmailSubject(e: ChatEmailInput, to: "cleaner" | "host"): string {
  return to === "cleaner"
    ? `Message from ${e.fromName} about ${e.propertyName}, ${formatDate(e.date)}`
    : `${e.fromName} sent you a message about ${e.propertyName}`;
}

function messageBubble(message: string): string {
  return `<tr>
          <td style="padding:20px 0 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${TINT};border:1px solid ${LINE};border-radius:14px;">
              <tr>
                <td style="padding:18px 20px;font-size:16px;line-height:24px;color:${INK};">${multiline(message)}</td>
              </tr>
            </table>
          </td>
        </tr>`;
}

export function buildChatEmail(e: ChatEmailInput, to: "cleaner" | "host"): string {
  const when = whenText(e);
  const content = `
        <tr>
          <td style="padding:0 4px;">
            <div style="font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">New message</div>
            <h1 style="margin:8px 0 0;font-size:24px;line-height:30px;font-weight:700;color:${INK};">${escapeHtml(e.fromName)} sent you a message</h1>
            <p style="margin:10px 0 0;font-size:15px;line-height:22px;color:#374151;">About the clean at ${escapeHtml(e.propertyName)} on ${escapeHtml(when)}.</p>
          </td>
        </tr>
        ${messageBubble(e.message)}
        <tr>
          <td style="padding:24px 4px 0;">
            ${button(e.buttonUrl, to === "cleaner" ? "Reply" : "Open the chat", "primary")}
          </td>
        </tr>
        <tr>
          <td style="padding:14px 4px 0;font-size:14px;line-height:20px;color:${MUTED};">${
            to === "cleaner"
              ? `Tap Reply to see the whole conversation and answer ${escapeHtml(firstName(e.fromName))}. No login needed.`
              : `Replies you send from the dashboard are emailed to ${escapeHtml(firstName(e.fromName))}.`
          }</td>
        </tr>${to === "cleaner" ? replyRow(e.fromName) : ""}`;
  return emailShell(`${e.fromName}: ${e.message.slice(0, 90)}`, content);
}

export function buildChatEmailText(e: ChatEmailInput, to: "cleaner" | "host"): string {
  return [
    `${e.fromName} sent you a message about the clean at ${e.propertyName} on ${whenText(e)}:`,
    "",
    e.message,
    "",
    to === "cleaner" ? `Reply: ${e.buttonUrl}\n\n${replyLine(e.fromName)}` : `Open the chat: ${e.buttonUrl}`,
  ].join("\n");
}
