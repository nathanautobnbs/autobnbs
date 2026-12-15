// Server-only: the newsletter sign-up (components/layout/NewsletterSignup.tsx).
//
// Double opt-in: signing up only emails a confirmation link (signed, valid
// 7 days, holding just the address). Nothing is stored until the person
// clicks it and confirms on /newsletter/confirm; then they're added as a
// Resend contact in the newsletter segment (RESEND_NEWSLETTER_SEGMENT_ID).
// Newsletters are written and sent from Resend > Broadcasts to that
// segment, and by /admin/newsletter when an issue is published
// (lib/newsletter/publish.ts); Resend adds the unsubscribe link
// ({{{RESEND_UNSUBSCRIBE_URL}}}) and marks people who use it as
// unsubscribed. We keep no list of our own.
//
// Contacts and broadcasts need a Resend key with Full access:
// RESEND_BROADCAST_API_KEY. RESEND_API_KEY is "Sending access" (emails only).
import { createHmac, timingSafeEqual } from "node:crypto";
import { Resend } from "resend";
import { buildNewsletterConfirmEmail } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";

const LINK_DAYS = 7;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class NewsletterNotConfiguredError extends Error {}

function key(): Buffer {
  const secret = process.env.CLEANING_LINK_SECRET;
  if (!secret || secret.length < 32) throw new NewsletterNotConfiguredError("CLEANING_LINK_SECRET is missing or too short.");
  return createHmac("sha256", secret).update("newsletter-confirm").digest();
}

const sign = (body: string) => createHmac("sha256", key()).update(body).digest("base64url");

export function signConfirmToken(email: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ e: email, x: Math.floor(now / 1000) + LINK_DAYS * 86_400 })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export type ConfirmTokenResult = { ok: true; email: string } | { ok: false; reason: "invalid" | "expired" };

export function verifyConfirmToken(token: unknown, now = Date.now()): ConfirmTokenResult {
  if (typeof token !== "string" || token.length > 1000) return { ok: false, reason: "invalid" };
  const [body, sig] = token.split(".");
  if (!body || !sig) return { ok: false, reason: "invalid" };
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "invalid" };
  try {
    const { e, x } = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { e?: unknown; x?: unknown };
    if (typeof e !== "string" || !EMAIL_RE.test(e) || typeof x !== "number") return { ok: false, reason: "invalid" };
    if (x < now / 1000) return { ok: false, reason: "expired" };
    return { ok: true, email: e };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

export function normaliseEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

export function newsletterConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.RESEND_BROADCAST_API_KEY && !!process.env.RESEND_NEWSLETTER_SEGMENT_ID;
}

// The Full access Resend client (contacts, segments, broadcasts).
export function broadcastResend(): Resend {
  const key = process.env.RESEND_BROADCAST_API_KEY;
  if (!key) throw new NewsletterNotConfiguredError("RESEND_BROADCAST_API_KEY is missing.");
  return new Resend(key);
}

export async function sendConfirmEmail(email: string, siteUrl: string): Promise<void> {
  const link = `${siteUrl.replace(/\/+$/, "")}/newsletter/confirm?token=${encodeURIComponent(signConfirmToken(email))}`;
  const message = buildNewsletterConfirmEmail(link);
  await sendEmail({ to: email, ...message, kind: "newsletter.confirm", label: null, audience: "other", category: "essential" });
}

// Adds (or re-subscribes) the address as a contact in the newsletter
// segment. Someone who unsubscribed earlier and confirms again is
// subscribed again: confirming is their new consent.
export async function addSubscriber(email: string): Promise<void> {
  const segmentId = process.env.RESEND_NEWSLETTER_SEGMENT_ID;
  if (!segmentId) throw new NewsletterNotConfiguredError("RESEND_NEWSLETTER_SEGMENT_ID is missing.");
  const resend = broadcastResend();

  const existing = await resend.contacts.get({ email });
  if (existing.data) {
    const updated = await resend.contacts.update({ email, unsubscribed: false });
    if (updated.error) throw new Error(`Resend: updating the contact failed: ${updated.error.message}`);
    const added = await resend.contacts.segments.add({ email, segmentId });
    // Already in the segment is fine.
    if (added.error && !/already|exists/i.test(added.error.message)) throw new Error(`Resend: adding to the segment failed: ${added.error.message}`);
    return;
  }
  const created = await resend.contacts.create({ email, unsubscribed: false, segments: [{ id: segmentId }] });
  if (created.error) throw new Error(`Resend: creating the contact failed: ${created.error.message}`);
}
