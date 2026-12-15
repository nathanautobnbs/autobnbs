// Server-only: every email AutoBNBs sends goes through sendEmail().
//
// - Notification settings: an optional email (lib/email/categories.ts) the
//   host has turned off isn't sent, and optional emails get a "Manage email
//   settings" link in the footer. Essential ones always go.
// - Send once: with `once`, the email is recorded in email_log (by kind and
//   ref) before it's sent, so a retried request or two runs at once can't
//   send it twice. If sending fails the record is removed, so a later try
//   can send it. (Cleaning and billing emails also keep their own records.)
// - One retry: a temporary Resend error (rate limit, Resend's own error, a
//   dropped connection) is retried once, with the same idempotency key so
//   it can't arrive twice.
// - Labelled: Host Tools emails come from "AutoBNBs Host Tools" with
//   "[Host Tools]" in front of the subject (see `label`).
// - Every email is logged with Resend's id, so /api/resend/webhook can tell
//   whose email bounced or was marked as spam.

import { Resend } from "resend";
import { EMAIL_FOOTER_SLOT, escapeHtml } from "@/lib/cleaning/jobEmail";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { SITE_ORIGIN } from "@/lib/site";
import { EMAIL_SETTINGS_PATH, emailEnabled, type EmailCategory } from "./categories";

export const FROM = "AutoBNBs <contact@autobnbs.com>";
// Host Tools emails (to hosts, cleaners and us) come from this name, so
// they stand apart from Management emails in the shared inbox.
export const HOST_TOOLS_FROM = "AutoBNBs Host Tools <contact@autobnbs.com>";
// Hosts' replies come to us (they're customers asking for help).
export const HOST_REPLY_TO = "contact@autobnbs.com";

// What the subject starts with, e.g. "[Host Tools] New clean: …".
export type EmailLabel = "Host Tools" | "Management";

// "[Host Tools] " in front of the subject, once (a subject that already
// has it is left alone).
export function labelSubject(subject: string, label: EmailLabel | null): string {
  if (!label) return subject;
  const tag = `[${label}]`;
  return subject.includes(tag) ? subject : `${tag} ${subject}`;
}
const RETRY_DELAY_MS = 1500;

export type Audience = "host" | "cleaner" | "admin" | "other";

export type EmailMessage = {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  from?: string;
  // Subject prefix and sender name. Host Tools unless said otherwise; null
  // for emails that are neither (the newsletter).
  label?: EmailLabel | null;
  // What the email is: "welcome", "cleaning.declined"… For the log.
  kind: string;
  audience: Audience;
  // The host it's for or about: their settings, and the log.
  userId?: string | null;
  // "essential" emails ignore the host's settings.
  category: EmailCategory;
  // Sent at most once per kind and ref.
  once?: string;
  cleanerId?: string | null;
  idempotencyKey?: string;
  // Where the settings link points (defaults to the live site).
  siteUrl?: string;
  attachments?: { filename: string; content: Buffer | string; contentType?: string }[];
};

export type SendResult = { sent: true; id: string } | { sent: false; reason: "turned_off" | "already_sent" };

export class EmailSendError extends Error {}

export function isEmailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY;
}

