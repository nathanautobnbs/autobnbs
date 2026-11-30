// Company details and dates shared by /terms, /privacy and /refunds.
// Change LEGAL_LAST_UPDATED whenever the wording of any of those pages
// changes (each page can pass its own date instead if they drift apart).

export const COMPANY = {
  legalName: "AUTOBNBS LIMITED",
  tradingName: "AutoBNBs",
  companyNumber: "9431240",
  nzbn: "9429053690036",
  email: "contact@autobnbs.com",
  // Registered office (Companies Office change, 16 November 2026).
  location: "30 Corbetts Road, RD 3, Manakau 5583, New Zealand",
  address: { street: "30 Corbetts Road, RD 3", locality: "Manakau", postcode: "5583", country: "NZ" },
  // Named in the Privacy Policy (Privacy Act 2020 s 201).
  privacyOfficer: "Nathan Sparrow",
} as const;

// The Airbnb account hosts invite as a co-host for AI Guest Replies. Shown
// in the dashboard's setup guide and the Terms of Service.
export const CO_HOST_EMAIL = "autobnbshosttools@gmail.com";

// Shown as "21 October 2026".
export const LEGAL_LAST_UPDATED = "2026-11-30";

// The Privacy Policy changed on its own (Privacy Officer, every provider and
// where it holds data, retention periods, two-step verification). A policy
// update like this doesn't change TERMS_VERSION, so nobody re-accepts.
export const PRIVACY_LAST_UPDATED = "2026-11-30";

// The Terms of Service changed on their own (photo accuracy wording in
// section 11: a clarification, so TERMS_VERSION stays the same).
export const TERMS_LAST_UPDATED = "2026-11-30";

// The Terms and Privacy Policy a host agrees to at sign-up, saved on their
// profile (terms_version) with the time they agreed. Change it when those
// terms change in a way hosts must agree to again: anyone whose profile has
// a different version is asked to accept on their next dashboard visit.
// Small fixes that don't change what they agreed to can leave it alone.
export const TERMS_VERSION = "2026-10-25";

export const LEGAL_LINKS = [
  { label: "Terms of Service", href: "/terms" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Cancellation & Refunds", href: "/refunds" },
] as const;

export function formatLegalDate(iso: string): string {
  return new Intl.DateTimeFormat("en-NZ", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`)
  );
}
