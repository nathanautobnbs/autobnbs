// Which emails a host can turn off (Account settings > Email settings).
// Safe to import from the browser.
//
// Essential emails always go: they're about money, the account's security,
// or something that needs the host before a guest arrives. Optional ones
// default to on; profiles.email_settings records the ones turned off.

import { NEWSLETTER_EMAILS_ENABLED } from "@/lib/newsletter/flags";

const ALL_OPTIONAL_EMAILS = [
  { id: "cleaner_confirmed", label: "Cleaner confirmed", blurb: "When a cleaner confirms a clean." },
  {
    id: "cleaning_updates",
    label: "Routine cleaning schedule updates",
    blurb: "A clean moved to a new date, or a cancelled booking that came back.",
  },
  { id: "walkthrough", label: "Walkthrough video ready", blurb: "When a walkthrough video has finished (or couldn't be made)." },
  { id: "monthly_report", label: "Monthly report", blurb: "On the 1st of each month, when last month's report is ready." },
  { id: "newsletter", label: "Newsletter", blurb: "When a new AutoBNBs newsletter issue is published." },
  { id: "tips", label: "Welcome and tips", blurb: "Getting started with Host Tools." },
] as const;

// The "Newsletter" switch only shows while newsletter emails are on.
export const OPTIONAL_EMAILS = ALL_OPTIONAL_EMAILS.filter((e) => e.id !== "newsletter" || NEWSLETTER_EMAILS_ENABLED);

export type OptionalEmail = (typeof ALL_OPTIONAL_EMAILS)[number]["id"];
export type EmailCategory = "essential" | OptionalEmail;

export const ESSENTIAL_EMAILS = [
  { label: "Payments and billing", blurb: "Failed payments, plan changes and cancellations." },
  { label: "Security", blurb: "Your password or email address changed." },
  { label: "Your account", blurb: "Properties added to or removed from your plan." },
  { label: "Cleaner declined or didn't respond", blurb: "So you can find someone else in time." },
  { label: "Cancellations", blurb: "A booking cancelled, so its clean is off." },
  { label: "Urgent: no cleaner booked", blurb: "A check-out coming up with no confirmed clean, or a double booking." },
  { label: "Undeliverable emails", blurb: "We couldn't reach one of your cleaners." },
  { label: "Messages that need you", blurb: "Messages from your cleaners, and guest messages the AI hands to you." },
] as const;

export const isOptionalEmail = (id: string): id is OptionalEmail => ALL_OPTIONAL_EMAILS.some((e) => e.id === id);

// Where the "Manage email settings" link in optional emails goes.
export const EMAIL_SETTINGS_PATH = "/dashboard/account#email-settings";

// Missing means on.
export function emailEnabled(settings: Record<string, unknown> | null | undefined, category: EmailCategory): boolean {
  if (category === "essential") return true;
  return settings?.[category] !== false;
}