export async function sendEmail(m: EmailMessage): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new EmailSendError("Email isn't set up: RESEND_API_KEY is missing on the server.");
  const to = (Array.isArray(m.to) ? m.to : [m.to]).map((a) => a.trim()).filter(Boolean);
  if (to.length === 0) throw new EmailSendError(`No address to send the ${m.kind} email to.`);
  // A cleaner's replies go to their host, never to us.
  if (m.audience === "cleaner" && !m.replyTo) throw new EmailSendError(`The ${m.kind} email to a cleaner has no Reply-To (it must be the host).`);

  if (m.category !== "essential" && m.userId && !emailEnabled(await emailSettings(m.userId), m.category)) {
    return { sent: false, reason: "turned_off" };
  }

  // The log row: claimed first for a once-only email (and the send skipped
  // if it's there already); for any other, a failure to log doesn't stop it.
  let logId: number | null;
  if (m.once) {
    logId = await logEmail(m, to, m.once);
    if (logId === null) return { sent: false, reason: "already_sent" };
  } else {
    logId = await logEmail(m, to, null).catch((err) => {
      console.error(`Couldn't log the ${m.kind} email:`, err);
      return null;
    });
  }

  const optional = m.category !== "essential";
  const settingsUrl = `${(m.siteUrl ?? SITE_ORIGIN).replace(/\/+$/, "")}${EMAIL_SETTINGS_PATH}`;
  const html = optional
    ? m.html.replace(
        EMAIL_FOOTER_SLOT,
        ` <a href="${escapeHtml(settingsUrl)}" style="color:#9ca3af;text-decoration:underline;">Manage email settings</a>`
      )
    : m.html;
  const text = optional ? `${m.text}\n\nManage email settings: ${settingsUrl}` : m.text;
  const key = (m.idempotencyKey ?? (m.once ? `${m.kind}-${m.once}` : undefined))?.slice(0, 256);

  // Replies: a host's come to us unless the email says otherwise (a
  // cleaner's message to them).
  const replyTo = m.replyTo ?? (m.audience === "host" ? HOST_REPLY_TO : undefined);
  const label = m.label === undefined ? "Host Tools" : m.label;
  const from = m.from ?? (label === "Host Tools" ? HOST_TOOLS_FROM : FROM);
  const subject = labelSubject(m.subject, label);

  try {
    const id = await deliver(
      new Resend(apiKey),
      { from, to, replyTo, subject, html, text, attachments: m.attachments },
      key
    );
    if (logId !== null) await updateLog(logId, { status: "sent", resend_id: id }).catch(() => {});
    return { sent: true, id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (logId !== null) {
      if (m.once) await deleteLog(logId).catch(() => {});
      else await updateLog(logId, { status: "failed", error: message.slice(0, 500) }).catch(() => {});
    }
    throw new EmailSendError(`The ${m.kind} email couldn't be sent: ${message}`);
  }
}

type Payload = {
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailMessage["attachments"];
};

// Sends, retrying once if Resend's error is a temporary one.
async function deliver(resend: Resend, payload: Payload, idempotencyKey: string | undefined): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    let failure: { message: string; temporary: boolean };
    try {
      const { data, error } = await resend.emails.send(payload, idempotencyKey ? { idempotencyKey } : undefined);
      if (!error && data?.id) return data.id;
      failure = error
        ? {
            message: error.message,
            temporary:
              ["rate_limit_exceeded", "application_error", "internal_server_error", "concurrent_idempotent_requests"].includes(error.name) ||
              (error.statusCode ?? 0) >= 500,
          }
        : { message: "Resend didn't return an id.", temporary: true };
    } catch (err) {
      // A network failure before Resend answered.
      failure = { message: err instanceof Error ? err.message : String(err), temporary: true };
    }
    if (!failure.temporary || attempt >= 2) throw new Error(failure.message);
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
  }
}

// A plain-text version of an email that only has HTML.
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|head|title)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h\d|tr|li)>/gi, "\n")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1)")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

// ---------- Settings ----------

export async function emailSettings(userId: string): Promise<Record<string, unknown>> {
  try {
    const res = await supabaseRest(`profiles?id=eq.${encodeURIComponent(userId)}&select=email_settings`, { method: "GET" });
    const [row] = (await res.json()) as { email_settings: Record<string, unknown> | null }[];
    return row?.email_settings ?? {};
  } catch (err) {
    // Can't tell: send it (the host can still turn it off later).
    console.error(`Couldn't read ${userId}'s email settings:`, err);
    return {};
  }
}

// ---------- The log ----------

// The new row's id, or null when a once-only email is already logged.
async function logEmail(m: EmailMessage, to: string[], ref: string | null): Promise<number | null> {
  const res = await supabaseRest(`email_log${ref ? "?on_conflict=kind,ref" : ""}${ref ? "&" : "?"}select=id`, {
    method: "POST",
    headers: { Prefer: `${ref ? "resolution=ignore-duplicates," : ""}return=representation` },
    body: JSON.stringify({
      user_id: m.userId ?? null,
      kind: m.kind,
      ref: ref ? ref.slice(0, 300) : null,
      audience: m.audience,
      to_email: to.join(", ").slice(0, 320),
      cleaner_id: m.cleanerId ?? null,
    }),
  });
  const rows = (await res.json()) as { id: number }[];
  return rows[0]?.id ?? null;
}

async function updateLog(id: number, values: Record<string, unknown>): Promise<void> {
  await supabaseRest(`email_log?id=eq.${id}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(values),
  });
}

async function deleteLog(id: number): Promise<void> {
  await supabaseRest(`email_log?id=eq.${id}`, { method: "DELETE" });
}
