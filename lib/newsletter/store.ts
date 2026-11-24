// Server-only: newsletter issues (supabase/newsletter.sql) with the secret
// key. Before that SQL is run there are no issues: reads return nothing and
// writes fail with NewsletterTableMissingError.
import { randomBytes } from "node:crypto";
import { supabaseRest } from "@/lib/cleaning/supabase";
import { ISSUE_LIMITS, type AdminIssue, type PublishedIssue } from "./types";

export class NewsletterTableMissingError extends Error {}

type Row = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  status: "draft" | "published";
  published_at: string | null;
  first_published_at: string | null;
  created_at: string;
  updated_at: string;
  customers_emailed_at: string | null;
  broadcast_claimed_at: string | null;
  broadcast_id: string | null;
  broadcast_error: string | null;
};

const COLUMNS =
  "id,slug,title,summary,body,status,published_at,first_published_at,created_at,updated_at,customers_emailed_at,broadcast_claimed_at,broadcast_id,broadcast_error";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isIssueId = (id: unknown): id is string => typeof id === "string" && UUID_RE.test(id);

async function rows(path: string, init: RequestInit = { method: "GET" }): Promise<Row[]> {
  try {
    const res = await supabaseRest(path, init);
    return init.method === "GET" || (init.headers as Record<string, string> | undefined)?.Prefer?.includes("representation")
      ? ((await res.json()) as Row[])
      : [];
  } catch (err) {
    if (err instanceof Error && /newsletter_issues|PGRST205|42P01/.test(err.message)) throw new NewsletterTableMissingError(err.message);
    throw err;
  }
}

export const toPublished = (r: Row): PublishedIssue => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  summary: r.summary,
  body: r.body,
  publishedAt: r.published_at ?? "",
});

const toAdmin = (r: Row): AdminIssue => ({
  ...toPublished(r),
  status: r.status,
  firstPublishedAt: r.first_published_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  customersEmailedAt: r.customers_emailed_at,
  broadcastId: r.broadcast_id,
  broadcastError: r.broadcast_error,
});

export type IssueRow = Row;

// ---------- Readers ----------

export async function publishedIssues(): Promise<PublishedIssue[]> {
  try {
    return (await rows(`newsletter_issues?status=eq.published&select=${COLUMNS}&order=published_at.desc&limit=200`)).map(toPublished);
  } catch (err) {
    if (err instanceof NewsletterTableMissingError) return [];
    throw err;
  }
}

// Whether the newest issue came out after the host last opened it.
export async function newsletterUnread(userId: string, newest: PublishedIssue | undefined): Promise<boolean> {
  if (!newest) return false;
  try {
    const res = await supabaseRest(`profiles?id=eq.${userId}&select=newsletter_read_at`, { method: "GET" });
    const [p] = (await res.json()) as { newsletter_read_at: string | null }[];
    return !p?.newsletter_read_at || p.newsletter_read_at < newest.publishedAt;
  } catch {
    return false; // before newsletter.sql: no dot
  }
}

export async function markNewsletterRead(userId: string): Promise<void> {
  await supabaseRest(`profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ newsletter_read_at: new Date().toISOString() }),
  });
}

// ---------- Admin ----------

export async function allIssues(): Promise<AdminIssue[]> {
  return (await rows(`newsletter_issues?select=${COLUMNS}&order=created_at.desc&limit=500`)).map(toAdmin);
}

export async function issueRow(id: string): Promise<Row | null> {
  if (!isIssueId(id)) return null;
  return (await rows(`newsletter_issues?id=eq.${id}&select=${COLUMNS}`))[0] ?? null;
}

export const adminIssue = (r: Row) => toAdmin(r);

export type IssueDraft = { title: string; summary: string; body: string };

export function cleanDraft(value: unknown): IssueDraft | { error: string } {
  const v = (value ?? {}) as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === "string" ? x : "");
  const title = str(v.title).trim();
  const summary = str(v.summary).trim();
  const body = str(v.body).replace(/\r\n?/g, "\n");
  if (!title) return { error: "Give the issue a title." };
  if (title.length > ISSUE_LIMITS.title) return { error: `Keep the title under ${ISSUE_LIMITS.title} characters.` };
  if (summary.length > ISSUE_LIMITS.summary) return { error: `Keep the summary under ${ISSUE_LIMITS.summary} characters.` };
  if (body.length > ISSUE_LIMITS.body) return { error: "The body is too long." };
  return { title, summary, body };
}

function slugFor(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return `${base || "issue"}-${randomBytes(3).toString("hex")}`;
}

export async function createIssue(d: IssueDraft): Promise<Row> {
  const [row] = await rows(`newsletter_issues?select=${COLUMNS}`, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ ...d, slug: slugFor(d.title) }),
  });
  return row;
}

export async function updateIssue(id: string, values: Partial<Row>): Promise<Row | null> {
  const [row] = await rows(`newsletter_issues?id=eq.${id}&select=${COLUMNS}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ ...values, updated_at: new Date().toISOString() }),
  });
  return row ?? null;
}

export async function deleteDraft(id: string): Promise<boolean> {
  // Only an issue that never went out can be deleted.
  const deleted = await rows(`newsletter_issues?id=eq.${id}&first_published_at=is.null&select=id`, {
    method: "DELETE",
    headers: { Prefer: "return=representation" },
  });
  return deleted.length > 0;
}

// Claims the issue's one broadcast: true for the caller that gets it.
export async function claimBroadcast(id: string): Promise<boolean> {
  const claimed = await rows(`newsletter_issues?id=eq.${id}&broadcast_claimed_at=is.null&broadcast_id=is.null&select=id`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ broadcast_claimed_at: new Date().toISOString() }),
  });
  return claimed.length > 0;
}

// Published issues whose customer emails didn't all go yet (the hourly
// cron finishes them), from the last week.
export async function issuesStillEmailing(): Promise<Row[]> {
  const since = encodeURIComponent(new Date(Date.now() - 7 * 86_400_000).toISOString());
  try {
    return await rows(`newsletter_issues?status=eq.published&customers_emailed_at=is.null&first_published_at=gte.${since}&select=${COLUMNS}`);
  } catch (err) {
    if (err instanceof NewsletterTableMissingError) return [];
    throw err;
  }
}
