// Newsletter issues, as the admin editor, the dashboard and /newsletter see
// them. Safe to import from the browser.

export type IssueStatus = "draft" | "published";

// What readers see.
export type PublishedIssue = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  publishedAt: string;
};

// What admins see (/admin/newsletter).
export type AdminIssue = PublishedIssue & {
  status: IssueStatus;
  publishedAt: string; // "" for a draft never published
  firstPublishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  customersEmailedAt: string | null;
  broadcastId: string | null;
  broadcastError: string | null;
};

// GET /api/newsletter/issues
export type NewsletterResponse = { issues: PublishedIssue[]; unread: boolean };

export const ISSUE_LIMITS = { title: 200, summary: 600, body: 100_000 } as const;

// "24 November 2026", New Zealand time.
export function issueDate(iso: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "long", year: "numeric", timeZone: "Pacific/Auckland" });
}

// Fired when the host opens the newest issue, so the sidebar dot clears.
export const NEWSLETTER_READ_EVENT = "autobnbs:newsletter-read";
