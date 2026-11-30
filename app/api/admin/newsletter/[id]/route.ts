import { NextRequest, NextResponse } from "next/server";
import { adminGuard, siteFor, storeError } from "@/lib/newsletter/http";
import { NEWSLETTER_EMAILS_ENABLED } from "@/lib/newsletter/flags";
import { emailCustomers, sendBroadcast } from "@/lib/newsletter/publish";
import { adminIssue, cleanDraft, deleteDraft, issueRow, updateIssue } from "@/lib/newsletter/store";

export const runtime = "nodejs";
export const maxDuration = 300;

type Ctx = { params: { id: string } };

const notFound = () => NextResponse.json({ error: "That issue doesn't exist." }, { status: 404 });

// Save changes (PUT { title, summary, body }): to a draft, or straight to
// a published issue.
export async function PUT(req: NextRequest, { params }: Ctx) {
  const denied = await adminGuard();
  if (denied) return denied;
  const draft = cleanDraft(await req.json().catch(() => null));
  if ("error" in draft) return NextResponse.json({ error: draft.error }, { status: 400 });
  try {
    if (!(await issueRow(params.id))) return notFound();
    const row = await updateIssue(params.id, draft);
    return row ? NextResponse.json({ issue: adminIssue(row) }) : notFound();
  } catch (err) {
    return storeError(err, "save the issue");
  }
}

// Only a draft that never went out.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const denied = await adminGuard();
  if (denied) return denied;
  try {
    if (!(await deleteDraft(params.id))) {
      return NextResponse.json({ error: "Only a draft that was never published can be deleted. Unpublish it instead." }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return storeError(err, "delete the draft");
  }
}

// POST { action: "publish" | "unpublish" | "retry_broadcast" }.
// The first publish emails customers and sends the broadcast (only with
// NEWSLETTER_EMAILS_ENABLED=true); later ones only put the issue back on
// the pages.
export async function POST(req: NextRequest, { params }: Ctx) {
  const denied = await adminGuard();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { action?: unknown } | null;
  const action = body?.action;
  try {
    const row = await issueRow(params.id);
    if (!row) return notFound();
    const site = siteFor(req);

    if (action === "unpublish") {
      const updated = await updateIssue(row.id, { status: "draft" });
      return NextResponse.json({ issue: adminIssue(updated ?? row) });
    }

    if (action === "retry_broadcast") {
      if (!NEWSLETTER_EMAILS_ENABLED) return NextResponse.json({ error: "Newsletter emails are off (NEWSLETTER_EMAILS_ENABLED)." }, { status: 400 });
      if (row.status !== "published") return NextResponse.json({ error: "Publish the issue first." }, { status: 400 });
      const broadcast = await sendBroadcast(row, site);
      return NextResponse.json({ issue: adminIssue((await issueRow(row.id)) ?? row), broadcast });
    }

    if (action !== "publish") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    if (!row.title.trim() || !row.body.trim()) return NextResponse.json({ error: "Add a title and some content first." }, { status: 400 });

    const now = new Date().toISOString();
    const first = !row.first_published_at;
    const published = await updateIssue(row.id, {
      status: "published",
      // An issue published again keeps its original date.
      published_at: row.published_at ?? now,
      first_published_at: row.first_published_at ?? now,
    });
    if (!published) return notFound();
    if (!first) return NextResponse.json({ issue: adminIssue(published), emails: null, broadcast: null });

    if (!NEWSLETTER_EMAILS_ENABLED) {
      // Website-only: no emails, and none later if emails are switched on
      // (the cron skips it, and the broadcast is marked as claimed).
      const quiet = await updateIssue(row.id, { customers_emailed_at: now, broadcast_claimed_at: now });
      return NextResponse.json({ issue: adminIssue(quiet ?? published), emails: null, broadcast: null });
    }

    const broadcast = await sendBroadcast(published, site);
    const emails = await emailCustomers(published, site, 200_000);
    return NextResponse.json({ issue: adminIssue((await issueRow(row.id)) ?? published), emails, broadcast });
  } catch (err) {
    return storeError(err, action === "unpublish" ? "unpublish the issue" : "publish the issue");
  }
}
