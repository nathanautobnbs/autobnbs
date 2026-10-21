// Company details and dates shared by /terms, /privacy and /refunds.
// Change LEGAL_LAST_UPDATED whenever the wording of any of those pages
// changes (each page can pass its own date instead if they drift apart).

export const COMPANY = {
  legalName: "AUTOBNBS LIMITED",
  tradingName: "AutoBNBs",
  companyNumber: "9431240",
  nzbn: "9429053690036",
  email: "contact@autobnbs.com",
  location: "Christchurch, New Zealand",
} as const;

// Shown as "21 October 2026".
export const LEGAL_LAST_UPDATED = "2026-10-21";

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
